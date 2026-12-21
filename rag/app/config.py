from functools import lru_cache
from pathlib import Path
from typing import Literal
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_ENV = Path(__file__).resolve().parents[2] / ".env"

RetrievalMode = Literal["dense", "hybrid", "hybrid_rerank"]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_ENV) if ROOT_ENV.exists() else None,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    qdrant_url: str = "http://localhost:6333"
    qdrant_api_key: str = ""
    qdrant_path: str = ""  # Optional local disk path (no Docker / no cloud card needed)
    qdrant_collection: str = "project_chunks"

    # Dense embeddings
    embedding_provider: str = "fastembed"  # fastembed | openai
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_api_key: str = ""

    # Phase 2: BM25 sparse vectors & hybrid retrieval
    retrieval_mode: RetrievalMode = "hybrid_rerank"  # dense | hybrid | hybrid_rerank
    sparse_model: str = "Qdrant/bm25"
    retrieval_candidates: int = 30

    # Phase 2: Reranking (fastembed local CPU | cohere | voyage)
    rerank_provider: str = "fastembed"
    rerank_model: str = "Xenova/ms-marco-MiniLM-L-6-v2"
    rerank_api_key: str = ""

    # Phase 2: Relevance thresholds per mode (below threshold -> "not found in your project")
    min_dense_score: float = 0.45
    min_rrf_score: float = 0.0
    min_rerank_score: float = -4.0

    # LLM generation
    llm_provider: str = "anthropic"  # anthropic | openai | gemini
    llm_model: str = "claude-sonnet-4-20250514"
    llm_api_key: str = ""

    rag_internal_token: str = ""
    top_k: int = 6
    max_context_tokens: int = 6000


@lru_cache
def get_settings() -> Settings:
    return Settings()
