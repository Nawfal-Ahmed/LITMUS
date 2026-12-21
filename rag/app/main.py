import json
import os
import tempfile
from pathlib import Path
from typing import AsyncIterator, Optional

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, UploadFile
from fastapi.responses import StreamingResponse

from .chunking import parse_and_chunk_document
from .coach import (
    build_architecture_overview,
    check_report_mismatches,
    evaluate_interview_answer,
    generate_interview_question,
)
from .config import get_settings
from .llm import stream_llm_answer
from .models import (
    CoachEvaluateRequest,
    CoachMismatchRequest,
    CoachOverviewRequest,
    CoachQuestionRequest,
    IngestChunksRequest,
    IngestDocumentRequest,
    QueryRequest,
)
from .prompts import build_user_prompt, verify_citations
from .vector_store import vector_store

app = FastAPI(title="Litmus RAG Service", version="2.0.0")


def verify_internal_token(x_internal_token: Optional[str] = Header(default=None)) -> None:
    expected = get_settings().rag_internal_token
    if expected and x_internal_token != expected:
        raise HTTPException(status_code=401, detail="Invalid internal service token")


def _sse_event(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


@app.get("/health")
async def health():
    settings = get_settings()
    return {
        "status": "ok",
        "service": "litmus-rag",
        "version": "2.0.0",
        "llm_provider": settings.llm_provider,
        "llm_model": settings.llm_model,
        "embedding_provider": settings.embedding_provider,
        "embedding_model": settings.embedding_model,
        "retrieval_mode": settings.retrieval_mode,
        "sparse_model": settings.sparse_model,
        "rerank_provider": settings.rerank_provider,
        "rerank_model": settings.rerank_model or (
            "Xenova/ms-marco-MiniLM-L-6-v2" if settings.rerank_provider.lower() == "fastembed" else ""
        ),
    }


@app.post("/ingest/chunks", dependencies=[Depends(verify_internal_token)])
def ingest_chunks(body: IngestChunksRequest):
    if body.clear_existing:
        vector_store.delete_project(user_id=body.user_id, project_id=body.project_id)
    count = vector_store.upsert_chunks(
        user_id=body.user_id,
        project_id=body.project_id,
        chunks=body.chunks,
    )
    return {"ok": True, "chunks_indexed": count}


@app.post("/ingest/document", dependencies=[Depends(verify_internal_token)])
def ingest_document(body: IngestDocumentRequest):
    try:
        chunks = parse_and_chunk_document(
            file_path=body.file_path,
            display_path=body.display_path,
            doc_type=body.doc_type,
        )
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Document parsing failed: {exc}") from exc

    count = vector_store.upsert_chunks(
        user_id=body.user_id,
        project_id=body.project_id,
        chunks=chunks,
    )
    return {"ok": True, "chunks_indexed": count}


@app.post("/ingest/document-upload", dependencies=[Depends(verify_internal_token)])
async def ingest_document_upload(
    project_id: str = Form(..., min_length=1),
    user_id: str = Form(..., min_length=1),
    display_path: str = Form(..., min_length=1),
    doc_type: str = Form(...),
    file: UploadFile = File(...),
):
    if doc_type not in ("pdf", "docx", "md", "txt"):
        raise HTTPException(status_code=400, detail=f"Unsupported doc_type: {doc_type}")

    suffix = Path(display_path).suffix or f".{doc_type}"
    tmp_path = None
    try:
        data = await file.read()
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(data)
            tmp_path = tmp.name

        chunks = parse_and_chunk_document(
            file_path=tmp_path,
            display_path=display_path,
            doc_type=doc_type,
        )
        count = vector_store.upsert_chunks(
            user_id=user_id,
            project_id=project_id,
            chunks=chunks,
        )
        return {"ok": True, "chunks_indexed": count}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Document parsing failed: {exc}") from exc
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except OSError:
                pass


@app.delete("/projects/{project_id}", dependencies=[Depends(verify_internal_token)])
def delete_project_vectors(project_id: str, user_id: str = Query(..., min_length=1)):
    vector_store.delete_project(user_id=user_id, project_id=project_id)
    return {"ok": True, "deleted": True}


@app.post("/retrieve", dependencies=[Depends(verify_internal_token)])
def retrieve_chunks(body: QueryRequest):
    try:
        result = vector_store.search_with_meta(
            user_id=body.user_id,
            project_id=body.project_id,
            query=body.question,
            top_k=body.top_k,
            mode=body.retrieval_mode,
        )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Retrieval failed: {exc}") from exc

    return {
        "mode": result["mode"],
        "latency_ms": result["latency_ms"],
        "sources": [s.model_dump() for s in result["sources"]],
    }


@app.post("/query/stream", dependencies=[Depends(verify_internal_token)])
async def query_stream(body: QueryRequest):
    settings = get_settings()

    try:
        retrieval = vector_store.search_with_meta(
            user_id=body.user_id,
            project_id=body.project_id,
            query=body.question,
            top_k=body.top_k,
            mode=body.retrieval_mode,
        )
        sources = retrieval["sources"]
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Vector search failed: {exc}") from exc

    async def event_generator() -> AsyncIterator[str]:
        yield _sse_event(
            "sources",
            {
                "sources": [s.model_dump() for s in sources],
                "retrieval_mode": retrieval["mode"],
                "retrieval_latency_ms": retrieval["latency_ms"],
            },
        )

        if not sources:
            fallback = "Not found in your project: I couldn't find sufficiently relevant code or documents for that question."
            yield _sse_event("token", {"token": fallback})
            yield _sse_event(
                "done",
                {"answer": fallback, "cited_ids": [], "invalid_citations": []},
            )
            return

        user_prompt = build_user_prompt(
            question=body.question,
            sources=sources,
            history=body.history,
            max_context_chars=settings.max_context_tokens * 4,
        )

        collected: list[str] = []
        try:
            async for token in stream_llm_answer(user_prompt):
                collected.append(token)
                yield _sse_event("token", {"token": token})
        except Exception as exc:
            detail = str(exc)
            print(f"[rag] LLM streaming error: {detail}", flush=True)
            yield _sse_event("error", {"message": detail})
            return

        full_answer = "".join(collected)
        verification = verify_citations(full_answer, sources)
        yield _sse_event(
            "done",
            {
                "answer": full_answer,
                "cited_ids": verification["cited_ids"],
                "invalid_citations": verification["invalid_ids"],
            },
        )

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/coach/overview", dependencies=[Depends(verify_internal_token)])
async def coach_overview(body: CoachOverviewRequest):
    try:
        return await build_architecture_overview(
            user_id=body.user_id,
            project_id=body.project_id,
        )
    except Exception as exc:
        print(f"[rag] Overview error: {exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Overview generation failed: {exc}") from exc


@app.post("/coach/question", dependencies=[Depends(verify_internal_token)])
async def coach_question(body: CoachQuestionRequest):
    try:
        return await generate_interview_question(
            user_id=body.user_id,
            project_id=body.project_id,
            topic=body.topic,
            difficulty=body.difficulty,
            previous_questions=body.previous_questions,
        )
    except Exception as exc:
        print(f"[rag] Question generation error: {exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Question generation failed: {exc}") from exc


@app.post("/coach/evaluate", dependencies=[Depends(verify_internal_token)])
async def coach_evaluate(body: CoachEvaluateRequest):
    try:
        return await evaluate_interview_answer(
            user_id=body.user_id,
            project_id=body.project_id,
            topic=body.topic,
            difficulty=body.difficulty,
            question=body.question,
            answer=body.answer,
            can_follow_up=body.can_follow_up,
        )
    except Exception as exc:
        print(f"[rag] Evaluation error: {exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Answer evaluation failed: {exc}") from exc


@app.post("/coach/mismatches", dependencies=[Depends(verify_internal_token)])
async def coach_mismatches(body: CoachMismatchRequest):
    try:
        return await check_report_mismatches(
            user_id=body.user_id,
            project_id=body.project_id,
            custom_claims_text=body.custom_claims_text,
        )
    except Exception as exc:
        print(f"[rag] Mismatch detection error: {exc}", flush=True)
        raise HTTPException(status_code=502, detail=f"Mismatch detection failed: {exc}") from exc
