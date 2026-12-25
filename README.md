# H.I.R.E. · Resume explorer

**Hybrid Intelligent Recruitment Engine** is a local Flask app for exploring career fields and comparing your resume with a job description. Paste text or upload a text-based PDF. The app shows its evidence so you can check each result yourself.

![Sample analysis showing career fields, matched skills and missing terms](preview.png)

In the example above, the resume mentions seven of nine recognized skills. The job description also mentions Kubernetes and Terraform. Two years of experience against a three-year minimum bring the overlap score to **74.8 out of 100**. Expand the calculation to see every contributing rule.

## Run locally

**Windows quick start** — Install Python 3.14, extract the ZIP or clone the repository, then double-click **Start HIRE.cmd** inside the project folder. The first launch installs dependencies in a local virtual environment and needs internet access. The launcher opens your browser once the server is ready. Keep the server window open during use. Press Ctrl+C to stop it.

The address `127.0.0.1:5050` points to your own computer. If your browser reports “connection refused,” start the launcher again. GitHub hosts the source code. The local app runs only while its Python server is active.

### Manual setup

Use Python 3.14 in a virtual environment. The trained model is included. No dataset, API key or external AI service is needed to run the sample.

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

## How the results work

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

## Tests and retraining

```sh
python -m unittest -v
python train.py /path/to/Resume.csv
```

Retraining is optional and replaces `network.npz` and `metrics.json`. Supply your own authorized copy of the coursework CSV with `Resume_str` and `Category` columns, or a ZIP containing one such CSV named `Resume.csv`. To reproduce the published metrics use the original 24-category coursework data. Numerical results can vary across environments.

## Scope and privacy

- This is an English-language learning and self-review project. Category probabilities reflect the training labels. The hand-designed overlap score has no hiring-outcome validation. Do not use it to accept or reject applicants.
- Job titles in resumes, small classes, template similarity and vocabulary gaps can distort results. Keyword matches cannot verify proficiency or understand negation.
- The local app processes files in memory and uses no external scripts or APIs. It accepts unlocked PDFs with selectable text up to 5 MB and 10 pages. Use pasted text for scans. Run locally with trusted files. The development server is intended for personal use.
- Raw resumes, original model pickles and uploaded documents are excluded. The NumPy archive stores numeric parameters, job labels and manually selected terms. It loads with pickle disabled.

## Project history

This portfolio edition builds on the [original H.I.R.E. team project](https://github.com/SoumyadeepSaha2005/HIRE-Project) for Data Mining and Warehousing. Credit goes to the original team for the course prototype and the idea of combining resume classification with fuzzy logic.

This edition reimplements the app, compares two classifiers, separates career prediction from job matching, replaces fixed dashboard values with evidence from the submitted text, and adds reproducible evaluation, automated tests and PDF export.
