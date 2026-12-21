import time
import uuid
from typing import List, Optional

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    FieldCondition,
    Filter,
    Fusion,
    FusionQuery,
    MatchAny,
    MatchValue,
    Modifier,
    PayloadSchemaType,
    PointStruct,
    Prefetch,
    SparseVector,
    SparseVectorParams,
    VectorParams,
)

from .config import RetrievalMode, get_settings
from .embeddings import embedding_service
from .models import ChunkInput, SourceCitation
from .reranker import rerank_service
from .text_utils import build_bm25_text, build_dense_text, expand_identifiers


class VectorStore:
    def __init__(self) -> None:
        self._client: QdrantClient | None = None
        self._ensured = False

    def _get_client(self) -> QdrantClient:
        if self._client is None:
            settings = get_settings()
            if settings.qdrant_path:
                self._client = QdrantClient(path=settings.qdrant_path)
            else:
                self._client = QdrantClient(
                    url=settings.qdrant_url,
                    api_key=settings.qdrant_api_key or None,
                )
        return self._client

    def _create_hybrid_collection(self, client: QdrantClient, collection: str, local_mode: bool) -> None:
        dim = embedding_service.get_dimension()
        client.create_collection(
            collection_name=collection,
            vectors_config={
                "dense": VectorParams(size=dim, distance=Distance.COSINE),
            },
            sparse_vectors_config={
                "bm25": SparseVectorParams(modifier=Modifier.IDF),
            },
        )
        if not local_mode:
            client.create_payload_index(
                collection_name=collection,
                field_name="userId",
                field_schema=PayloadSchemaType.KEYWORD,
            )
            client.create_payload_index(
                collection_name=collection,
                field_name="projectId",
                field_schema=PayloadSchemaType.KEYWORD,
            )

    def _has_hybrid_schema(self, client: QdrantClient, collection: str) -> bool:
        info = client.get_collection(collection_name=collection)
        vectors = info.config.params.vectors
        sparse = info.config.params.sparse_vectors
        return isinstance(vectors, dict) and "dense" in vectors and isinstance(sparse, dict) and "bm25" in sparse

    def ensure_collection(self, auto_migrate: bool = False) -> None:
        if self._ensured:
            return
        client = self._get_client()
        settings = get_settings()
        collection = settings.qdrant_collection

        if not client.collection_exists(collection_name=collection):
            self._create_hybrid_collection(client, collection, bool(settings.qdrant_path))
        elif not self._has_hybrid_schema(client, collection):
            if auto_migrate:
                print(
                    f"[rag] Migrating collection '{collection}' from Phase 1 dense-only schema to Phase 2 dense+bm25 schema",
                    flush=True,
                )
                client.delete_collection(collection_name=collection)
                self._create_hybrid_collection(client, collection, bool(settings.qdrant_path))
            else:
                raise RuntimeError(
                    f"Collection '{collection}' uses the Phase 1 dense-only schema. "
                    "Re-ingest your project to upgrade it to dense + BM25 hybrid vectors."
                )
        self._ensured = True

    def _owner_filter(
        self,
        user_id: str,
        project_id: str,
        chunk_types: Optional[List[str]] = None,
    ) -> Filter:
        conditions = [
            FieldCondition(key="userId", match=MatchValue(value=user_id)),
            FieldCondition(key="projectId", match=MatchValue(value=project_id)),
        ]
        if chunk_types:
            conditions.append(FieldCondition(key="type", match=MatchAny(any=chunk_types)))
        return Filter(must=conditions)

    def scroll_chunks(
        self,
        user_id: str,
        project_id: str,
        chunk_types: Optional[List[str]] = None,
        limit: int = 80,
    ) -> List[SourceCitation]:
        self.ensure_collection(auto_migrate=False)
        client = self._get_client()
        collection = get_settings().qdrant_collection
        points, _ = client.scroll(
            collection_name=collection,
            scroll_filter=self._owner_filter(user_id, project_id, chunk_types),
            limit=limit,
            with_payload=True,
            with_vectors=False,
        )
        return self._hits_to_citations(points)

    def delete_project(self, user_id: str, project_id: str) -> None:
        client = self._get_client()
        collection = get_settings().qdrant_collection
        if not client.collection_exists(collection_name=collection):
            return
        if not self._has_hybrid_schema(client, collection):
            # Upgrade legacy Phase 1 collection cleanly on next re-ingest
            client.delete_collection(collection_name=collection)
            self._ensured = False
            return
        client.delete(
            collection_name=collection,
            points_selector=self._owner_filter(user_id=user_id, project_id=project_id),
            wait=True,
        )

    def upsert_chunks(self, user_id: str, project_id: str, chunks: List[ChunkInput]) -> int:
        if not chunks:
            return 0
        self.ensure_collection(auto_migrate=True)
        client = self._get_client()
        collection = get_settings().qdrant_collection

        dense_texts = [build_dense_text(c.path, c.symbol, c.text) for c in chunks]
        bm25_texts = [build_bm25_text(c.path, c.symbol, c.text) for c in chunks]

        dense_vectors = embedding_service.embed_texts(dense_texts)
        sparse_vectors = embedding_service.embed_sparse_texts(bm25_texts)

        points: List[PointStruct] = []
        for chunk, d_vec, (sp_idx, sp_val) in zip(chunks, dense_vectors, sparse_vectors):
            points.append(
                PointStruct(
                    id=str(uuid.uuid4()),
                    vector={
                        "dense": d_vec,
                        "bm25": SparseVector(indices=sp_idx, values=sp_val),
                    },
                    payload={
                        "projectId": project_id,
                        "userId": user_id,
                        "path": chunk.path,
                        "startLine": chunk.startLine,
                        "endLine": chunk.endLine,
                        "page": chunk.page,
                        "type": chunk.type,
                        "symbol": chunk.symbol,
                        "text": chunk.text,
                    },
                )
            )

        client.upsert(collection_name=collection, points=points, wait=True)
        return len(points)

    def _hits_to_citations(self, points) -> List[SourceCitation]:
        results: List[SourceCitation] = []
        for idx, hit in enumerate(points, start=1):
            payload = hit.payload or {}
            results.append(
                SourceCitation(
                    id=f"S{idx}",
                    path=payload.get("path", ""),
                    type=payload.get("type", "code"),
                    symbol=payload.get("symbol", ""),
                    startLine=payload.get("startLine"),
                    endLine=payload.get("endLine"),
                    page=payload.get("page"),
                    score=round(float(hit.score), 4) if hit.score is not None else None,
                    text=payload.get("text", ""),
                )
            )
        return results

    def _apply_threshold(self, results: List[SourceCitation], mode: RetrievalMode) -> List[SourceCitation]:
        if not results:
            return []
        settings = get_settings()
        if mode == "dense":
            threshold = settings.min_dense_score
        elif mode == "hybrid":
            threshold = settings.min_rrf_score
        else:
            threshold = settings.min_rerank_score

        top_score = results[0].score
        if top_score is not None and top_score < threshold:
            return []
        return results

    def search_with_meta(
        self,
        user_id: str,
        project_id: str,
        query: str,
        top_k: int,
        mode: Optional[RetrievalMode] = None,
        apply_threshold: bool = True,
        chunk_types: Optional[List[str]] = None,
    ) -> dict:
        self.ensure_collection(auto_migrate=False)
        client = self._get_client()
        settings = get_settings()
        collection = settings.qdrant_collection
        active_mode: RetrievalMode = mode or settings.retrieval_mode
        owner_filter = self._owner_filter(
            user_id=user_id,
            project_id=project_id,
            chunk_types=chunk_types,
        )

        t0 = time.perf_counter()

        if active_mode == "dense":
            query_vec = embedding_service.embed_query(query)
            response = client.query_points(
                collection_name=collection,
                query=query_vec,
                using="dense",
                query_filter=owner_filter,
                limit=top_k,
                with_payload=True,
            )
            results = self._hits_to_citations(response.points)
        else:
            candidate_limit = max(settings.retrieval_candidates, top_k)
            query_vec = embedding_service.embed_query(query)
            sp_idx, sp_val = embedding_service.embed_sparse_query(expand_identifiers(query))

            response = client.query_points(
                collection_name=collection,
                prefetch=[
                    Prefetch(
                        query=query_vec,
                        using="dense",
                        filter=owner_filter,
                        limit=candidate_limit,
                    ),
                    Prefetch(
                        query=SparseVector(indices=sp_idx, values=sp_val),
                        using="bm25",
                        filter=owner_filter,
                        limit=candidate_limit,
                    ),
                ],
                query=FusionQuery(fusion=Fusion.RRF),
                limit=candidate_limit if active_mode == "hybrid_rerank" else top_k,
                with_payload=True,
            )
            candidates = self._hits_to_citations(response.points)

            if active_mode == "hybrid_rerank":
                results = rerank_service.rerank(query=query, candidates=candidates, top_k=top_k)
            else:
                results = candidates[:top_k]

        if apply_threshold:
            results = self._apply_threshold(results, active_mode)

        latency_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "mode": active_mode,
            "latency_ms": latency_ms,
            "sources": results,
        }

    def search(
        self,
        user_id: str,
        project_id: str,
        query: str,
        top_k: int,
        mode: Optional[RetrievalMode] = None,
    ) -> List[SourceCitation]:
        return self.search_with_meta(
            user_id=user_id,
            project_id=project_id,
            query=query,
            top_k=top_k,
            mode=mode,
            apply_threshold=True,
        )["sources"]


vector_store = VectorStore()
