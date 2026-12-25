// Numeric inference mirrors engine.py. All learned weights come from network.npz.
const dot = (x, y) => x.reduce((sum, term, j) => sum + term * y[j], 0);
const descending = xs => xs.map((_, i) => i).sort((a, b) => xs[b] - xs[a]);

function counts(words) {
  const result = new Map();
  for (const word of words) result.set(word, (result.get(word) || 0) + 1);
  return result;
}

function rank(scores, labels) {
  const max = Math.max(...scores);
  const softmax = scores.map(x => Math.exp(x - max));
  const total = softmax.reduce((a, b) => a + b);
  return descending(scores).slice(0, 5).map(i => {
    const label = ['HR', 'BPO'].includes(labels[i]) ? labels[i] :
      labels[i].split('-').map(word => word[0] + word.slice(1).toLowerCase()).join(' ');
    return [label, +(100 * softmax[i] / total).toFixed(1)];
  });
}

export function predict(text, model) {
  const words = counts(text.toLowerCase().match(/[a-z]+/g) || []);
  const raw = model.terms.map((word, i) =>
    words.has(word) ? (1 + Math.log(words.get(word))) * model.idf[i] : 0);
  if (raw.filter(Boolean).length < 3) return [[], [], []];
  const norm = Math.sqrt(dot(raw, raw));
  const x = raw.map(v => v / norm);
  const linear = model.coef.map((weights, i) => dot(weights, x) + model.intercept[i]);
  let hidden = x;
  for (let i = 0; i < 3; i++) {
    const weights = model['w' + i];
    const next = model['b' + i].slice();
    hidden.forEach((value, j) => {
      if (value) weights[j].forEach((w, k) => next[k] += w * value);
    });
    hidden = i < 2 ? next.map(v => Math.max(0, v)) : next;
  }
  const leading = model.coef[descending(linear)[0]];
  const contributions = x.map((v, i) => leading[i] * v);
  const evidence = descending(contributions).filter(i => contributions[i] > 0)
    .slice(0, 6).map(i => model.terms[i]);
  return [rank(linear, model.labels), rank(hidden, model.labels), evidence];
}

export function skills(text, model) {
  return Object.entries(model.patterns)
    .filter(([, pattern]) => new RegExp(pattern, 'i').test(text)).map(([name]) => name).sort();
}

function similarity(text, job) {
  const [a, b] = [text, job].map(s => counts(s.toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []));
  let ab = 0, aa = 0, bb = 0;
  for (const word of new Set([...a.keys(), ...b.keys()])) {
    const idf = a.has(word) && b.has(word) ? 1 : 1 + Math.log(3 / 2);
    const x = (a.get(word) || 0) * idf;
    const y = (b.get(word) || 0) * idf;
    ab += x * y;
    aa += x * x;
    bb += y * y;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

function membership(x) {
  return [Math.max(1 - 2*x, 0), 1 - Math.abs(2*x - 1), Math.max(2*x - 1, 0)];
}

export function compare(text, job, years, required, model) {
  const wanted = skills(job, model);
  const found = new Set(skills(text, model));
  const matched = wanted.filter(term => found.has(term));
  const missing = wanted.filter(term => !found.has(term));
  const experience = required ? Math.min(years / required, 1) : 1;
  const coverage = wanted.length ? matched.length / wanted.length : null;
  const levels = ['low', 'medium', 'high'];
  const points = [[0, 8, 15], [35, 50, 60], [70, 88, 100]];
  const rules = [];
  let total = 0;
  if (coverage !== null) {
    membership(coverage).forEach((a, i) => membership(experience).forEach((b, j) => {
      if (a*b > 0) {
        rules.push([levels[i], levels[j], a*b, points[i][j]]);
        total += a*b * points[i][j];
      }
    }));
  }
  return {matched, missing, experience, coverage, years, required, rules,
    score: coverage === null ? null : +total.toFixed(1), cosine: similarity(text, job)};
}
