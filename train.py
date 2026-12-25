"""Reproduce the benchmark and export just the numerical inference parameters."""
import argparse
import csv
import io
import json
import re
import zipfile
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, classification_report, f1_score, top_k_accuracy_score
from sklearn.model_selection import train_test_split
from sklearn.neural_network import MLPClassifier
from threadpoolctl import threadpool_limits

ROOT = Path(__file__).resolve().parent


def read_data(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as archive:
            name, = [n for n in archive.namelist() if Path(n).name == "Resume.csv"]
            data = archive.read(name)
    else:
        data = path.read_bytes()
    csv.field_size_limit(5_000_000)
    rows = csv.DictReader(io.StringIO(data.decode("utf-8-sig"), newline=""))
    unique = {}
    total = 0
    for row in rows:
        total += 1
        text = " ".join(re.findall(r"[a-z]+", row["Resume_str"].lower()))
        label = row["Category"].strip()
        if text and label:
            if unique.setdefault(text, label) != label:
                unique[text] = None
    examples = [(text, label) for text, label in unique.items() if label]
    return total, list(zip(*examples))


def train(path):
    total, (texts, labels) = read_data(path)
    train_x, test_x, train_y, test_y = train_test_split(
        texts, labels, test_size=0.2, random_state=42, stratify=labels
    )
    terms = sorted(set((ROOT / "terms.txt").read_text().split()))
    tfidf = TfidfVectorizer(vocabulary=terms, sublinear_tf=True, token_pattern=r"[a-z]+")
    x = tfidf.fit_transform(train_x)
    test = tfidf.transform(test_x)
    metrics = dict(rows=total, train=len(train_x), test=len(test_x),
                   excluded=total-len(texts), vocabulary=len(terms), seed=42)
    models = {
        "logistic": LogisticRegression(alpha=0.2, max_iter=500),
        "neural": MLPClassifier(hidden_layer_sizes=(96, 48), max_iter=150,
                                early_stopping=True, n_iter_no_change=12,
                                batch_size=64, random_state=42)
    }
    for name, model in models.items():
        model.fit(x, train_y)
        predictions = model.predict(test)
        metrics[name] = {
            "accuracy": accuracy_score(test_y, predictions),
            "macro_f1": f1_score(test_y, predictions, average="macro"),
            "top_5": top_k_accuracy_score(test_y, model.predict_proba(test), k=5,
                                          labels=model.classes_)
        }
        print(name, metrics[name])
    network = models["neural"]
    for name, model in models.items():
        metrics[name]["per_class"] = classification_report(
            test_y, model.predict(test), output_dict=True, zero_division=0
        )
    linear = models["logistic"]
    assert np.array_equal(linear.classes_, network.classes_)
    # Export only a curated vocabulary, broad job fields and numerical parameters.
    np.savez_compressed(ROOT / "network.npz", terms=terms, labels=network.classes_.astype(str),
                        coef=linear.coef_, intercept=linear.intercept_,
                        idf=tfidf.idf_, **{f"w{i}": w for i, w in enumerate(network.coefs_)},
                        **{f"b{i}": b for i, b in enumerate(network.intercepts_)})
    (ROOT / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n")
    print({k: v for k, v in metrics.items() if k not in models})


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path, help="Resume.csv or a ZIP containing it")
    with threadpool_limits(limits=1):
        train(parser.parse_args().dataset)
