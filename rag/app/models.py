from typing import List, Literal, Optional
from pydantic import BaseModel, Field


class ChunkInput(BaseModel):
    path: str
    startLine: Optional[int] = None
    endLine: Optional[int] = None
    page: Optional[int] = None
    type: str = "code"
    symbol: str = ""
    text: str = Field(min_length=1)


class IngestChunksRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    clear_existing: bool = False
    chunks: List[ChunkInput]


class IngestDocumentRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    file_path: str = Field(min_length=1)
    display_path: str = Field(min_length=1)
    doc_type: Literal["pdf", "docx", "md", "txt"]


class HistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class QueryRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    question: str = Field(min_length=1, max_length=2000)
    history: List[HistoryMessage] = Field(default_factory=list)
    top_k: int = Field(default=6, ge=1, le=30)
    retrieval_mode: Optional[Literal["dense", "hybrid", "hybrid_rerank"]] = None


class SourceCitation(BaseModel):
    id: str
    path: str
    type: str
    symbol: str = ""
    startLine: Optional[int] = None
    endLine: Optional[int] = None
    page: Optional[int] = None
    score: Optional[float] = None
    text: str


class CoachOverviewRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)


class CoachQuestionRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    topic: str = Field(min_length=1, max_length=80)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    previous_questions: List[str] = Field(default_factory=list)


class CoachEvaluateRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    topic: str = Field(min_length=1, max_length=80)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(min_length=1, max_length=6000)
    can_follow_up: bool = True


class CoachMismatchRequest(BaseModel):
    project_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    custom_claims_text: str = Field(default="", max_length=15000)


class AnswerEvaluationResult(BaseModel):
    correctness: float = Field(ge=0.0, le=10.0)
    depth: float = Field(ge=0.0, le=10.0)
    clarity: float = Field(ge=0.0, le=10.0)
    overall: float = Field(ge=0.0, le=10.0)
    feedback: str
    missed_points: List[str] = Field(default_factory=list)
    model_answer: str
    follow_up_question: str = ""

