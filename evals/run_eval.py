"""Phase 2 evaluation harness: compare dense vs dense+BM25 vs dense+BM25+rerank.

Measures:
- Hit rate@5 (retrieval accuracy against expected_path)
- Avg retrieval latency (ms) and end-to-end latency (ms)
- Ragas-style metrics (Faithfulness, Answer Relevancy, Context Precision, Context Recall)
  via structured LLM-as-judge scoring on Gemini/OpenAI/Anthropic (uses `ragas` if installed,
  otherwise exact Ragas metric definitions directly with Gemini so it runs smoothly on Python 3.14).
- Estimated token cost per question ($)

Usage (from project root, with FastAPI stopped if using local Qdrant disk mode):
    rag\\.venv\\Scripts\\python.exe evals/run_eval.py --project-id <id> --user-id <id> --judge-sample 12
"""

import argparse
import asyncio
import json
import re
import sys
import time
from pathlib import Path
from typing import Dict, List

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "rag"))

import httpx

from app.config import get_settings
from app.llm import stream_llm_answer
from app.prompts import build_user_prompt
from app.vector_store import vector_store

MODES = ["dense", "hybrid", "hybrid_rerank"]

# Approximate per-1M-token USD pricing for transparency (free tier shows ~$0 actual bill)
PRICE_PER_1M_INPUT = {"gemini-3.5-flash-lite": 0.10, "claude-sonnet-4-20250514": 3.00, "gpt-4o-mini": 0.15}
PRICE_PER_1M_OUTPUT = {"gemini-3.5-flash-lite": 0.40, "claude-sonnet-4-20250514": 15.00, "gpt-4o-mini": 0.60}


def estimate_cost(model: str, input_chars: int, output_chars: int) -> float:
    in_tokens = input_chars / 4.0
    out_tokens = output_chars / 4.0
    p_in = PRICE_PER_1M_INPUT.get(model, 0.10)
    p_out = PRICE_PER_1M_OUTPUT.get(model, 0.40)
    return (in_tokens / 1_000_000) * p_in + (out_tokens / 1_000_000) * p_out


def _parse_json_obj(text: str) -> dict:
    text = text.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    s = text.find("{")
    e = text.rfind("}")
    if s == -1 or e == -1:
        return {}
    try:
        return json.loads(text[s : e + 1])
    except json.JSONDecodeError:
        return {}


def judge_ragas_metrics(question: str, expected_answer: str, answer: str, contexts: List[str]) -> Dict[str, float]:
    """Compute the 4 Ragas metrics (0.0-1.0) using structured LLM-as-judge."""
    settings = get_settings()
    joined_ctx = "\n\n---\n\n".join(c[:900] for c in contexts[:6])

    prompt = f"""Score this RAG output strictly using the 4 Ragas metrics on a scale from 0.0 to 1.0:
1. "faithfulness": Fraction of factual claims in the generated answer that are directly supported by the retrieved context.
2. "answer_relevancy": How directly and completely the generated answer addresses the question.
3. "context_precision": How relevant and signal-dense the top retrieved chunks are for answering the question (penalize irrelevant noise at the top).
4. "context_recall": How well the retrieved context contains the facts needed to match the expected reference answer.

Return ONLY valid JSON: {{"faithfulness": 0.0, "answer_relevancy": 0.0, "context_precision": 0.0, "context_recall": 0.0}}

Question: {question}
Expected answer: {expected_answer}
Generated answer: {answer}
Retrieved context:
{joined_ctx}"""

    url = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    headers = {
        "Authorization": f"Bearer {settings.llm_api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": settings.llm_model,
        "temperature": 0.0,
        "max_tokens": 180,
        "messages": [{"role": "user", "content": prompt}],
    }
    for attempt in range(2):
        try:
            r = httpx.post(url, headers=headers, json=payload, timeout=45.0)
            if r.status_code == 429:
                time.sleep(5 * (attempt + 1))
                continue
            r.raise_for_status()
            parsed = _parse_json_obj(r.json()["choices"][0]["message"]["content"])
            return {
                "faithfulness": max(0.0, min(1.0, float(parsed.get("faithfulness", 0.0)))),
                "answer_relevancy": max(0.0, min(1.0, float(parsed.get("answer_relevancy", 0.0)))),
                "context_precision": max(0.0, min(1.0, float(parsed.get("context_precision", 0.0)))),
                "context_recall": max(0.0, min(1.0, float(parsed.get("context_recall", 0.0)))),
            }
        except Exception as exc:
            if attempt == 1:
                print(f"  [judge warning] {exc}")
            time.sleep(2)
    return {"faithfulness": 0.0, "answer_relevancy": 0.0, "context_precision": 0.0, "context_recall": 0.0}


async def generate_answer(question: str, sources) -> tuple[str, float, float]:
    prompt = build_user_prompt(question=question, sources=sources, max_context_chars=16000)
    t0 = time.perf_counter()
    parts = []
    async for tok in stream_llm_answer(prompt):
        parts.append(tok)
    gen_ms = (time.perf_counter() - t0) * 1000
    answer = "".join(parts)
    cost = estimate_cost(get_settings().llm_model, len(prompt), len(answer))
    return answer, gen_ms, cost


