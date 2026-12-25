"""Publish only the browser assets and generated landing page."""
import shutil
from pathlib import Path
from flask import render_template
from app import app

ROOT = Path(__file__).resolve().parent
pdf = ROOT / "node_modules/pdfjs-dist"


def build():
    # A fresh directory prevents old model files and private test data from shipping.
    out = ROOT / "_site" / "public"
    out.mkdir(parents=True, exist_ok=True)
    (out / "static").mkdir(exist_ok=True)
    with app.test_request_context("/"):
        page = render_template("index.html", mode="online", values={}, error="")
    (out / "index.html").write_text(page, encoding="utf-8")
    for name in ["app.css", "mark.svg"]:
        shutil.copyfile(ROOT / "static" / name, out / "static" / name)
    for name in ["online.js", "analysis.js", "fields.txt", "aliases.txt", "semantic.json"]:
        shutil.copyfile(ROOT / "web" / name, out / name)
    for name in ["pdf", "pdf.worker"]:
        shutil.copyfile(pdf / f"legacy/build/{name}.min.mjs", out / f"{name}.js")
    shutil.copyfile(pdf / "LICENSE", out / "pdfjs-LICENSE.txt")


if __name__ == "__main__":
    build()
