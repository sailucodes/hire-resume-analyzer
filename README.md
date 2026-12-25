# H.I.R.E. 2.0

Hybrid Intelligent Recruitment Engine identifies career fields and shows the evidence your resume provides for a specific role. The browser edition runs on GitHub Pages and requires no account or API key.

[Open H.I.R.E. 2.0](https://sailucodes.github.io/hire-resume-analyzer/)

![H.I.R.E. 2.0 report using the built-in sample](preview.png)

## Quick start

1. Open the app and choose **Try a sample**.
2. Upload a resume PDF or paste the text. Add a job description as a PDF or paste it to compare evidence for the role.
3. Enter years of experience only if the job specifies a positive minimum. Expand the evidence rows to compare the original wording. Select **Print / Save PDF** to keep the report.

Use unlocked PDFs with selectable text, up to 5 MB and 10 pages per file. For a scanned file, paste the text from an OCR tool.

On Windows, double-click **Start HIRE.cmd**. It creates a virtual environment on the first run and opens the [local app](http://127.0.0.1:5050/). Keep the launcher window open. The project uses Python 3.12 or later and is tested on Python 3.14.

To start the app from a terminal with an active virtual environment, run the following.

```shell
python -m pip install -r requirements.txt
python launch.py
```

## How it works

- **Career fields.** The app combines skill evidence with similarity to 62 career profiles. It uses TF-IDF and latent semantic analysis to compare resume passages with occupational descriptions and tasks. A logistic regression model helps distinguish selected industries when the resume contains explicit terms for that industry. The report shows up to five fields and can abstain when evidence is sparse.
- **Job comparison.** A glossary of more than 500 skills handles aliases and spelling variants. The parser identifies required skills, responsibilities and preferred qualifications. It skips metadata such as reporting lines and flags passages it could not map.
- **Score.** Required skills, responsibilities and preferred qualifications have weights of 1.0, 0.7 and 0.4. Direct, related, learning and missing evidence earn credit of 1.0, 0.5, 0.25 and 0.0. Weighted coverage determines the score out of 100. A positive experience minimum activates fuzzy rules that combine the coverage with the fraction of the minimum met. The report withholds a score when job evidence is too sparse.
- **Evidence.** Expand each criterion to see its source wording and the resume evidence. The report also shows similar passages and suggests ways to document relevant experience. Similarity alone earns no skill credit.

## Project structure

| Path | Purpose |
| --- | --- |
| `web/analysis.js` | Career ranking, job parsing and scoring shared by both editions |
| `web/online.js` | PDF intake, form handling and report rendering |
| `web/fields.txt`, `web/aliases.txt` | Career profiles, skills and aliases |
| `web/semantic.json` | Occupation embeddings and industry weights |
| `app.py`, `launch.py` | Local Flask app, PDF extraction and launcher |
| `templates/index.html`, `static/` | Page and styles |
| `build_site.py`, `.github/workflows/pages.yml` | Static build and free GitHub Pages deployment |
| `train_semantics.py`, `evaluate_v2.py` | Model training and retrospective evaluation |
| `engine.py`, `train.py`, `terms.txt`, `network.npz`, `metrics.json` | Original 24-class baseline and its evaluation assets |

## Build and test

The browser build uses Node.js 24 and Python 3.14 in GitHub Actions. With the Python environment active, run the following.

```shell
npm ci --ignore-scripts --omit=optional
python build_site.py
python -m unittest -v
node --test web/analysis.test.js
python -m http.server 8080 --bind 127.0.0.1 --directory _site/public
```

Open [the static preview](http://127.0.0.1:8080/). Pushes to `main` run both test suites and publish the static build to GitHub Pages.

## Retrain and evaluate

Download the O*NET 31.1 CSV files `occupation_data.csv`, `task_statements.csv` and `software_skills.csv` into the same directory. Use a local copy of the original course data as `Resume.csv` or a ZIP containing it, with `Resume_str` and `Category` columns. The course dataset is excluded from the repository. [O*NET database](https://www.onetcenter.org/database.html)

```shell
python train_semantics.py path/to/onet-csvs path/to/Resume.csv
python evaluate_v2.py path/to/Resume.csv
```

The trainer builds 128-dimensional embeddings from O*NET descriptions, tasks and software skills. It fits a separate industry classifier on the original stratified training split. To update the glossary or profiles, edit the text files in `web/`. Profile changes require regenerating the model.

On 497 held-out records from the original course dataset, 298 had a compatible field ranked first and 392 had one somewhere in the displayed results. H.I.R.E. abstained six times. This check maps older 24-class labels to compatible fields. Measuring accuracy for all 62 fields would require an independently labeled dataset.

## Privacy and use

The hosted edition processes your PDFs and performs analysis in the browser. The Python edition extracts PDF text on a server bound to `127.0.0.1`. Both process the files in memory. Save a PDF if you want to keep your report.

The app is designed for English-language self-review. A comparison score describes the evidence in the submitted text. Use the source excerpts to check soft skills, inferred matches and criteria the parser may have missed.

## Contributing

Fork the repo, create a branch and run both test suites before opening a pull request. For changes to parsing or scoring, include a synthetic example that demonstrates the behavior. [Report an issue](https://github.com/sailucodes/hire-resume-analyzer/issues)

## Data and licenses

H.I.R.E. adapted O*NET® 31.1 data from the U.S. Department of Labor, Employment and Training Administration (USDOL/ETA) into vectors and career profiles. O*NET® is a trademark of USDOL/ETA. USDOL/ETA has not approved, endorsed or tested these changes. [O*NET database](https://www.onetcenter.org/database.html) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

The browser build includes the PDF.js license. The repository has no project-wide license. The `terms.txt` file holds the vocabulary for the original model.