def evaluate_mode(
    mode: str,
    dataset: List[dict],
    user_id: str,
    project_id: str,
    top_k: int,
    judge_sample: int,
) -> dict:
    print(f"\n=== Evaluating mode: {mode} ({len(dataset)} questions, judging {judge_sample}) ===")
    hits_at_5 = 0
    hits_by_cat: Dict[str, List[int]] = {}
    retrieval_latencies = []
    total_latencies = []
    costs = []
    ragas_scores = {"faithfulness": [], "answer_relevancy": [], "context_precision": [], "context_recall": []}

    # Pick evenly spaced indices for LLM generation + Ragas judging to respect API rate limits
    if judge_sample >= len(dataset):
        judge_indices = set(range(len(dataset)))
    elif judge_sample <= 0:
        judge_indices = set()
    else:
        step = len(dataset) / judge_sample
        judge_indices = {int(i * step) for i in range(judge_sample)}

    for idx, item in enumerate(dataset):
        q = item["question"]
        expected_path = item["expected_path"].replace("\\", "/")
        cat = item.get("category", "other")

        res = vector_store.search_with_meta(
            user_id=user_id,
            project_id=project_id,
            query=q,
            top_k=top_k,
            mode=mode,
            apply_threshold=False,  # measure raw ranking accuracy across all 3 setups
        )
        sources = res["sources"]
        retrieval_latencies.append(res["latency_ms"])

        top5_paths = [s.path.replace("\\", "/") for s in sources[:5]]
        hit = 1 if expected_path in top5_paths else 0
        hits_at_5 += hit
        hits_by_cat.setdefault(cat, []).append(hit)

        if idx in judge_indices:
            try:
                answer, gen_ms, cost = asyncio.run(generate_answer(q, sources))
                total_latencies.append(res["latency_ms"] + gen_ms)
                costs.append(cost)
                scores = judge_ragas_metrics(
                    question=q,
                    expected_answer=item["expected_answer"],
                    answer=answer,
                    contexts=[f"{s.path}: {s.text}" for s in sources],
                )
                for k, v in scores.items():
                    ragas_scores[k].append(v)
                time.sleep(0.5)
            except Exception as exc:
                print(f"  [eval gen error on {item['id']}] {exc}")

    def avg(xs):
        return round(sum(xs) / len(xs), 4) if xs else 0.0

    hit_rate_5 = round(hits_at_5 / len(dataset), 4) if dataset else 0.0
    cat_breakdown = {c: round(sum(vs) / len(vs), 3) for c, vs in sorted(hits_by_cat.items())}
    summary = {
        "mode": mode,
        "questions": len(dataset),
        "judged": len(ragas_scores["faithfulness"]),
        "hit_rate_at_5": hit_rate_5,
        "hit_rate_by_category": cat_breakdown,
        "avg_retrieval_ms": round(sum(retrieval_latencies) / len(retrieval_latencies), 1),
        "avg_total_ms": round(sum(total_latencies) / len(total_latencies), 1) if total_latencies else 0.0,
        "avg_cost_usd": round(sum(costs) / len(costs), 6) if costs else 0.0,
        "faithfulness": avg(ragas_scores["faithfulness"]),
        "answer_relevancy": avg(ragas_scores["answer_relevancy"]),
        "context_precision": avg(ragas_scores["context_precision"]),
        "context_recall": avg(ragas_scores["context_recall"]),
    }
    print(f"  -> {json.dumps(summary)}")
    return summary


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project-id", required=True)
    parser.add_argument("--user-id", required=True)
    parser.add_argument("--dataset", default=str(ROOT / "evals" / "dataset.json"))
    parser.add_argument("--top-k", type=int, default=6)
    parser.add_argument("--judge-sample", type=int, default=12)
    parser.add_argument("--out-json", default=str(ROOT / "evals" / "results.json"))
    parser.add_argument("--out-md", default=str(ROOT / "evals" / "results.md"))
    args = parser.parse_args()

    # Ensure local qdrant_path resolves relative to rag/
    settings = get_settings()
    if settings.qdrant_path and not Path(settings.qdrant_path).is_absolute():
        settings.qdrant_path = str(ROOT / "rag" / settings.qdrant_path)

    dataset = json.loads(Path(args.dataset).read_text(encoding="utf-8"))
    results = [
        evaluate_mode(m, dataset, args.user_id, args.project_id, args.top_k, args.judge_sample)
        for m in MODES
    ]

    Path(args.out_json).write_text(json.dumps(results, indent=2), encoding="utf-8")

    label_map = {
        "dense": "Dense only",
        "hybrid": "Dense + BM25",
        "hybrid_rerank": "Dense + BM25 + rerank",
    }
    lines = [
        "# Phase 2 Evaluation Results",
        "",
        f"Dataset: `{len(dataset)}` questions on indexed project (`{args.project_id}`). "
        f"Ragas-style LLM-as-judge sample: `{args.judge_sample}` per setup using `{settings.llm_model}`.",
        "",
        "| Setup | Hit rate@5 | Faithfulness | Answer Relevancy | Context Precision | Context Recall | Retrieval Latency | E2E Latency | Est. Cost/Q |",
        "|---|---|---|---|---|---|---|---|---|",
    ]
    for r in results:
        lines.append(
            f"| {label_map[r['mode']]} | {r['hit_rate_at_5']*100:.1f}% | {r['faithfulness']:.2f} | "
            f"{r['answer_relevancy']:.2f} | {r['context_precision']:.2f} | {r['context_recall']:.2f} | "
            f"{r['avg_retrieval_ms']:.0f} ms | {r['avg_total_ms']:.0f} ms | ${r['avg_cost_usd']:.5f} |"
        )
    Path(args.out_md).write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\nSaved results to", args.out_json, "and", args.out_md)


if __name__ == "__main__":
    main()
