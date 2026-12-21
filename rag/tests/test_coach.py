import sys
from pathlib import Path
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.coach import extract_json_payload
from app.models import AnswerEvaluationResult


class TestCoachHelpers(unittest.TestCase):
    def test_extract_json_object_with_markdown_fences(self):
        raw = '```json\n{"correctness": 8, "depth": 7, "clarity": 9}\n```'
        parsed = extract_json_payload(raw)
        self.assertEqual(parsed["correctness"], 8)
        self.assertEqual(parsed["clarity"], 9)

    def test_extract_json_array_with_surrounding_prose(self):
        raw = 'Here are the claims:\n[{"claim": "Uses Redis", "source_path": "docs/r.md"}]\nDone.'
        parsed = extract_json_payload(raw)
        self.assertIsInstance(parsed, list)
        self.assertEqual(parsed[0]["claim"], "Uses Redis")

    def test_answer_evaluation_schema_validation(self):
        ev = AnswerEvaluationResult(
            correctness=8.5,
            depth=7.0,
            clarity=9.0,
            overall=8.2,
            feedback="Accurate summary [S1].",
            missed_points=["Error handling"],
            model_answer="Routes validate input with Zod [S1].",
            follow_up_question="",
        )
        self.assertEqual(ev.overall, 8.2)
        with self.assertRaises(Exception):
            AnswerEvaluationResult(
                correctness=15.0,  # out of bounds!
                depth=7.0,
                clarity=9.0,
                overall=8.0,
                feedback="Bad",
                model_answer="Bad",
            )


if __name__ == "__main__":
    unittest.main()
