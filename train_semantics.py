"""Fit O*NET sentence embeddings and a separate course-data industry classifier."""
import argparse
import base64
import csv
import json
from pathlib import Path

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.preprocessing import normalize
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from threadpoolctl import threadpool_limits
from train import read_data

ROOT = Path(__file__).resolve().parent
# Related O*NET occupations in fields.txt order. Shared codes reflect specializations.
SOC = """
15-2051.01 15-1221.00 15-2051.00 15-2051.01 15-1243.01 15-1299.08
15-1252.00 15-1252.00 15-1254.00 15-1254.00 15-1252.00 15-1244.00
15-1212.00 15-1232.00 15-1241.00 15-1242.00 15-1253.00 15-1221.00
17-2061.00 17-2199.08 15-1255.01 15-1299.02 11-2021.00 13-1082.00
15-1211.00 13-1161.00 11-1021.00 13-1111.00 19-4061.00 13-2051.00
13-2072.00 13-2011.00 13-2053.00 13-1161.01 41-3091.00 43-4051.00
13-1071.00 15-1255.00 27-1024.00 27-3023.00 27-3031.00 13-1121.00
25-2021.00 29-1141.00 29-1051.00 19-1029.01 23-1011.00 19-1013.00
19-2041.00 17-2051.00 17-2141.00 17-2071.00 17-2112.00 17-2141.02
17-1011.00 53-2011.00 13-1081.00 35-1011.00 41-2031.00 39-9031.00
27-2011.00 11-9151.00
""".split()


def rows(directory, name):
    with (directory / (name + ".csv")).open(encoding="utf-8-sig", newline="") as f:
        yield from csv.DictReader(f)


def train(directory, resumes):
    occupations = {r["O*NET-SOC Code"]: r["Title"] + ". " + r["Description"]
                   for r in rows(directory, "occupation_data")}
    fields = (ROOT / "web/fields.txt").read_text(encoding="utf8").splitlines()
    assert len(SOC) == len(fields) and set(SOC) <= occupations.keys(), set(SOC) - occupations.keys()
    tasks = {code: [] for code in occupations}
    for row in rows(directory, "task_statements"):
        tasks[row["O*NET-SOC Code"]].append(row["Task"])
    tools = {code: set() for code in occupations}
    for row in rows(directory, "software_skills"):
        tools[row["O*NET-SOC Code"]].add(row["Workplace Example"])
    # Keep short task descriptions separate so each gives co-occurrence context.
    task_docs = list(dict.fromkeys(t for group in tasks.values() for t in group))
    tool_docs = [" ".join(sorted(group)) for group in tools.values() if group]
    docs = list(occupations.values()) + task_docs + tool_docs
    vect = TfidfVectorizer(token_pattern=r"[a-z]{2,}", stop_words="english",
                           min_df=3, max_df=.45, max_features=9000, sublinear_tf=True)
    tfidf = vect.fit_transform(docs)
    svd = TruncatedSVD(n_components=128, n_iter=8, random_state=42).fit(tfidf)
    # Quantize normalized term vectors for inexpensive browser inference.
    terms = vect.get_feature_names_out().tolist()
    term_vectors = normalize(svd.components_.T)
    quant = np.rint(term_vectors * 127).astype("int8")
    matrix = quant.astype(float) / 127
    prototypes = []
    for field, code in zip(fields, SOC):
        description = field.replace("|", " ").replace(";", " ")
        context = [description, occupations[code], " ".join(tasks[code]), " ".join(sorted(tools[code]))]
        vecs = normalize(vect.transform(context) @ matrix)
        vec = normalize((np.array([[4, 2, 2, 1]]) @ vecs))[0]
        prototypes.append([round(v, 6) for v in vec])
    stats = dict(occupations=len(occupations), tasks=len(task_docs),
                 tools=sum(map(len, tools.values())), dimensions=quant.shape[1])
    output = dict(stats=stats, terms=terms, idf=vect.idf_.round(5).tolist(),
                  vectors=base64.b64encode(quant.tobytes()).decode("ascii"),
                  profiles=prototypes, fields=[f.split("|")[0] for f in fields])
    # Keep the original split for a retrospective check. No free text from a
    # resume enters the vocabulary or the public model file.
    _, (texts, labels) = read_data(resumes)
    x, _, y, _ = train_test_split(texts, labels, test_size=.2, random_state=42, stratify=labels)
    stats["training"] = len(x)
    classifier = LogisticRegression(alpha=.15, class_weight="balanced", max_iter=500)
    classifier.fit(vect.transform(x), y)
    domain = {}
    for line in (ROOT / "domain.txt").read_text(encoding="utf8").splitlines():
        label, title, anchors = line.split("|")
        assert title in output["fields"]
        index = classifier.classes_.tolist().index(label)
        domain[label] = dict(title=title, anchors=anchors.split(";"),
                             bias=float(classifier.intercept_[index].round(5)),
                             weights=classifier.coef_[index].round(5).tolist())
    output["domain"] = domain
    (ROOT / "web/semantic.json").write_text(json.dumps(output, separators=(",", ":")))
    print(stats, len(terms), "terms")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("resumes", type=Path)
    args = parser.parse_args()
    with threadpool_limits(limits=2):
        train(args.directory, args.resumes)
