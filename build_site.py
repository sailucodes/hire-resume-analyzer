"""Create a standalone Pages artifact from an allowlist of public assets."""
import json
from pathlib import Path
from shutil import copyfile

from flask import render_template

from app import SAMPLE, app, metrics
from engine import MODEL, ROOT, SKILLS

out = ROOT / "_site"
pdf = ROOT / "node_modules/pdfjs-dist"


def build():
    out.mkdir(exist_ok=True)
    (out / "static").mkdir(exist_ok=True)
    with app.test_request_context("/"):
        page = render_template("index.html", metrics=metrics, sample=SAMPLE, hosted=True)
    (out / "index.html").write_text(page, encoding="utf-8")
    data = {key: matrix.tolist() for key, matrix in MODEL.items()}
    data["patterns"] = {key: regex.pattern for key, regex in SKILLS.items()}
    (out / "model.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    for name in ["app.css", "app.js", "mark.svg"]:
        copyfile(ROOT / "static" / name, out / "static" / name)
    for name in ["online.js", "analysis.js"]:
        copyfile(ROOT / "web" / name, out / name)
    for name in ["pdf", "pdf.worker"]:
        copyfile(pdf / f"legacy/build/{name}.min.mjs", out / f"{name}.js")
    copyfile(pdf / "LICENSE", out / "pdfjs-LICENSE.txt")


if __name__ == "__main__":
    build()
