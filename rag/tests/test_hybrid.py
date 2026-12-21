import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.models import SourceCitation
from app.text_utils import build_bm25_text, expand_identifiers, split_identifier
from app.vector_store import VectorStore


class TestHybridUtilities(unittest.TestCase):
    def test_split_identifier_handles_camel_pascal_snake_and_acronyms(self):
        self.assertEqual(split_identifier("getUserById"), ["get", "user", "by", "id"])
        self.assertEqual(split_identifier("InterviewSession"), ["interview", "session"])
        self.assertEqual(split_identifier("parseHTTPResponse"), ["parse", "http", "response"])
        self.assertEqual(split_identifier("verify_auth_token"), ["verify", "auth", "token"])

    def test_expand_identifiers_keeps_original_and_adds_split_words(self):
        expanded = expand_identifiers("const user = getUserById(req.params.id)")
        self.assertIn("getUserById", expanded)
        self.assertIn("get", expanded)
        self.assertIn("user", expanded)

    def test_build_bm25_text_includes_path_symbol_and_split_terms(self):
        out = build_bm25_text(
            "server/src/authController.js",
            "verifyRefreshToken",
            "return verifyRefreshToken(cookie);",
        )
        self.assertIn("verifyRefreshToken", out)
        self.assertIn("verify", out)
        self.assertIn("refresh", out)
        self.assertIn("token", out)

    def test_relevance_threshold_filters_weak_matches(self):
        store = VectorStore()
        weak_dense = [
            SourceCitation(id="S1", path="a.js", type="code", score=0.12, text="unrelated"),
        ]
        self.assertEqual(store._apply_threshold(weak_dense, "dense"), [])

        strong_dense = [
            SourceCitation(id="S1", path="a.js", type="code", score=0.72, text="relevant"),
        ]
        self.assertEqual(len(store._apply_threshold(strong_dense, "dense")), 1)

        weak_rerank = [
            SourceCitation(id="S1", path="a.js", type="code", score=-8.5, text="noise"),
        ]
        self.assertEqual(store._apply_threshold(weak_rerank, "hybrid_rerank"), [])

        strong_rerank = [
            SourceCitation(id="S1", path="a.js", type="code", score=1.8, text="exact hit"),
        ]
        self.assertEqual(len(store._apply_threshold(strong_rerank, "hybrid_rerank")), 1)


if __name__ == "__main__":
    unittest.main()
