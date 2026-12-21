from pathlib import Path
import re
from typing import List

from .models import ChunkInput

# Target ~500 to 800 tokens (approx 4 chars/token) with ~100 token overlap
TARGET_CHUNK_CHARS = 2600
MAX_CHUNK_CHARS = 3200
OVERLAP_CHARS = 400

SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----"), "[REDACTED:PRIVATE_KEY]"),
    (re.compile(r"\bsk-ant-[A-Za-z0-9_-]{20,}\b"), "[REDACTED:ANTHROPIC_KEY]"),
    (re.compile(r"\bsk-(?:proj-)?[A-Za-z0-9_-]{24,}\b"), "[REDACTED:OPENAI_KEY]"),
    (re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"), "[REDACTED:AWS_ACCESS_KEY]"),
    (re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b"), "[REDACTED:GITHUB_TOKEN]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), "[REDACTED:JWT]"),
]


def redact_secrets(text: str) -> str:
    result = text
    for pattern, replacement in SECRET_PATTERNS:
        result = pattern.sub(replacement, result)
    return result


def _split_with_overlap(text: str, max_chars: int = MAX_CHUNK_CHARS, overlap: int = OVERLAP_CHARS) -> List[str]:
    cleaned = text.strip()
    if len(cleaned) <= max_chars:
        return [cleaned] if cleaned else []

    parts: List[str] = []
    start = 0
    length = len(cleaned)

    while start < length:
        end = min(length, start + max_chars)
        if end < length:
            # Prefer breaking on paragraph, newline, or sentence boundary
            boundary = max(
                cleaned.rfind("\n\n", start + max_chars // 2, end),
                cleaned.rfind("\n", start + max_chars // 2, end),
                cleaned.rfind(". ", start + max_chars // 2, end),
            )
            if boundary > start:
                end = boundary + 1

        piece = cleaned[start:end].strip()
        if piece:
            parts.append(piece)

        if end >= length:
            break
        start = max(start + 1, end - overlap)

    return parts


def chunk_sections(
    sections: List[dict],
    display_path: str,
    target_chars: int = TARGET_CHUNK_CHARS,
    max_chars: int = MAX_CHUNK_CHARS,
    overlap_chars: int = OVERLAP_CHARS,
) -> List[ChunkInput]:
    """Group heading-aware document sections into 500-800 token chunks with overlap."""
    chunks: List[ChunkInput] = []
    buffer_parts: List[str] = []
    buffer_len = 0
    current_heading = ""
    current_page = None

    def flush():
        nonlocal buffer_parts, buffer_len
        if not buffer_parts:
            return
        combined = "\n\n".join(buffer_parts).strip()
        for idx, piece in enumerate(_split_with_overlap(combined, max_chars, overlap_chars)):
            symbol = current_heading or Path(display_path).name
            if idx > 0:
                symbol = f"{symbol} (part {idx + 1})"
            chunks.append(
                ChunkInput(
                    path=display_path,
                    startLine=None,
                    endLine=None,
                    page=current_page,
                    type="doc",
                    symbol=symbol,
                    text=piece,
                )
            )
        buffer_parts = []
        buffer_len = 0

    for sec in sections:
        text = redact_secrets((sec.get("text") or "").strip())
        if not text:
            continue
        is_heading = bool(sec.get("is_heading"))
        page = sec.get("page")

        if is_heading:
            if buffer_len >= target_chars // 3:
                flush()
            current_heading = text[:160]
            current_page = page if page is not None else current_page
            buffer_parts.append(f"## {text}")
            buffer_len += len(text) + 5
            continue

        if current_page is None and page is not None:
            current_page = page

        if buffer_len + len(text) > max_chars and buffer_parts:
            flush()
            # Keep the active heading for context across split chunks
            if current_heading:
                buffer_parts.append(f"## {current_heading}")
                buffer_len = len(current_heading) + 5
            current_page = page if page is not None else current_page

        buffer_parts.append(text)
        buffer_len += len(text) + 2

    flush()
    return chunks


def _parse_with_unstructured(file_path: str, doc_type: str) -> List[dict]:
    if doc_type == "pdf":
        from unstructured.partition.pdf import partition_pdf

        elements = partition_pdf(filename=file_path, strategy="fast")
    elif doc_type == "docx":
        from unstructured.partition.docx import partition_docx

        elements = partition_docx(filename=file_path)
    elif doc_type == "md":
        from unstructured.partition.md import partition_md

        elements = partition_md(filename=file_path)
    else:
        from unstructured.partition.text import partition_text

        elements = partition_text(filename=file_path)

    sections: List[dict] = []
    for el in elements:
        text = str(el).strip()
        if not text:
            continue
        category = getattr(el, "category", "")
        metadata = getattr(el, "metadata", None)
        page = getattr(metadata, "page_number", None) if metadata else None
        sections.append(
            {
                "text": text,
                "is_heading": category == "Title",
                "page": int(page) if isinstance(page, int) else None,
            }
        )
    return sections


def _parse_markdown_or_text_fallback(file_path: str) -> List[dict]:
    raw = Path(file_path).read_text(encoding="utf-8", errors="replace")
    sections: List[dict] = []
    paragraph_lines: List[str] = []

    def flush_para():
        nonlocal paragraph_lines
        if paragraph_lines:
            sections.append({"text": "\n".join(paragraph_lines).strip(), "is_heading": False, "page": None})
            paragraph_lines = []

    for line in raw.splitlines():
        heading_match = re.match(r"^(#{1,6})\s+(.*)$", line.strip())
        if heading_match:
            flush_para()
            sections.append({"text": heading_match.group(2).strip(), "is_heading": True, "page": None})
        elif not line.strip():
            flush_para()
        else:
            paragraph_lines.append(line)

    flush_para()
    return sections


def _parse_pdf_fallback(file_path: str) -> List[dict]:
    from pypdf import PdfReader

    reader = PdfReader(file_path)
    sections: List[dict] = []
    for page_num, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if not text:
            continue
        for block in re.split(r"\n{2,}", text):
            cleaned = block.strip()
            if cleaned:
                sections.append({"text": cleaned, "is_heading": False, "page": page_num})
    return sections


def _parse_docx_fallback(file_path: str) -> List[dict]:
    from docx import Document as DocxDocument

    doc = DocxDocument(file_path)
    sections: List[dict] = []
    for para in doc.paragraphs:
        text = para.text.strip()
        if not text:
            continue
        style_name = (para.style.name or "").lower() if para.style else ""
        sections.append(
            {
                "text": text,
                "is_heading": "heading" in style_name or style_name == "title",
                "page": None,
            }
        )
    return sections


def parse_and_chunk_document(file_path: str, display_path: str, doc_type: str) -> List[ChunkInput]:
    path = Path(file_path)
    if not path.is_file():
        raise FileNotFoundError(f"Document file not found: {file_path}")

    try:
        sections = _parse_with_unstructured(str(path), doc_type)
    except ImportError:
        if doc_type in ("md", "txt"):
            sections = _parse_markdown_or_text_fallback(str(path))
        elif doc_type == "pdf":
            sections = _parse_pdf_fallback(str(path))
        elif doc_type == "docx":
            sections = _parse_docx_fallback(str(path))
        else:
            raise RuntimeError(
                f"unstructured is required to parse {doc_type.upper()} files. Install rag/requirements.txt."
            )

    return chunk_sections(sections, display_path=display_path)
