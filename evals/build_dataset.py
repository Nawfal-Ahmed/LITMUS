"""Build a grounded 36-question evaluation dataset from an indexed Qdrant project.

Usage (from project root, with FastAPI stopped so local Qdrant isn't locked):
    rag\\.venv\\Scripts\\python.exe evals/build_dataset.py --project-id <id> --user-id <id>
"""

import argparse
import json
import re
import sys
from pathlib import Path
from typing import List

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "rag"))

import httpx
from qdrant_client import QdrantClient
from qdrant_client.models import FieldCondition, Filter, MatchValue

from app.config import get_settings


def _clean_json_array(text: str) -> list:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    start = text.find("[")
    end = text.rfind("]")
    if start == -1 or end == -1:
        raise ValueError(f"Model did not return a JSON array: {text[:300]}")
    return json.loads(text[start : end + 1])


def generate_questions_batch(chunks: List[dict], style_instruction: str, count: int) -> List[dict]:
    settings = get_settings()
    snippet_blocks = []
    for i, c in enumerate(chunks, start=1):
        snippet_blocks.append(
            f"[CHUNK {i}] path={c['path']} symbol={c['symbol']}\n{c['text'][:700]}"
        )
    joined = "\n\n".join(snippet_blocks)

    prompt = f"""You are building a RAG evaluation dataset for a developer's codebase.
From the chunks below, generate exactly {count} question-answer pairs.
Style requirement: {style_instruction}

For each item, return a JSON object with:
- "question": string (realistic developer question)
- "expected_answer": string (concise, strictly grounded in the chunk)
- "expected_path": string (exact path field from the source chunk)
- "expected_symbol": string (exact symbol field from the source chunk, or "")
- "category": string ("identifier" | "semantic" | "architecture")

Return ONLY a valid JSON array of {count} objects. No prose, no markdown fences.

Chunks:
{joined}"""

    url = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.llm_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.llm_model,
        "temperature": 0.2,
        "max_tokens": 3500,
        "messages": [{"role": "user", "content": prompt}],
    }
    r = httpx.post(url, headers=headers, json=payload, timeout=90.0)
    r.raise_for_status()
    content = r.json()["choices"][0]["message"]["content"]
    return _clean_json_array(content)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project-id", required=True)
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--output", default=str(ROOT / "evals" / "dataset.json"))
    args = parser.parse_args()

    settings = get_settings()
    qdrant_path = settings.qdrant_path
    if qdrant_path and not Path(qdrant_path).is_absolute():
        # Match FastAPI working directory (rag/)
        qdrant_path = str(ROOT / "rag" / qdrant_path)

    client = (
        QdrantClient(path=qdrant_path)
        if qdrant_path
        else QdrantClient(url=settings.qdrant_url, api_key=settings.qdrant_api_key or None)
    )

    flt = Filter(
        must=[
            FieldCondition(key="userId", match=MatchValue(value=args.user_id)),
            FieldCondition(key="projectId", match=MatchValue(value=args.project_id)),
        ]
    )

    points, _ = client.scroll(
        collection_name=settings.qdrant_collection,
        scroll_filter=flt,
        limit=250,
        with_payload=True,
        with_vectors=False,
    )
    client.close()

    # Prefer diverse files with substantive code/doc text
    seen_paths = set()
    diverse_chunks = []
    for pt in points:
        p = pt.payload or {}
        text = (p.get("text") or "").strip()
        path = p.get("path", "")
        if len(text) < 120:
            continue
        if path not in seen_paths:
            seen_paths.add(path)
            diverse_chunks.append(
                {
                    "path": path,
                    "symbol": p.get("symbol", ""),
                    "text": text,
                }
            )
    # Fill up to 48 chunks from remaining items if fewer unique files
    if len(diverse_chunks) < 40:
        for pt in points:
            p = pt.payload or {}
            text = (p.get("text") or "").strip()
            if len(text) >= 180:
                diverse_chunks.append(
                    {"path": p.get("path", ""), "symbol": p.get("symbol", ""), "text": text}
                )
            if len(diverse_chunks) >= 48:
                break

    print(f"Sampled {len(diverse_chunks)} chunks across {len(seen_paths)} unique files.")

    # Split into 3 batches: 12 identifier, 12 semantic, 12 architecture = 36 grounded questions
    b1 = diverse_chunks[:16]
    b2 = diverse_chunks[16:32] if len(diverse_chunks) >= 32 else diverse_chunks[:16]
    b3 = diverse_chunks[32:48] if len(diverse_chunks) >= 48 else diverse_chunks[-16:]

    dataset = []
    dataset.extend(
        generate_questions_batch(
            b1,
            "Identifier & exact-lookup questions mentioning a specific function, component, route, class, or config name from the chunk. Set category='identifier'.",
            12,
        )
    )
    dataset.extend(
        generate_questions_batch(
            b2,
            "Natural-language semantic questions that do NOT copy exact function names — ask how a feature or behavior works conceptually. Set category='semantic'.",
            12,
        )
    )
    dataset.extend(
        generate_questions_batch(
            b3,
            "Architecture, state-flow, API contract, or data-handling questions grounded in the chunk. Set category='architecture'.",
            12,
        )
    )

    # Number every item cleanly
    final_items = []
    for idx, item in enumerate(dataset, start=1):
        final_items.append(
            {
                "id": f"Q{idx:02d}",
                "category": item.get("category", "semantic"),
                "question": item["question"],
                "expected_answer": item["expected_answer"],
                "expected_path": item["expected_path"],
                "expected_symbol": item.get("expected_symbol", ""),
            }
        )

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(final_items, indent=2), encoding="utf-8")
    print(f"Saved {len(final_items)} evaluation questions to {out_path}")


if __name__ == "__main__":
    main()
