import {compare, predict, skills} from './analysis.js';

const $ = selector => document.querySelector(selector);
const form = $('form');
const report = $('#report');
const warning = $('#warning');
let model;

async function readPDF(file) {
  if (file.size > 5 * 1024 * 1024) throw Error('Choose a PDF under 5 MB.');
  let task;
  let text = '';
  try {
    const pdf = await import('./pdf.js');
    pdf.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.js', import.meta.url).href;
    task = pdf.getDocument({data: new Uint8Array(await file.arrayBuffer()),
      isEvalSupported: false, useWasm: false, disableFontFace: true});
    const doc = await task.promise;
    if (doc.numPages > 10) throw Error();
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const {items} = await page.getTextContent();
      text += items.map(item => item.str || '').join(' ') + '\n';
      page.cleanup();
      if (text.length > 60000) break;
    }
  } catch {
    throw Error('Use an unlocked PDF of up to 10 pages or paste the resume text.');
  } finally {
    if (task) await task.destroy();
  }
  if (!text.trim()) throw Error('This PDF has no selectable text. Paste your resume instead.');
  return text;
}

function escapeText(value) {
  const span = document.createElement('span');
  span.textContent = value;
  return span.innerHTML;
}

function tags(list, theme = '') {
  return `<div class="chips ${theme}">${list.map(t => `<span>${escapeText(t)}</span>`).join('') || 'None detected'}</div>`;
}

function ranking(rows) {
  return rows.map(([name, value]) => `<div class="rank"><div>${escapeText(name)}
    <strong>${value}%</strong></div><progress aria-label="Model probability" value="${value}" max="100"></progress></div>`).join('');
}

function fields([primary, neural, evidence]) {
  if (!primary.length) return '<p>Too few recognized terms to rank fields. Include more of your work history and projects.</p>';
  return `<p class="note">Top five by logistic regression probability</p>${ranking(primary)}
    <h3>Terms supporting the leading field</h3>${tags(evidence)}
    <details><summary>Compare neural network results</summary>${ranking(neural)}</details>`;
}

function overlap(m) {
  if (m.score === null) return '<p>No glossary skills found in this job description. There is too little evidence to score it.</p>';
  return `<div class="score"><div><b>${m.score}</b> / 100</div><div>Overlap score<br><span>Skills + experience</span></div></div>
    <div class="stat">Skill coverage <strong>${m.matched.length} of ${m.missing.length + m.matched.length}</strong></div>
    <div class="stat">Experience <strong>${m.years} years · ${m.required} required</strong></div>
    <h3>Found in both</h3>${tags(m.matched, 'found')}
    <h3>Only in the job description</h3>${tags(m.missing, 'absent')}
    <details><summary>How the score was calculated</summary>
    <p>Each rule contributes its weight multiplied by its points. Skill coverage is ${(m.coverage*100).toFixed(1)}%.
    Experience credit is ${(100*m.experience).toFixed(1)}%.</p>
    <table><thead><tr><th>Skills</th><th>Experience</th><th>Weight</th><th>Points</th></tr></thead>
    <tbody>${m.rules.map(([a,b,w,p]) => `<tr><td>${a}</td><td>${b}</td><td>${(w*100).toFixed(1)}%</td><td>${p}</td></tr>`).join('')}</tbody></table></details>`;
}

function render(text, match) {
  const comparison = match ? `<h2>Job comparison</h2>${overlap(match)}
    <p class="note">Text cosine similarity &nbsp; ${match.cosine.toFixed(3)} · separate from the score</p>` :
    `<h2>Resume skills</h2><p>Terms found in the skill glossary</p>${tags(skills(text, model), 'found')}
    <p><a href="#job" id="add">Add a job description →</a></p>`;
  report.innerHTML = `<section class="intro"><div><div class="kicker">Analysis report</div>
    <h1 tabindex="-1">Your resume <em>profile</em></h1>
    <p>Explore the language in your resume and where it overlaps with the role.</p></div>
    <button class="secondary" id="print">Print / Save PDF</button></section>
    <div class="grid"><section class="card"><h2>Career fields</h2>${fields(predict(text, model))}</section>
    <section class="card">${comparison}</section></div>
    <div class="submit"><button class="secondary" id="edit">Edit inputs</button>
    <button id="clear">Clear and start over</button></div>`;
  $('#inputs').hidden = true;
  report.hidden = false;
  const back = $('nav a:last-child');
  back.textContent = '← New analysis';
  back.href = './';
  $('#print').onclick = () => window.print();
  $('#clear').onclick = () => { form.reset(); location.replace('./'); };
  function edit() {
    report.hidden = true;
    $('#inputs').hidden = false;
    back.textContent = 'How it works ↓';
    back.href = '#method';
    window.scrollTo(0, 0);
  }
  $('#edit').onclick = edit;
  if ($('#add')) $('#add').onclick = () => { edit(); $('#job').focus(); };
  $('#report h1').focus({preventScroll: true});
  window.scrollTo(0, 0);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('button[type=submit]');
  if (button.disabled) return;
  const original = button.textContent;
  button.disabled = $('#sample').disabled = true;
  button.textContent = 'Analyzing…';
  warning.hidden = true;
  try {
    const file = $('#pdf').files[0];
    let text = $('#resume').value.trim();
    const job = $('#job').value.trim();
    const years = form.elements.years.valueAsNumber;
    const required = form.elements.required.valueAsNumber;
    if (file && text) throw Error('Choose one resume input. Remove the PDF or clear the text.');
    if (file) text = await readPDF(file);
    if ((text.match(/[a-z]+/gi) || []).length < 5 || text.length > 60000)
      throw Error('Use a resume with at least five words and at most 60,000 characters.');
    if (job && !/[a-z]/i.test(job)) throw Error('Include words in the job description.');
    if (job && ![years,required].every(n => Number.isFinite(n) && n >= 0 && n <= 80))
      throw Error('Enter both experience values between 0 and 80 years.');
    if (!model) {
      const result = await fetch('./model.json');
      if (!result.ok) throw Error('The model did not load. Refresh the page and try again.');
      model = await result.json();
    }
    render(text, job ? compare(text, job, years, required, model) : null);
  } catch (error) {
    warning.textContent = error.message;
    warning.hidden = false;
    warning.scrollIntoView({block: 'center'});
  } finally {
    button.disabled = $('#sample').disabled = false;
    button.textContent = original;
  }
});
