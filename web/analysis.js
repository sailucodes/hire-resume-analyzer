// All evidence and scores are computed on the device. No applicant data goes into training.
const lines = s => s.trim().split(/\r?\n/).filter(Boolean);
const unique = a => [...new Set(a)];
const dot = (a,b) => a.reduce((out,n,i) => out + n*b[i], 0);
const tidy = s => s.normalize('NFKC').replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ').trim();
const escape = s => s.replace(/[.*+?^$()|[\]\\]/g,'\\$&').replace(/ /g,'[ -]+');
const split = s => s.split(';').map(tidy).filter(Boolean);
const levels = ['low','medium','high'];
const points = [[0,0,0],[35,50,60],[70,88,100]];
const round = n => Math.round(n*10)/10;
const general = new Set(['Research','Communication','Data analysis','Project coordination','Collaboration',
  'Computer science','Teamwork','Leadership','Organisation','Programming','Documentation','Dashboards',
  'Reporting','Technical support','Stakeholder management','Project management','Excel','Problem solving']);

export function createEngine(fields, glossary, data) {
  const roles = lines(fields).map(line => {
    const [name, core, extra] = line.split('|');
    return {name, core: split(core), extra: split(extra)};
  });
  if (roles.some((r,i) => r.name !== data.fields[i])) throw Error('Refresh the page to update the career profiles.');
  const dictionary = new Map();
  function add(name, options='') {
    const key = name.toLowerCase();
    if (!dictionary.has(key)) dictionary.set(key,{name,words:new Set([name])});
    split(options).forEach(w => dictionary.get(key).words.add(w));
  }
  for (const role of roles) [...role.core,...role.extra].forEach(name => add(name));
  lines(glossary).forEach(row => add(...row.split('|')));
  const patterns = [...dictionary.values()].map(({name,words}) => {
    // Single-letter languages require the normal capitalization.
    const source = [...words].sort((a,b)=>b.length-a.length).map(escape).join('|');
    return [name, new RegExp('(?<![\\w+#])(?:'+source+')(?![\\w+#])',name==='R'?'g':'gi')];
  });
  const dim = data.stats.dimensions;
  const bytes = Int8Array.from(atob(data.vectors), c => c.charCodeAt(0));
  const vocab = new Map(data.terms.map((word,i)=>[word,i]));
  function vectorize(text) {
    const counts = new Map();
    for (const word of text.toLowerCase().match(/[a-z]{2,}/g) || []) {
      const id = vocab.get(word);
      if (id !== undefined) counts.set(id,(counts.get(id)||0)+1);
    }
    const features = [];
    let norm = 0;
    for (const [id,n] of counts) {
      const weight = (1+Math.log(n))*data.idf[id];
      features.push([id,weight]);
      norm += weight*weight;
    }
    return features.map(([id,w])=>[id,w/Math.sqrt(norm)]);
  }
  function embed(text) {
    const output = new Float64Array(dim);
    for (const [id,weight] of vectorize(text)) {
      for(let j=0;j<dim;j++) output[j]+=weight*bytes[id*dim+j];
    }
    const length = Math.sqrt(dot(output,output))||1;
    return output.map(x=>x/length);
  }

  const domains=Object.values(data.domain).map(row=>({...row,
    checks:row.anchors.map(a=>[a,new RegExp('(?<![\\w+#])'+escape(a)+'(?![\\w+#])','i')])}));
  function industrySignals(text){
    const features=vectorize(text);
    const signals=new Map();
    for (const {title,checks,bias,weights} of domains) {
      const terms=checks.filter(([,re])=>re.test(text)).map(([term])=>term);
      // Avoid inferring an industry from a stray word or job title.
      if(terms.length<2)continue;
      const logit=features.reduce((s,[id,v])=>s+v*weights[id],bias);
      if(logit<1.0)continue;
      const weight=Math.min(logit,6)*1.65+Math.min(terms.length,6);
      if(!signals.has(title)||weight>signals.get(title).weight)signals.set(title,{terms,weight});
    }
    return signals;
  }

  function extract(text, job=false) {
    const hits = new Map();
    for (const [name, re] of patterns) {
      re.lastIndex=0;
      for(const hit of text.matchAll(re)) {
        const left = text.slice(Math.max(0,hit.index-95),hit.index);
        const right = text.slice(hit.index+hit[0].length,hit.index+hit[0].length+48);
        if (name==='Reporting' && /^\s*(?:to\b|structure\b|line\b|manager\b|hierarchy\b)/i.test(right)) continue;
        if (name==='Partnerships' && /^\s+(?:documents|paperwork|files)\b/i.test(right)) continue;
        if (name==='Go' && hit[0].toLowerCase()==='go' && !/\b(?:programming|language|developer|services|backend)\b/i.test(right+left) && !/[,/]/.test(right[0]||'')) continue;
        if (name==='Excel' && /^\s+(?:at|in|as)\b/i.test(right)) continue;
        if (name==='Word' && !/microsoft|ms word/i.test(hit[0])) continue;
        if (name==='Java' && /^script/i.test(right)) continue;
        if (name==='R' && /^\s*&\s*D\b/.test(right)) continue;
        if (/\b(?:no|never|without|lack(?:ing)?|unfamiliar with|do not have|not proficient in|not familiar with|not experienced in|never used|haven't used)\s+(?:(?:prior |professional |previous |hands-on |practical )?(?:experience|knowledge|skills?|training|proficiency)\s+(?:in|with|of|using)\s+)?$/i.test(left)) continue;
        if (job && /^\s+(?:experience\s+)?(?:is\s+)?(?:not required|unnecessary|not needed)\b/i.test(right)) continue;
        const learning = /(?:currently learning|learning now|studying|(?<!machine |deep |reinforcement |supervised )learning|introductory|beginner|exploring|familiarizing myself with)\s*[:\-]?\s*[^.;]{0,78}$/i.test(left);
        if (!hits.has(name)||!learning) hits.set(name,{term:hit[0],learning});
      }
    }
    return hits;
  }

  function analyzeResume(text) {
    const records=resumeLines(text).map(s => ({text:s,skills:extract(s),vector:embed(s)}));
    const found=new Map();
    for (const record of records) {
      for(const [name,hit] of record.skills) {
        const prior=found.get(name);
        const applied=/\b(built|managed|implemented|analyzed|developed|designed|delivered|created|led|coordinated|trained|deployed|integrated|using|used|applied)\b/i.test(record.text);
        const value=hit.learning?.25:applied?1.15:1;
        if (!prior || value>prior.value) found.set(name,{...hit,value,text:record.text});
      }
    }
    const context=records.map(r=>r.text).join(' ');
    const semantic=embed(context);
    const signals=industrySignals(records.filter(r=>!/\b(?:no|never|without|not|currently learning)\b/i.test(r.text)).map(r=>r.text).join(' '));
    const ranks=[];
    for(const [i,role] of roles.entries()) {
      const core=role.core.filter(k=>found.has(k)&&!found.get(k).learning);
      const extra=role.extra.filter(k=>found.has(k)&&!found.get(k).learning);
      const meaning=Math.max(0,dot(semantic,data.profiles[i]));
      const industry=signals.get(role.name);
      // A model similarity or common tool alone cannot introduce a career.
      if(!industry && (!core.length || core.length+extra.length<2)) continue;
      if (!industry && core.length===1 && (general.has(core[0]) || extra.length<2)) continue;
      const sum=arr=>arr.reduce((a,k)=>a+found.get(k).value,0);
      // A stack listed on one line carries less evidence than distinct examples.
      const sources = new Map();
      for(const name of core) {
        const item=found.get(name);
        sources.set(item.text, (sources.get(item.text)||0)+item.value);
      }
      const breadth=[...sources.values()].reduce((a,v)=>a+Math.min(v,2)+.25*Math.max(0,v-2),0);
      const weight=2*breadth+Math.min(2.5,.45*sum(extra))+meaning*2+(industry?.weight||0);
      const terms=unique([...core,...(industry?.terms||[])]);
      ranks.push({name:role.name,terms:unique([...terms,...extra]).slice(0,7),core:terms.length,weight,
        signal:terms.length>=3?'Strong evidence':terms.length>=2?'Some evidence':'Limited evidence'});
    }
    ranks.sort((a,b)=>b.weight-a.weight);
    const best=ranks[0]?.weight||0;
    const careers=ranks.filter(r=>r.weight>=best*.32).slice(0,5);
    const uncertain=!careers.length||careers[0].core<2||careers[1]?.weight>best*.9;
    return {found,records,careers,uncertain};
  }

  function analyze(resume,job='',years=null,required=null) {
    if ((resume.match(/[a-z]+/gi)||[]).length<5 || resume.length>60000) throw Error('Use a resume with at least five words and up to 60,000 characters.');
    if (job.length>20000 || (job.trim() && !/[a-z]/i.test(job))) throw Error('Enter a job description with words and up to 20,000 characters.');
    const {found,records,careers,uncertain}=analyzeResume(resume);
    const result={careers,uncertain,skills:[...found].filter(([,v])=>!v.learning).map(([k])=>k).sort(),
      learning:[...found].filter(([,v])=>v.learning).map(([k])=>k).sort()};
    if (!job.trim()) return result;
    for (const n of [years,required]) if (n!==null && (!Number.isFinite(n)||n<0||n>80)) throw Error('Experience should be between 0 and 80 years.');
    if(required>0 && years===null) throw Error('Enter your years of experience, including 0, or clear the role minimum.');
    const {items,unmapped}=requirements(job,extract,found);
    const rows=items.map(item=>matchEvidence(item,found,records,embed));
    const passages=unique(items.map(i=>i.phrase)).filter(s=>s.split(' ').length>=4);
    const parallels=[];
    for (const phrase of passages) {
      const query=embed(phrase);
      let best=null;
      for(const record of records) {
        if(record.text.split(' ').length<6 || !record.skills.size || /@|https?:/.test(record.text))continue;
        const similarity=dot(query,record.vector);
        if(similarity>.3 && (!best||similarity>best.similarity))
          best={phrase,passage:record.text,similarity};
      }
      if(best)parallels.push(best);
    }
    parallels.sort((a,b)=>b.similarity-a.similarity);
    const weight=rows.reduce((sum,r)=>sum+r.weight,0);
    const credit=rows.reduce((sum,r)=>sum+r.weight*r.credit,0);
    const coverage=weight?credit/weight:null;
    const experience=required>0?Math.min(1,years/required):null;
    const enough=rows.length>=2 && rows.some(r=>r.group!=='Preferred');
    const scored=enough?fuzzy(coverage,experience):{score:null,rules:[]};
    result.match={rows,unmapped,coverage,experience,years,required,...scored,parallels:parallels.slice(0,3),
      caution:rows.length<4||unmapped.length>0,advice:suggestions(rows)};
    return result;
  }
  return {analyze,extract,embed,stats:{...data.stats,profiles:roles.length,skills:patterns.length}};
}

function resumeLines(text) {
  return text.replace(/\r/g,'').replace(/([a-z,])\s*\n\s*(?=[a-z])/g,'$1 ')
    .split(/\n|[•▪●]|(?<=[.!?])\s+(?=[A-Z])/)
    .map(tidy).filter(s=>s.length>1).flatMap(s=>s.match(/.{1,380}(?:\s|$)|.{1,380}/g)||[]);
}

export function fuzzy(coverage,experience) {
  if(experience===null) return {score:round(coverage*100),rules:[]};
  const membership=x=>[Math.max(0,1-2*x),1-Math.abs(2*x-1),Math.max(0,2*x-1)];
  const rules=[];
  membership(coverage).forEach((a,i)=>membership(experience).forEach((b,j)=>{
    if(a*b>0) rules.push({skill:levels[i],experience:levels[j],weight:a*b,points:points[i][j]});
  }));
  const score=rules.reduce((s,r)=>s+r.weight*r.points,0);
  return {score:round(score),rules};
}

const groups = {'Required': 1, 'Responsibilities': .7, 'Preferred': .4};
const headers = [
  ['Ignore', /^(?:about (?:the |our )?(?:role|job|internship|company|us)|what (?:we offer|you will gain|you get)|who should apply|benefits|perks|compensation|terms (?:&|and) conditions|how to apply|application process|equal opportunity|privacy policy|why join us)\b/i],
  ['Preferred', /^(?:preferred(?: background| requirements| qualifications| skills)?|desirable(?: skills)?|nice to have|bonus(?: skills)?|good to have|additional qualifications)\b/i],
  ['Required', /^(?:(?:basic|minimum|essential|mandatory|key|required|core|technical|job) )?(?:requirements|qualifications|skills|competencies|experience required|must[- ]haves?|what you bring|what we (?:are looking|look) for|required|mandatory|essential)\b/i],
  ['Responsibilities', /^(?:(?:main|key|job|your|primary|core) )?(?:responsibilities|duties|what you(?:'ll| will) do|role overview|job description|tasks|day to day)\b/i]
];
const metadata=/^(?:reporting (?:to|structure|line)|reports to|duration|location|salary|stipend|application deadline|contact|email|internship type|job title|department|work mode|employment type|job type|page \d|www\.|https?:|phone|address|-\s*page|vacancies|work location|start date)\b/i;
const advice = {
  Communication:'Give an example of explaining a finding to a teammate or external audience. Name the audience and the outcome.',
  'Event outreach':'If you contacted schools, clubs or attendees, describe the channels you used and the response.',
  'Event planning':'Mention an event you helped organize, the logistics you owned and its scale.',
  Outreach:'If you contacted potential partners, describe who you reached and how you followed up.',
  Partnerships:'Describe a collaboration you helped set up, including your part in the follow-up.',
  'Data tracking':'Show what you tracked, the tool used and how often you updated the record.',
  Reporting:'Describe a recurring report, its audience and the decision it supported.',
  Dashboards:'Name a dashboard, its metrics and who used it.',
  KPIs:'Identify one performance indicator you measured and how you maintained it.',
  'Project coordination':'Describe a handoff, milestone or dependency you managed with another team.',
  'Database management':'Mention the records you organized and the steps you took to keep them accurate.',
  Research:'Show the question you investigated, your sources and a conclusion or recommendation.',
  'Mentor coordination':'If you scheduled or supported mentors, include the number of participants and your duties.',
  'Startup scouting':'Consider a short comparison of early-stage companies using product, stage and market criteria.',
  Documentation:'Link a short technical note, decision log or guide you actually wrote.',
  Organisation:'Explain how you prioritized tasks or maintained a schedule across a team.'
};

function requirements(job,extract,found) {
  const selected=new Map(), unmapped=[];
  const raw=job.replace(/\r/g,'').replace(/([a-z,])[ \t]*\n[ \t]*(?=[a-z])(?!preferred\b|required\b|skills\b|responsibilities\b|terms\b|reporting\b|benefits\b)/g,'$1 ').replace(/[•▪●◦]/g,'\n- ')
    .replace(/([.!?;])\s+(?=[A-Z])/g,'$1\n')
    .replace(/\s+(?=(?:Key Responsibilities|Basic Requirements|Preferred Background|Terms & Conditions|What You Will Gain|Who Should Apply|Required Skills|Preferred Skills|Reporting to:)\b)/g,'\n');
  let group='Required', block='', bullet=false;
  function flush() {
    const text=tidy(block);
    block='';
    if(!text||group==='Ignore'||metadata.test(text)||/^[\d +()./-]+$/.test(text)
      || /^(?:internship opportunity|job opening|we are hiring|apply now)\b/i.test(text)) return;
    const pieces=text.split(/[,;]\s*(?=(?:but |and )?(?:preferred|required|bonus|nice to have|mandatory)\b)|\s+(?=but (?:not )?required\b)/i);
    let current=group;
    for(const phrase of pieces) {
      if(/^(?:preferred|bonus|nice to have)\b/i.test(phrase))current='Preferred';
      if(/^(?:required|mandatory)\b/i.test(phrase))current='Required';
      const section=/\b(?:preferred|nice[- ]to[- ]have|a plus|desirable|bonus)\b/i.test(phrase)?'Preferred':
        /\b(?:mandatory|must have|essential|required)\b/i.test(phrase)?'Required':current;
      const detected=extract(phrase,true);
      // Alternatives such as "SQL or Python" require just one of the options.
      const ordered=[...detected].sort((a,b)=>phrase.indexOf(a[1].term)-phrase.indexOf(b[1].term));
      for(let i=1;i<ordered.length;i++) {
        const [a,first]=ordered[i-1], [b,second]=ordered[i];
        const between=phrase.slice(phrase.indexOf(first.term)+first.term.length,phrase.indexOf(second.term));
        if (/^\s+or\s+$/i.test(between)) {
          const remove=found.has(b)&&(!found.has(a)||found.get(a).learning)?a:b;
          detected.delete(remove);
        }
      }
      if(detected.has('KPI dashboards')) { detected.delete('KPIs'); detected.delete('Dashboards'); }
      if(!detected.size && phrase.length>3 && !/^\d+.*years?/.test(phrase)) unmapped.push(phrase);
      for(const [name,{term}] of detected) {
        // Keep longer skill names when the only hit is nested inside another skill.
        if([...detected.values()].some(v=>v.term.length>term.length && v.term.toLowerCase().includes(term.toLowerCase()) &&
          !phrase.toLowerCase().replace(v.term.toLowerCase(),'').includes(term.toLowerCase()))) continue;
        if(selected.has(name)&&selected.get(name).weight>=groups[section]) continue;
        selected.set(name,{name,group:section,weight:groups[section],phrase});
      }
    }
  }
  for(const value of raw.split('\n')) {
    let line=tidy(value);
    if(!line)continue;
    const isBullet=/^(?:[-*]\s+|\d+[.)]\s+)/.test(line);
    line=line.replace(/^(?:[-*]\s+|\d+[.)]\s+)/,'');
    if(metadata.test(line)||/^[\d +()./-]+$/.test(line)) {flush();bullet=false;continue;}
    const head=headers.find(([,re])=>re.test(line) && (line.match(re)[0].length===line.length ||
      /^[ :\-]/.test(line.slice(line.match(re)[0].length))));
    if(head) {
      flush(); group=head[0];bullet=false;
      line=line.replace(head[1],'').replace(/^[\s:.-]+/,'');
    }
    if(!line||group==='Ignore')continue;
    if(isBullet||!bullet||/[.!?;]$/.test(block)) {flush();bullet=isBullet;}
    block+=' '+line;
  }
  flush();
  return {items:[...selected.values()].sort((a,b)=>b.weight-a.weight),unmapped:unique(unmapped)};
}

const bridges={
  Communication:/\b(?:coordinated|collaborated|presented|liaised|explained|worked closely)\b.{0,95}\b(?:team|clients?|partners?|audience|colleagues?|stakeholders?)\b/i,
  'Project coordination':/\b(?:coordinated|organised|organized|oversaw|facilitated)\b.{0,80}\b(?:project|integration|team|delivery|release|workstream|milestone)s?\b/i,
  'Data tracking':/\b(?:analy[sz]ed|tracking|tracked|monitored|maintained|categorizing)\b.{0,65}\b(?:data|reports?|records?|sources?|datasets?|metrics|persistence|progress)\b/i,
  'Database management':/\b(?:maintained records|SQL|DynamoDB|PostgreSQL|database administration)\b/i,
  'KPI dashboards':/\b(?:dashboards?|performance metrics|KPI)\b/i,
  'Startup evaluation':/\b(?:market research|competitive analysis|business analysis|technology evaluation)\b/i,
  'Reporting':/\b(?:data dashboards|technical writing|created dashboards|analytical reports)\b/i,
  'Organisation':/\b(?:organised|organized|scheduled|prioriti[sz]ed|coordinated)\b/i,
  'Research':/\b(?:investigated|investigate|evaluated|literature review|reviewed studies)\b/i,
  'Collaboration':/\b(?:collaborated|partnered|coordinated|worked with a team)\b/i,
  'Stakeholder management':/\b(?:client engagement|client presentations|liaised with|stakeholder communication)\b/i,
  'Mentor coordination':/\b(?:mentored|coached|mentor program)\b/i,
  'Leadership':/\b(?:led|supervised|managed)\b.{0,30}\b(?:people|team|staff|developers)\b/i,
  'Computer science':/\b(?:informatics|software engineering|computer engineering)\b/i,
  'Machine learning':/\b(?:scikit.learn|random forests?|predictive models?|PyTorch|TensorFlow)\b/i,
  'Artificial intelligence':/\b(?:machine learning|deep learning|LLMs?|natural language processing)\b/i
};
function matchEvidence(item,found,records,embed) {
  const direct=found.get(item.name);
  if (direct) return {...item,credit:direct.learning?.25:1,kind:direct.learning?'Learning':'Direct',evidence:direct.text};
  const bridge=bridges[item.name];
  const related=bridge && records.find(r=>bridge.test(r.text)&&!/\b(no|never|without|not|lack)\b/i.test(r.text));
  if(related)return {...item,credit:.5,kind:'Related',evidence:related.text};
  // Semantic neighbors are suggestions for review, never automatic skill credit.
  const vector=embed(item.name+' '+item.phrase);
  let best=.68, hint='';
  for(const r of records) {
    if(r.text.split(' ').length<6 || !r.skills.size)continue;
    const similarity=dot(vector,r.vector);
    if(similarity>best){best=similarity;hint=r.text;}
  }
  return {...item,kind:'No evidence',credit:0,evidence:'',hint};
}
function suggestions(rows) {
  return rows.filter(r=>r.credit<1).sort((a,b)=>b.weight-a.weight||a.credit-b.credit)
    .slice(0,4).map(r=>({name:r.name,tip:r.kind==='Learning'?
      'Keep this under learning until you can show a hands-on project.':advice[r.name]||
      'If you have used '+r.name+', add a project example with your action and the result. Otherwise, treat this as a development goal.'}));
}
