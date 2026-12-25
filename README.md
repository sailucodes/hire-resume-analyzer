# H.I.R.E. · Hybrid Intelligent Recruitment Engine

**[Open H.I.R.E. in your browser →](https://sailucodes.github.io/hire-resume-analyzer/)**

Explore 24 career fields and compare your resume with a job description. Choose **Try a sample**, paste text, or select a text-based PDF. No installation or account is required.

The online edition of **Hybrid Intelligent Recruitment Engine** runs both classifiers and the job comparison entirely on your device. GitHub Pages serves the app files. The app reads PDFs with PDF.js and keeps resume text and job descriptions inside your browser.

![Sample analysis showing career fields, matched skills and missing terms](preview.png)

In the example above, the resume mentions seven of nine recognized skills. The job description also mentions Kubernetes and Terraform. Two years of experience against a three-year minimum bring the overlap score to **74.8 out of 100**. Expand the calculation to see every contributing rule.

## Features

- **Career fields** — Compare two classifiers across 24 fields and see which terms contributed to the top prediction.
- **Job matching** — Find shared skills and missing keywords. See how experience and skill coverage affect the score.
- **Explainable scores** — Inspect the active fuzzy rules, their weights and a separate TF-IDF cosine similarity measure.
- **Flexible inputs** — Paste a resume or choose an unlocked PDF with selectable text. Leave the job description blank to explore career fields alone.
- **Reports** — Try the built-in sample, then print the results or save a PDF.
- **Local processing** — Both editions process the documents on your device.

## Quick start

### Online edition (no install)

[Open the browser edition](https://sailucodes.github.io/hire-resume-analyzer/) and select **Try a sample**. You can use this version even when the Python server is offline.

### Python local edition

**Windows quick start** — Install Python 3.14, extract the ZIP or clone the repository, then double-click **Start HIRE.cmd** inside the project folder. The first launch installs dependencies in a local virtual environment and needs internet access. The launcher opens your browser once the server is ready. Keep the server window open during use. Press Ctrl+C to stop it.

### Manual setup

Use Python 3.12 or newer. The project is tested on Python 3.14.

```sh
git clone https://github.com/sailucodes/hire-resume-analyzer.git
cd hire-resume-analyzer
python -m venv .venv
```

Activate with `.venv\Scripts\Activate.ps1` in Windows PowerShell or `source .venv/bin/activate` on macOS and Linux.

```sh
python -m pip install -r requirements.txt
python app.py
```

Open [localhost on port 5050](http://127.0.0.1:5050) and select **Try a sample**. Use **Print / Save PDF** to export the report through the browser. Leave the job description empty for a resume-only analysis.

## How it works

### Career fields

The app weights resume terms with TF-IDF and ranks 24 broad categories. The primary model uses multinomial logistic regression. For its leading category, the report shows the largest positive feature contributions to the class logit, computed as the term weight times its coefficient. The second model is a feedforward neural network with 96 and 48 hidden units. Expand the comparison to see when they disagree.

| Model | Top-1 accuracy | Top-5 accuracy | Macro F1 |
| --- | ---: | ---: | ---: |
| Logistic regression | 72.2% | 96.0% | 0.703 |
| Neural network | 65.2% | 89.7% | 0.627 |

Both models used the same 497 held-out resumes. Logistic regression ranked first on all three measures, so it drives the main results. Top-5 accuracy counts a hit when the labeled field appears anywhere in the first five. Macro F1 gives each category equal weight. See [per-category results](metrics.json).

The original coursework dataset had 2,484 rows. Removing blank and duplicate normalized text left 2,481 examples. A stratified split with seed 42 assigned 1,984 to training. TF-IDF learned document frequencies only on that training split using a [curated vocabulary](terms.txt) of 539 terms. The neural network reserves an internal validation subset for early stopping. The held-out comparison informed model choice, so an independent dataset would be needed for external validation.

### Job comparison

The [skill glossary](engine.py) detects literal phrases and selected aliases. Skill coverage is the share of recognized job skills also present in the resume. Experience credit is the ratio of entered years to required years, capped at one. A zero minimum gives full experience credit. When the description has no recognized skills the app withholds the score.

The nine Sugeno fuzzy rules use the following point values.

| Skill coverage / Experience | Low | Medium | High |
| --- | ---: | ---: | ---: |
| Low | 0 | 8 | 15 |
| Medium | 35 | 50 | 60 |
| High | 70 | 88 | 100 |

Membership varies linearly between low (0), medium (0.5) and high (1). Each rule's weight is the product of the two memberships. The weights sum to one. The app also reports TF-IDF cosine similarity for the two documents separately.

## Project structure

```
hire-resume-analyzer/
├── app.py              # Flask web server + /analyze endpoint
├── engine.py           # Core: TF-IDF, models, skill glossary, comparison logic
├── terms.txt           # 539 curated vocabulary terms
├── requirements.txt    # Python dependencies
├── network.npz         # Trained model weights (logistic + neural)
├── metrics.json        # Per-class precision/recall/F1 for both models
├── launch.py           # Server launcher + browser opener
├── Start HIRE.cmd      # Windows first-time setup launcher
├── train.py            # Train and evaluate both classifiers
├── test_hire.py        # Application and scoring tests
├── test_launch.py      # Launcher tests
├── build_site.py       # Generate static site for GitHub Pages
├── templates/          # Jinja2 HTML templates (index.html, report.html, base.html)
├── static/             # CSS, JS, SVG assets
├── web/                # Client-side JS (analysis.js, online.js)
├── _site/              # Built output (generated by build_site.py)
├── package.json        # Node.js dependency (pdfjs-dist)
└── .github/workflows/  # Automated tests and Pages deployment
```

## Running the test suite

```sh
python -m unittest -v
```

The tests cover the following cases.

- Fuzzy logic at boundary values
- Launcher startup, reuse and port conflicts
- Skill glossary parsing
- Model prediction behavior
- Form validation (invalid experience values, missing fields)
- File upload handling (blank PDFs, oversized PDFs, non-PDFs)
- Resume-only analysis (no job description)

## Building the browser edition

Install the Python dependencies and Node.js 24 before running the following commands.

```sh
npm ci --ignore-scripts --omit=optional
python build_site.py
node --test web/analysis.test.js
python -m http.server 8080 --bind 127.0.0.1 --directory _site
```

Open [localhost:8080](http://127.0.0.1:8080/). The build exports the model parameters, skill patterns, sample form and browser assets to `_site`. The GitHub Pages deployment runs the Pages workflow on pushes to `main`.

## Privacy and limitations

The online edition downloads the app and model from GitHub Pages. The resume and job description stay in the browser. The Python edition sends them to the local Flask server on your own computer and processes uploads in memory.

- This is an English-language learning and self-review project. Category probabilities reflect the training labels. The hand-designed overlap score has no hiring-outcome validation. Do not use it to accept or reject applicants.
- Job titles in resumes, small classes, template similarity and vocabulary gaps can distort results. Keyword matches cannot verify proficiency or understand negation.
- The local app processes files in memory and uses no external scripts or APIs. It accepts unlocked PDFs with selectable text up to 5 MB and 10 pages. Use pasted text for scans. Run locally with trusted files. The development server is intended for personal use.
- Raw resumes, original model pickles and uploaded documents are excluded. The NumPy archive stores numeric parameters, job labels and manually selected terms. It loads with pickle disabled.

## Retraining & customization

Retraining is optional and replaces `network.npz` and `metrics.json`. Supply your own authorized copy of the coursework CSV with `Resume_str` and `Category` columns, or a ZIP containing one such CSV named `Resume.csv`.

To reproduce the published metrics use the original 24-category coursework data. Numerical results can vary across environments.

```sh
python train.py /path/to/Resume.csv
```

[train.py](train.py) normalizes resume text, splits the data, trains both models and exports the evaluation metrics. Rebuild the browser edition after retraining to include the new weights.

## Contributing

1. Fork the repository and create a branch from `main`.
2. Follow the existing naming and formatting conventions. Document new functions and keep skill aliases in `engine.py`.
3. Run the Python tests and build the browser edition to check the JavaScript tests.
4. Describe the change and test results in a pull request. Use [GitHub Issues](https://github.com/sailucodes/hire-resume-analyzer/issues) for bug reports. Share synthetic examples only.

## License and data

The repository does not include a project license. [terms.txt](terms.txt) contains the model vocabulary. The original coursework dataset is excluded. The browser build includes the PDF.js license.

## Contact & repo

- **GitHub**: [github.com/sailucodes/hire-resume-analyzer](https://github.com/sailucodes/hire-resume-analyzer)
- **Online**: [sailucodes.github.io/hire-resume-analyzer/](https://sailucodes.github.io/hire-resume-analyzer/)
