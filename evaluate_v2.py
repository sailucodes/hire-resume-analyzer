"""Retrospective compatibility check on the old 24-label split. Only counts leave the process."""
import argparse
import json
import subprocess
from collections import Counter
from pathlib import Path

from sklearn.model_selection import train_test_split

from train import ROOT, read_data

# A broad legacy label may correspond to multiple modern profiles.
mapping = {row.split("|")[0]: {row.split("|")[1]}
           for row in (ROOT / "domain.txt").read_text(encoding="utf8").splitlines()}
mapping["ENGINEERING"].update(["Civil Engineering", "Software Engineering", "Robotics",
                               "Electrical Engineering", "Manufacturing", "Automotive Engineering",
                               "Embedded Systems & IoT"])
mapping["DESIGNER"].update(["Architecture", "UX & Product Design"])
mapping["DIGITAL-MEDIA"].add("Media & Journalism")
mapping["HEALTHCARE"].add("Pharmacy")
mapping["INFORMATION-TECHNOLOGY"].update([
    "Cloud Computing", "Data Analytics", "Business Intelligence", "Data Engineering",
    "Software Engineering", "Machine Learning & AI", "Data Science", "Backend Engineering",
    "Frontend Engineering", "Full Stack Development", "Mobile Development", "DevOps & Reliability",
    "Cybersecurity", "Network Engineering", "Database Administration", "Software Testing", "AI Applications",
])
script = """
import {readFileSync as read} from 'node:fs';
import {createEngine} from './web/analysis.js';
const engine=createEngine(read('web/fields.txt','utf8'),read('web/aliases.txt','utf8'),
    JSON.parse(read('web/semantic.json','utf8')));
const results=JSON.parse(read(0,'utf8')).map(t=>engine.analyze(t.slice(0,60000)).careers.map(c=>c.name));
process.stdout.write(JSON.stringify(results));
"""


def evaluate(path):
    _, (texts, labels) = read_data(path)
    _, test, _, truth = train_test_split(texts, labels, test_size=.2, random_state=42, stratify=labels)
    result = subprocess.run(["node", "--input-type=module", "-e", script], cwd=ROOT,
                            input=json.dumps(test), text=True, capture_output=True, check=True)
    counts = Counter()
    for label, ranks in zip(truth, json.loads(result.stdout), strict=True):
        counts["records"] += 1
        counts["abstained"] += int(not ranks)
        counts["first"] += int(bool(set(ranks[:1]) & mapping[label]))
        counts["any"] += int(bool(set(ranks) & mapping[label]))
    print(json.dumps(counts))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("dataset", type=Path)
    evaluate(parser.parse_args().dataset)
