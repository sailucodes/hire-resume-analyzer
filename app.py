"""H.I.R.E. local web application."""
import json
import math
import re
import sys
from io import BytesIO

if sys.version_info < (3, 12):
    raise RuntimeError("H.I.R.E. requires Python 3.12 or later for scikit-learn 1.10.0.")

from flask import Flask, Request, render_template, request
from pypdf import PdfReader
from werkzeug.exceptions import HTTPException, RequestEntityTooLarge

from engine import ROOT, compare, predict, skills


class MemoryRequest(Request):
    """Keep uploaded files in RAM under the per-request size limit."""

    def _get_file_stream(self, total_content_length, content_type, filename=None, content_length=None):
        return BytesIO()


app = Flask(__name__)
app.request_class = MemoryRequest
app.config.update(MAX_CONTENT_LENGTH=6 * 1024 * 1024)
metrics = json.loads((ROOT / "metrics.json").read_text())
SAMPLE = {
    "resume": "IT support analyst with two years of experience managing Windows servers, Linux systems and cloud infrastructure. I built Python scripts for network troubleshooting and SQL reporting, administered user accounts and provided technical support for hardware and software. Experience with AWS, Git and Docker.",
    "job": "Cloud support analyst. Maintain Linux servers on AWS and automate reporting with Python and SQL. Use Docker, Kubernetes and Terraform for deployments. Provide technical support and document incidents.",
    "years": "2", "required": "3"
}


@app.after_request
def headers(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
    )
    return response


@app.get("/")
def home():
    return render_template("index.html", metrics=metrics, sample=SAMPLE)


@app.errorhandler(RequestEntityTooLarge)
def too_large(_):
    return render_template("index.html", metrics=metrics, sample=SAMPLE,
                           error="Please choose a PDF under 5 MB."), 413


def read_pdf(upload):
    if upload.stream.read(5) != b"%PDF-":
        raise ValueError("Choose a valid PDF file or paste the resume text.")
    if upload.stream.seek(0, 2) > 5 * 1024 * 1024:
        raise RequestEntityTooLarge()
    upload.stream.seek(0)
    try:
        reader = PdfReader(upload.stream)
        if reader.is_encrypted or len(reader.pages) > 10:
            raise ValueError
        text = "\n".join(page.extract_text() or "" for page in reader.pages)
    except Exception as exc:
        raise ValueError("Use an unlocked PDF of up to 10 pages, or paste your text.") from exc
    if not text.strip():
        raise ValueError("No selectable text found. Paste the text of your scanned resume.")
    return text


@app.post("/analyze")
def analyze():
    try:
        form = request.form
        text, job = form.get("resume", "").strip(), form.get("job", "").strip()
        upload = request.files.get("pdf")

        if upload and text:
            raise ValueError("Choose one resume input. Clear the text or remove the PDF.")

        if upload:
            text = read_pdf(upload)

        if len(re.findall(r"[a-zA-Z]+", text)) < 5 or len(text) > 60000:
            raise ValueError("Use a resume with at least five words and at most 60,000 characters.")

        if job and (len(job) > 20000 or not re.search("[a-zA-Z]", job)):
            raise ValueError("Use a job description with words and up to 20,000 characters.")

        match = None
        if job:
            try:
                years = float(form.get("years", ""))
                required = float(form.get("required", ""))
            except (ValueError, TypeError):
                raise ValueError("Enter both experience values or leave the job description blank.") from None

            if not (math.isfinite(years) and 0 <= years <= 80):
                raise ValueError("Years of experience must be between 0 and 80.")
            if not (math.isfinite(required) and 0 <= required <= 80):
                raise ValueError("Required experience must be between 0 and 80.")

    except ValueError as exc:
        return render_template("index.html", error=str(exc), metrics=metrics, sample=SAMPLE), 400

    if job:
        match = compare(text, job, years, required)
    primary, neural, evidence = predict(text)
    return render_template("report.html", primary=primary, neural=neural, evidence=evidence,
                           match=match, skills=sorted(skills(text)), metrics=metrics)


@app.errorhandler(Exception)
def unexpected_error(exc):
    if isinstance(exc, HTTPException):
        return exc
    # Avoid returning or logging input text that could appear in an exception.
    app.logger.error("Unexpected application error (%s)", type(exc).__name__)
    return render_template("index.html", metrics=metrics, sample=SAMPLE,
                           error="Analysis failed. Please try again or use a different resume."), 500


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5050)
