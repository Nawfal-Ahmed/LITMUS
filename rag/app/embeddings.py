from typing import List, Tuple
import httpx

from .config import get_settings


class EmbeddingService:
    def __init__(self) -> None:
        self._fastembed_model = None
        self._sparse_model = None
        self._dimension: int | None = None

    def _get_fastembed(self):
        if self._fastembed_model is None:
            from fastembed import TextEmbedding

            settings = get_settings()
            self._fastembed_model = TextEmbedding(model_name=settings.embedding_model)
        return self._fastembed_model

    def _get_sparse_model(self):
        if self._sparse_model is None:
            from fastembed import SparseTextEmbedding

            settings = get_settings()
            self._sparse_model = SparseTextEmbedding(model_name=settings.sparse_model)
        return self._sparse_model

    def embed_texts(self, texts: List[str]) -> List[List[float]]:
        if not texts:
            return []

        settings = get_settings()
        provider = settings.embedding_provider.lower()

        if provider == "openai":
            if not settings.embedding_api_key:
                raise RuntimeError("EMBEDDING_API_KEY is required when EMBEDDING_PROVIDER=openai")
            with httpx.Client(timeout=60.0) as client:
                res = client.post(
                    "https://api.openai.com/v1/embeddings",
                    headers={
                        "Authorization": f"Bearer {settings.embedding_api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": settings.embedding_model,
                        "input": texts,
                    },
                )
                res.raise_for_status()
                data = res.json()["data"]
                vectors = [item["embedding"] for item in sorted(data, key=lambda d: d["index"])]
        else:
            model = self._get_fastembed()
            vectors = [vec.tolist() for vec in model.embed(texts)]

        if vectors and self._dimension is None:
            self._dimension = len(vectors[0])
        return vectors

    def embed_query(self, query: str) -> List[float]:
        return self.embed_texts([query])[0]

    def embed_sparse_texts(self, texts: List[str]) -> List[Tuple[List[int], List[float]]]:
        """Compute BM25 sparse vectors (indices, values) via FastEmbed."""
        if not texts:
            return []
        model = self._get_sparse_model()
        out: List[Tuple[List[int], List[float]]] = []
        for sv in model.embed(texts):
            out.append((sv.indices.tolist(), sv.values.tolist()))
        return out

    def embed_sparse_query(self, query: str) -> Tuple[List[int], List[float]]:
        return self.embed_sparse_texts([query])[0]

    def get_dimension(self) -> int:
        if self._dimension is None:
            probe = self.embed_query("dimension probe")
            self._dimension = len(probe)
        return self._dimension


embedding_service = EmbeddingService()
