import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { predict, compare, skills } from './analysis.js';

const model = JSON.parse(readFileSync('_site/model.json', 'utf8'));
const [resume, job] = Array.from(
  readFileSync('_site/index.html', 'utf8').matchAll(/data-example="([^"]+)"/g), match => match[1]
);

test('The example matches the Python classifiers and fuzzy score', () => {
  const [primary, neural, evidence] = predict(resume, model);
  assert.deepEqual(primary[0], ['Information Technology', 45.4]);
  assert.deepEqual(neural[0], ['Information Technology', 52.6]);
  assert.equal(evidence[0], 'sql');
  const m = compare(resume, job, 2, 3, model);
  assert.equal(m.score, 74.8);
  assert.deepEqual(m.missing, ['Kubernetes', 'Terraform']);
  assert.equal(m.cosine.toFixed(3), '0.544');
});

test('Unrecognized words, skill boundaries and zero requirements', () => {
  assert.deepEqual(predict('insufficient signal', model), [[], [], []]);
  assert.equal(compare('SQL', 'other', 1, 3, model).score, null);
  assert.equal(compare('SQL', 'SQL', 0, 0, model).score, 100);
  assert.deepEqual(skills('JavaScript C++ postgres AWS', model), ['AWS','C++','JavaScript','PostgreSQL']);
});
