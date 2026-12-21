import re
from typing import List

# Matches camelCase, PascalCase, snake_case, kebab-case, dot-separated identifiers
_IDENT_TOKEN_RE = re.compile(r"[A-Za-z][A-Za-z0-9_.-]{2,}")
_CAMEL_BOUNDARY_1 = re.compile(r"([a-z0-9])([A-Z])")
_CAMEL_BOUNDARY_2 = re.compile(r"([A-Z]+)([A-Z][a-z])")


def split_identifier(token: str) -> List[str]:
    """Split identifiers like getUserById or parseHTTPResponse into component words."""
    parts = re.split(r"[_.\-/]+", token)
    words: List[str] = []
    for part in parts:
        if not part:
            continue
        expanded = _CAMEL_BOUNDARY_2.sub(r"\1 \2", part)
        expanded = _CAMEL_BOUNDARY_1.sub(r"\1 \2", expanded)
        for w in expanded.split():
            if len(w) >= 2:
                words.append(w.lower())
    return words


def expand_identifiers(text: str) -> str:
    """Return original text plus split word forms for compound code identifiers."""
    extra_words: List[str] = []
    seen = set()

    for match in _IDENT_TOKEN_RE.finditer(text):
        token = match.group(0)
        # Only expand compound tokens (contains _, -, ., or internal uppercase)
        is_compound = (
            "_" in token
            or "-" in token
            or "." in token
            or any(ch.isupper() for ch in token[1:])
        )
        if not is_compound:
            continue

        for word in split_identifier(token):
            if word != token.lower() and word not in seen:
                seen.add(word)
                extra_words.append(word)

    if not extra_words:
        return text
    return f"{text}\n{' '.join(extra_words)}"


def build_bm25_text(path: str, symbol: str, text: str) -> str:
    """Build lexical indexing text keeping originals and split identifier words."""
    header = f"{path} {symbol}".strip()
    combined = f"{header}\n{text}" if header else text
    return expand_identifiers(combined)


def build_dense_text(path: str, symbol: str, text: str) -> str:
    """Build semantic embedding text with file path and symbol context."""
    if symbol:
        return f"File: {path}\nSymbol: {symbol}\n\n{text}"
    return f"File: {path}\n\n{text}"
