import io
import unittest
from itertools import product

from pypdf import PdfWriter

from app import SAMPLE, app
from engine import MODEL, compare, fuzzy_score, predict, skills


class AnalysisTests(unittest.TestCase):
    def test_coverage(self):
        values = [i / 20 for i in range(21)]
        for coverage, experience in product(values, repeat=2):
            score, active = fuzzy_score(coverage, experience)
            self.assertAlmostEqual(sum(rule[2] for rule in active), 1)
            self.assertTrue(0 <= score <= 100)
            self.assertGreaterEqual(score, fuzzy_score(max(0, coverage-.05), experience)[0])
            self.assertGreaterEqual(score, fuzzy_score(coverage, max(0, experience-.05))[0])

    def test_boundaries(self):
        self.assertEqual(skills("JavaScript, C++ and PostgreSQL"), {"JavaScript", "C++", "PostgreSQL"})
        self.assertEqual(skills("AWS Amazon Web Services"), {"AWS"})

    def test_comparison(self):
        result = compare("Python SQL", "SQL Docker", 2, 4)
        self.assertEqual(result["matched"], ["SQL"])
        self.assertEqual(result["missing"], ["Docker"])
        self.assertEqual(result["score"], 50)
        self.assertEqual(compare("SQL", "SQL", 0, 0)["score"], 100)
        self.assertIsNone(compare("Python", "unrecognized text", 1, 2)["score"])

    def test_model(self):
        self.assertEqual(len(MODEL["labels"]), 24)
        primary, neural, evidence = predict(SAMPLE["resume"])
        for ranks in (primary, neural):
            self.assertEqual(len(ranks), 5)
            self.assertEqual(ranks[0][0], "Information Technology")
        self.assertTrue(evidence)
        self.assertEqual(predict("nothing recognizable here"), ([], [], []))

    def setUp(self):
        self.client = app.test_client()

    def test_sample(self):
        response = self.client.post("/analyze", data=SAMPLE)
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Terraform", response.data)
        self.assertIn(b"Kubernetes", response.data)
        self.assertNotIn(SAMPLE["resume"].encode(), response.data)
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_invalid_form(self):
        for bad in ["nan", "-1", "81", "inf", ""]:
            self.assertEqual(self.client.post("/analyze", data=dict(SAMPLE, years=bad)).status_code, 400)
        self.assertEqual(self.client.post("/analyze", data={}).status_code, 400)

    def test_files(self):
        blank = io.BytesIO()
        pdf = PdfWriter()
        pdf.add_blank_page(width=300, height=300)
        pdf.write(blank)
        for content, status in [(blank.getvalue(), 400), (b"not a pdf", 400),
                                (b"%PDF-" + b"0" * (5 * 1024 * 1024), 413)]:
            with self.client.post("/analyze", data={"pdf": (io.BytesIO(content), "test.pdf")}) as response:
                # Werkzeug spools large multipart test requests on the client side.
                response.request.input_stream.close()
                self.assertEqual(response.status_code, status)

    def test_resume_only(self):
        response = self.client.post("/analyze", data={"resume": SAMPLE["resume"]})
        self.assertEqual(response.status_code, 200)
        self.assertIn(b"Resume skills", response.data)
        self.assertNotIn(b"Overlap score", response.data)


if __name__ == "__main__":
    unittest.main()
