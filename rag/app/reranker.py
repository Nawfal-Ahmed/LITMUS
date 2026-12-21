from typing import List
import httpx

from .config import get_settings
from .models import SourceCitation


def _format_doc_for_rerank(source: SourceCitation) -> str:
    header = f"{source.path}"
    if source.symbol:
        header += f" — {source.symbol}"
    return f"{header}\n{source.text[:2500]}"


class RerankService:
    def __init__(self) -> None:
        self._cross_encoder = None

    def _get_fastembed_reranker(self):
        if self._cross_encoder is None:
            from fastembed.rerank.cross_encoder import TextCrossEncoder

            settings = get_settings()
            model_name = settings.rerank_model or "Xenova/ms-marco-MiniLM-L-6-v2"
            self._cross_encoder = TextCrossEncoder(model_name=model_name)
        return self._cross_encoder

    def _rerank_cohere(
        self, query: str, documents: List[str], top_k: int, model: str, api_key: str
    ) -> List[tuple[int, float]]:
        with httpx.Client(timeout=30.0) as client:
            res = client.post(
                "https://api.cohere.com/v2/rerank",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model or "rerank-v3.5",
                    "query": query,
                    "documents": documents,
                    "top_n": top_k,
                },
            )
            res.raise_for_status()
            results = res.json().get("results", [])
            return [(item["index"], float(item["relevance_score"])) for item in results]

    def _rerank_voyage(
        self, query: str, documents: List[str], top_k: int, model: str, api_key: str
    ) -> List[tuple[int, float]]:
        with httpx.Client(timeout=30.0) as client:
            res = client.post(
                "https://api.voyageai.com/v1/rerank",
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model or "rerank-2",
                    "query": query,
                    "documents": documents,
                    "top_k": top_k,
                },
            )
            res.raise_for_status()
            results = res.json().get("data", [])
            return [(item["index"], float(item["relevance_score"])) for item in results]

    def rerank(
        self, query: str, candidates: List[SourceCitation], top_k: int
    ) -> List[SourceCitation]:
        if not candidates:
            return []

        settings = get_settings()
        provider = settings.rerank_provider.lower()
        documents = [_format_doc_for_rerank(c) for c in candidates]

        if provider == "cohere" and settings.rerank_api_key:
            ranked = self._rerank_cohere(
                query, documents, top_k, settings.rerank_model, settings.rerank_api_key
            )
        elif provider == "voyage" and settings.rerank_api_key:
            ranked = self._rerank_voyage(
                query, documents, top_k, settings.rerank_model, settings.rerank_api_key
            )
        else:
            model = self._get_fastembed_reranker()
            scores = [float(s) for s in model.rerank(query, documents)]
            ranked = sorted(
                enumerate(scores), key=lambda pair: pair[1], reverse=True
            )[:top_k]

        results: List[SourceCitation] = []
        for new_idx, (orig_idx, score) in enumerate(ranked, start=1):
            src = candidates[orig_idx]
            results.append(
                src.model_copy(update={"id": f"S{new_idx}", "score": round(score, 4)})
            )
        return results


rerank_service = RerankService()
