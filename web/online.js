import {createEngine} from './analysis.js';

const $ = sel=>document.querySelector(sel);
const form=$('form'), report=$('#report'), status=$('#warning'), submit=$('#submit');
const local=document.body.dataset.mode!=='online';
const inputs=['resume','job'];
let engine;
const samples={
 resume:'IT support analyst with two years of experience managing Windows servers and Linux systems. I wrote Python scripts for network troubleshooting and SQL reporting. I provided technical support for hardware and software and deployed Docker containers on AWS.',
 job:'Required skills\nLinux, AWS, SQL, Python and Docker.\nResponsibilities\nProvide technical support and document incidents.\nPreferred skills\nKubernetes and Terraform.',
 years:'2',required:'3'
};
function esc(s) {
  const el=document.createElement('span');
  el.textContent=String(s);
  return el.innerHTML;
}
const chips=(values,style='')=>`<div class="chips">${values.map(s=>`<span class="chip ${style}">${esc(s)}</span>`).join('')}</div>`;
const states=['Direct','Related','Learning','No evidence'];
const styleFor=state=>state==='No evidence'?'missing':state;
const pct=x=>(x*100).toFixed(1)+'%';

async function loadEngine(){
  const data=await Promise.all(['fields.txt','aliases.txt','semantic.json'].map(async path=>{
    const response=await fetch(new URL(path,import.meta.url));
    if(!response.ok)throw Error('Model unavailable. Reload the page and try again.');
    return path.endsWith('json')?response.json():response.text();
  }));
  return createEngine(...data);
}
async function readPDF(file) {
  if(file.size>5*1024*1024)throw Error('Please choose a PDF of up to 5 MB.');
  if(local){
    const data=new FormData();
    data.append('pdf',file);
    const response=await fetch('./extract',{method:'POST',body:data});
    const out=await response.json();
    if(!response.ok)throw Error(out.error);
    return out.text;
  }
  let task, text='';
  try {
    const pdf=await import('./pdf.js');
    pdf.GlobalWorkerOptions.workerSrc=new URL('./pdf.worker.js',import.meta.url).href;
    task=pdf.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,
      useWasm:false,disableFontFace:true});
    const doc=await task.promise;
    if(doc.numPages>10)throw Error();
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n);
      const {items}=await page.getTextContent();
      for(const item of items) {
        if(!('str' in item))continue;
        text+=item.str+(item.hasEOL?'\n':' ');
        if(text.length>100000)throw Error();
      }
      text+='\n';
      page.cleanup();
    }
  } catch {
    throw Error('Use an unlocked PDF with selectable text, up to 10 pages, or paste the text.');
  } finally {if(task)await task.destroy();}
  if(!text.trim()) throw Error('No selectable text found. Paste the text from your scan.');
  return text;
}
function showFile(id){
  const el=$('#'+id+'-pdf'), file=el.files[0], box=el.closest('.drop');
  box.querySelector('span').innerHTML=file?`<strong>${esc(file.name)}</strong><small>Click to replace PDF</small>`:
    '<strong>Choose a PDF</strong> or drop it here<small>Selectable text · 5 MB · 10 pages</small>';
  box.classList.toggle('active',!!file);
  box.nextElementSibling.hidden=!file;
}
for(const id of inputs){
  const el=$('#'+id+'-pdf'), box=el.closest('.drop');
  el.onchange=()=>showFile(id);
  box.nextElementSibling.onclick=()=>{el.value='';showFile(id);};
  box.ondragover=e=>e.preventDefault();
  box.ondrop=e=>{
    e.preventDefault();
    if(e.dataTransfer.files.length!==1)return warn('Choose one PDF at a time.');
    el.files=e.dataTransfer.files;
    showFile(id);
  };
}
function warn(msg){
  status.textContent=msg;status.hidden=false;status.scrollIntoView({block:'center'});
}
function careers(data){
  if(!data.careers.length)return '<p>There is too little specific evidence to rank careers. Include concrete tools and examples of work.</p>';
  return data.careers.map((r,i)=>`<div class="role"><div class="row">
    <h3>${i+1}. ${esc(r.name)}</h3><span class="badge ${r.core>=3?'positive':''}">${r.signal}</span></div>
    ${chips(r.terms)}</div>`).join('')+
    (data.uncertain?'<p class="notice">The leading fields are close or weakly supported. Treat the ordering as exploratory.</p>':'');
}
function summary(m){
  const counts=states.map(s=>`<div class="${styleFor(s)}"><b>${m.rows.filter(r=>r.kind===s).length}</b>${s}</div>`).join('');
  return `<h2>Job comparison</h2>
    ${m.score!==null?`<div class="score"><span><b>${m.score}</b> / 100</span><strong>${m.experience===null?'Evidence coverage':'Overlap score'}</strong></div>`:
      '<p class="notice">Too few recognized requirements for a meaningful score. Include the main duties and required skills.</p>'}
    <div class="counts">${counts}</div>
    <p class="note">${m.rows.length} recognized criteria · ${m.experience===null?'No experience adjustment':esc(m.years)+' of '+esc(m.required)+' years'}</p>
    <p class="note">The score reflects documented evidence. It cannot predict your chance of selection.</p>
    ${m.caution && m.score!==null?'<p class="notice">Limited coverage. Some wording may need manual review.</p>':''}
    <details><summary>How the score was calculated</summary>
      <p>Required items weigh 1, responsibilities 0.7 and preferences 0.4. Each distinct criterion counts once, at its highest priority. Direct matches earn 100%, related evidence 50%, learning 25% and absent evidence 0%.</p>
      ${m.coverage===null?'':`<p>Weighted evidence coverage <strong>${pct(m.coverage)}</strong>. ${m.experience===null?'No positive minimum was entered, so years add no points.':'Experience credit '+pct(m.experience)+'. The score combines active rules below. With no skill evidence the score stays zero.'}</p>`}
      ${m.rules.length?`<ul>${m.rules.map(r=>`<li>${r.skill} coverage, ${r.experience} experience · ${pct(r.weight)} × ${r.points} points</li>`).join('')}</ul>`:''}
    </details>`;
}
function matrix(m){
  const filters=['All',...states.filter(s=>m.rows.some(r=>r.kind===s))];
  const items=m.rows.map(r=>`<details data-status="${r.kind}">
    <summary><span class="chip status ${styleFor(r.kind)}">${r.kind}</span>${esc(r.name)}
      <span class="badge group">${r.group}</span></summary>
    <p><strong>Job description</strong> · ${esc(r.phrase)}</p>
    <p><strong>Resume evidence</strong> · ${r.evidence?esc(r.evidence):'No clear evidence found in the extracted text.'}</p>
    ${r.kind==='Related'?'<p>Related wording suggests experience, but does not establish the full requirement.</p>':''}
    ${r.hint?`<p><strong>Review this related passage</strong> · ${esc(r.hint)} (no credit assigned)</p>`:''}
    </details>`).join('');
  return `<section class="card matrix"><h2>Requirement evidence</h2>
    <p class="note">Expand a row to check the original text. A mention alone does not prove proficiency.</p>
    <div class="filters">${filters.map((v,i)=>`<button aria-pressed="${!i}" class="${i?'secondary':''}">${v}</button>`).join('')}</div>
    ${items}
    ${m.unmapped.length?`<details><summary>Unscored text to review (${m.unmapped.length})</summary><ul>${m.unmapped.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></details>`:''}
    </section>`;
}
function relatedPassages(m) {
  if(!m?.parallels.length)return '';
  return `<section class="card"><h2>Related passages</h2>
    <p class="note">The language model found these passages close in meaning. Review the context before using them. Similarity alone earns no skill credit.</p>
    ${m.parallels.map(({phrase,passage})=>`<details><summary>${esc(phrase)}</summary>
    <p><strong>From your resume</strong> · ${esc(passage)}</p></details>`).join('')}</section>`;
}
function render(data) {
  const m=data.match;
  const skills=`<h2>Resume skills</h2>${data.skills.length?chips(data.skills,'positive'):'<p>No glossary terms detected.</p>'}
    ${data.learning.length?`<h3 class="help">Currently learning</h3>${chips(data.learning,'Learning')}`:''}`;
  report.innerHTML=`<div class="intro"><div><p class="eyebrow">Analysis report</p><h1 tabindex="-1">Your resume <em>profile</em></h1></div>
    <div class="actions"><button class="secondary" id="edit">Edit inputs</button><button id="print">Print / Save PDF</button></div></div>
    <div class="grid"><section class="card"><h2>Career fields</h2>${careers(data)}</section>
    <section class="card">${m?summary(m):skills}</section></div>
    ${m?matrix(m):''}
    ${relatedPassages(m)}
    ${m?.advice.length?`<section class="card"><h2>Where to add detail</h2><p>Use these prompts only for work you have done.</p>
      ${m.advice.map(r=>`<p class="tip"><strong>${esc(r.name)}</strong> · ${esc(r.tip)}</p>`).join('')}</section>`:''}
    ${m?`<section class="card">${skills}</section>`:''}
    <div class="submit"><span>62 career fields · ${engine.stats.skills} glossary entries</span><button id="clear" class="secondary">Clear and start over</button></div>`;
  report.hidden=false;
  $('#inputs').hidden=true;
  const edit=()=>{
    report.hidden=true;report.replaceChildren();
    $('#inputs').hidden=false;window.scrollTo(0,0);
  };
  $('#edit').onclick=edit;
  $('#clear').onclick=()=>{
    form.reset(); for(const el of form.querySelectorAll('textarea,input'))el.value='';
    inputs.forEach(showFile);edit();
  };
  $('#print').onclick=()=>window.print();
  const filters=report.querySelectorAll('.filters button');
  filters.forEach(button=>button.onclick=()=>{
    filters.forEach(b=>{b.classList.toggle('secondary',b!==button);b.setAttribute('aria-pressed',b===button);});
    for(const el of report.querySelectorAll('[data-status]'))el.hidden=button.textContent!=='All'&&el.dataset.status!==button.textContent;
  });
  $('#report h1').focus({preventScroll:true});window.scrollTo(0,0);
}
async function input(id) {
  const file=$('#'+id+'-pdf').files[0], text=$('#'+id).value.trim();
  if(file&&text) throw Error('Choose either PDF or text for the '+(id==='job'?'job description':'resume')+'.');
  return file?readPDF(file):text;
}
function numeric(name){
  const el=form.elements[name];
  return el.value===''?null:el.valueAsNumber;
}
form.onsubmit=async event=>{
  event.preventDefault();
  if(submit.disabled)return;
  status.hidden=true;
  const label=submit.textContent;
  submit.disabled=$('#sample').disabled=true;submit.textContent='Analyzing…';
  try{
    const [resume,job]=await Promise.all(inputs.map(input));
    engine??=await loadEngine();
    render(engine.analyze(resume,job,numeric('years'),numeric('required')));
  }catch(e){warn(e.message);}
  finally{submit.disabled=$('#sample').disabled=false;submit.textContent=label;}
};
$('#sample').onclick=()=>{
  if([...form.querySelectorAll('input,textarea')].some(el=>el.value)&&!confirm('Replace the current form with the sample?'))return;
  for(const id of inputs){$('#'+id+'-pdf').value='';showFile(id);}
  for(const [key,value] of Object.entries(samples))form.elements[key].value=value;
  form.requestSubmit();
};
if(document.body.dataset.mode==='submitted')form.requestSubmit();
