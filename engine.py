"""Local inference, evidence extraction and an independent job comparison."""
import math
import re
from itertools import product
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

ROOT = Path(__file__).resolve().parent
with np.load(ROOT / "network.npz", allow_pickle=False) as saved:
    MODEL = dict(saved)
VECTORIZER = TfidfVectorizer(vocabulary=MODEL["terms"].tolist(), sublinear_tf=True,
                             token_pattern=r"[a-z]+")
VECTORIZER.idf_ = MODEL["idf"]

# A small, inspectable glossary. Multiword skills and punctuation count as units.
GLOSSARY = """Python|SQL|Power BI|Tableau|Excel|AWS|Azure|Google Cloud|Docker|Kubernetes|Git|Linux|
Java|JavaScript|TypeScript|C++|C#|React|Node.js|Flask|Django|REST|HTML|CSS|R|Spark|Hadoop|Terraform|
PostgreSQL|MySQL|MongoDB|Snowflake|ETL|dbt|Airflow|Pandas|NumPy|scikit-learn|TensorFlow|
Machine learning|Data analysis|Data visualization|Statistics|A/B testing|Forecasting|Reporting|
Communication|Leadership|Teamwork|Project management|Agile|Scrum|Customer service|Sales|
Recruiting|Payroll|Onboarding|Employee relations|Training|Budgeting|Accounting|QuickBooks|
Bookkeeping|Auditing|Risk management|Financial modeling|Marketing|SEO|Social media|Copywriting|
Photoshop|Illustrator|Figma|AutoCAD|Quality control|Patient care|CPR|Lesson planning|
Teaching|Food safety|Menu planning|Inventory management|Food preparation|Welding|Maintenance|
Networking|Troubleshooting|Security|Technical support|Data entry|Business development"""
ALIASES = {"AWS": ["amazon web services"], "Google Cloud": ["gcp"],
           "Machine learning": ["ml"], "PostgreSQL": ["postgres"],
           "Power BI": ["powerbi"], "scikit-learn": ["sklearn"],
           "Spark": ["pyspark", "apache spark"], "Node.js": ["nodejs"]}
SKILLS = {
    name: re.compile(r"(?<![\w+#])(?:" + "|".join(
        re.escape(word).replace(r"\ ", r"[\s-]+")
        for word in [name, *ALIASES.get(name, [])]) + r")(?![\w+#])", re.I)
    for name in GLOSSARY.replace("\n", "").split("|")
}


def skills(text):
    return {name for name, pattern in SKILLS.items() if pattern.search(text)}


def softmax(scores):
    weights = np.exp(scores - scores.max())
    return weights / weights.sum()


def predict(text):
    vector = VECTORIZER.transform([text]).toarray()[0]
    if np.count_nonzero(vector) < 3:
        return [], [], []
    linear = softmax(MODEL["coef"] @ vector + MODEL["intercept"])
    hidden = vector
    for layer in range(3):
        hidden = hidden @ MODEL[f"w{layer}"] + MODEL[f"b{layer}"]
        if layer < 2:
            hidden = np.maximum(hidden, 0)

    def rank(probabilities):
        return [
            (str(MODEL["labels"][i]).replace("-", " ").title()
             if MODEL["labels"][i] not in ("HR", "BPO") else str(MODEL["labels"][i]),
             round(float(probabilities[i]) * 100, 1))
            for i in probabilities.argsort()[::-1][:5]
        ]

    contribution = vector * MODEL["coef"][linear.argmax()]
    evidence = [str(MODEL["terms"][i]) for i in contribution.argsort()[::-1]
                if contribution[i] > 0][:6]
    return rank(linear), rank(softmax(hidden)), evidence


def membership(value):
    if not math.isfinite(value) or not 0 <= value <= 1:
        raise ValueError("A score must be between zero and one.")
    return {"low": max(1 - 2 * value, 0), "medium": 1 - abs(2 * value - 1),
            "high": max(2 * value - 1, 0)}


def fuzzy_score(coverage, experience):
    """Zero-order Sugeno rules. Rows = coverage, columns = experience."""
    outputs = {"low": (0, 8, 15), "medium": (35, 50, 60), "high": (70, 88, 100)}
    active = []
    for (level, a), (index, (exp, b)) in product(
            membership(coverage).items(), enumerate(membership(experience).items())):
        if a * b > 0:
            active.append((level, exp, a * b, outputs[level][index]))
    score = sum(weight * points for _, _, weight, points in active)
    return round(score, 1), active


def compare(text, job, years, required):
    if not all(math.isfinite(n) and 0 <= n <= 80 for n in (years, required)):
        raise ValueError("Enter experience between 0 and 80 years.")
    wanted, found = skills(job), skills(text)
    matched, missing = sorted(wanted & found), sorted(wanted - found)
    experience = min(years / required, 1) if required else 1
    coverage = len(matched) / len(wanted) if wanted else None
    score, rules = fuzzy_score(coverage, experience) if wanted else (None, [])
    pair = TfidfVectorizer(token_pattern=r"(?u)\b\w+").fit_transform([job, text])
    cosine = float(cosine_similarity(pair[0], pair[1])[0, 0])
    return dict(matched=matched, missing=missing, experience=experience,
                coverage=coverage, score=score, rules=rules, cosine=cosine,
                years=years, required=required)
