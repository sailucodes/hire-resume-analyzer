"""Publish only the browser assets and generated landing page."""
from hashlib import sha256
from pathlib import Path
from flask import render_template
from app import app

ROOT = Path(__file__).resolve().parent
pdf = ROOT / "node_modules/pdfjs-dist"


def build(out=ROOT / "_site" / "public"):
    sources = {
        "static/app.css": ROOT / "static/app.css",
        "static/mark.svg": ROOT / "static/mark.svg",
        "pdf.js": pdf / "legacy/build/pdf.min.mjs",
        "pdf.worker.js": pdf / "legacy/build/pdf.worker.min.mjs",
        "pdfjs-LICENSE.txt": pdf / "LICENSE",
    }
    for name in ["online.js", "analysis.js", "fields.txt", "aliases.txt", "semantic.json"]:
        sources[name] = ROOT / "web" / name

    assets = {name: source.read_bytes() for name, source in sources.items()}
    # One revision for the whole bundle keeps cached modules, styles, models and
    # PDF workers compatible with the entry page after a deploy.
    digest = sha256()
    for name, content in sorted(assets.items()):
        digest.update(name.encode("utf-8") + b"\0" + sha256(content).digest())
    location = f"assets/{digest.hexdigest()[:16]}"
    for name, content in assets.items():
        target = out / location / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)

    with app.test_request_context("/"):
        page = render_template("index.html", mode="online", values={}, error="",
                               asset_base=f"./{location}/")
    (out / "index.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    build()
