import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import test from 'node:test';
import {createEngine, fuzzy} from './analysis.js';

const engine=createEngine(read('web/fields.txt','utf8'),read('web/aliases.txt','utf8'),
  JSON.parse(read('web/semantic.json','utf8')));
const {analyze,extract}=engine;
const resume='I used SQL and Python for data analysis, cleaned datasets with Pandas and created dashboards in Excel.';

test('The career catalog has broad coverage',()=>{
  assert.ok(engine.stats.profiles>=50);
  assert.ok(engine.stats.skills>=500);
  assert.ok(engine.stats.tasks>15000);
});
const cases=[
  ['Data Analytics',resume],
  ['Agriculture','Farmer trained in crop management, irrigation, soil science, farming and livestock care.'],
  ['Accounting','Accountant managing bookkeeping, reconciliation, payroll, accounting in QuickBooks and accounts payable.'],
  ['Frontend Engineering','I built interfaces with React, Tailwind CSS, Vue, Svelte and TypeScript.'],
  ['Machine Learning & AI','Trained deep learning and machine learning models using PyTorch, TensorFlow and scikit-learn.'],
  ['Education','Teacher with classroom management, curriculum development and lesson planning experience.'],
  ['Cloud Computing','I use AWS, EC2, Azure and Terraform for serverless deployments.'],
  ['Data Engineering','Built ETL data pipelines with Spark, Airflow, Kafka and Snowflake.'],
  ['Healthcare & Nursing','Registered nurse experienced in clinical care, nursing, patient care and medical records.'],
  ['Legal Services','Lawyer experienced in litigation, legal drafting and contract law as a trial attorney.'],
  ['Event Management','Led event planning, event coordination, conference planning and event outreach.'],
  ['Backend Engineering','Built REST APIs and microservices in Django, Flask and FastAPI.'],
];
for(const [name,text] of cases)test(name,()=>assert.equal(analyze(text).careers[0]?.name,name));

test('Insufficient evidence abstains rather than filling five slots',()=>{
  const result=analyze('I like working with other people.');
  assert.deepEqual(result.careers,[]);
  assert.equal(result.uncertain,true);
  assert.ok(!analyze(resume).careers.some(r=>r.name==='Agriculture'));
});
test('Aliases, word boundaries and negation',()=>{
  const names=[...extract('JavaScript C# C++ Amazon Web Services, PySpark and Google spreadsheets. No experience with Java.').keys()];
  for(const s of ['JavaScript','C#','C++','AWS','Spark','Google Sheets'])assert.ok(names.includes(s),s);
  assert.ok(!names.includes('Java'));
  assert.equal(extract('No prior experience with Excel.').size,0);
});
test('Terms, reporting lines and benefits do not change scores',()=>{
  const text='Required skills\nExcel, Python and SQL';
  const m=analyze(resume,'Reporting to: Marketing Director\n'+text+'\nBenefits\nFree training in R\nTerms & Conditions\nReporting structure and communication').match;
  assert.deepEqual(m.rows.map(x=>x.name).sort(),['Excel','Python','SQL']);
  assert.equal(m.score,100);
  assert.equal(m.score,analyze(resume,text).match.score);
});
test('Priority, duplicate skills, alternative and experience handling',()=>{
  const job='Requirements: Python or Java, Excel, Excel\nPreferred: Terraform';
  const m=analyze(resume,job,0,0).match;
  assert.equal(m.rows.length,3);
  assert.equal(m.score,83.3);
  assert.equal(m.experience,null);
  assert.equal(m.score,analyze(resume,job).match.score);
  assert.equal(analyze(resume,'SQL and Terraform',0,0).match.score,50);
  assert.throws(()=>analyze(resume,job,null,3));
  assert.throws(()=>analyze(resume,job,Infinity,2));
});
test('Related evidence, ongoing study and missing criteria are distinguishable',()=>{
  const m=analyze('I coordinated deployment with the design team.\nCurrently learning: Rust and PySpark.',
    'Communication, Rust, Spark and Accounting').match;
  const status=Object.fromEntries(m.rows.map(x=>[x.name,x.kind]));
  assert.deepEqual(status,{Communication:'Related',Rust:'Learning',Spark:'Learning',Accounting:'No evidence'});
  assert.ok(m.rows.find(r=>r.name==='Communication').evidence.includes('coordinated'));
});
test('No score when the description provides too little recognized evidence',()=>{
  for(const job of ['Excel','Preferred: Python, SQL','No industry experience'])assert.equal(analyze(resume,job).match.score,null);
  assert.equal(analyze(resume).match,undefined);
});
test('Fuzzy rules cover all input pairs and reward neither missing minimums nor zero coverage',()=>{
  for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
    const x=i/20,y=j/20;
    const {score,rules}=fuzzy(x,y);
    assert.ok(Math.abs(rules.reduce((s,r)=>s+r.weight,0)-1)<1e-8);
    assert.ok(score>=0&&score<=100);
    if(i)assert.ok(score>=fuzzy((i-1)/20,y).score);
    if(j)assert.ok(score>=fuzzy(x,(j-1)/20).score);
    if(!i)assert.equal(score,0);
    assert.equal(fuzzy(x,null).score,i*5);
  }
});
