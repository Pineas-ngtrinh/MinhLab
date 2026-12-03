const {test}=require('node:test');const assert=require('node:assert/strict');
require('../lib/register-typescript.cjs');
const {CONFIG,componentsFor,batchInput}=require('../lib/initial-production-config.cjs');
const {revisionProblems,checkProblems,buildPlan,materialStockKey,unmet}=require('../../src/domain/production/planning.ts');
const {planningCandidates}=require('../../src/domain/production/order-scope.ts');
function configured(){
 let seq=0;const id=()=>`id-${++seq}`;
 const s={revisions:[],items:[],inventory:[],checks:[],printers:CONFIG.printers.map(p=>({...p,id:p.code})),supplies:[],holds:[],jobs:[]};
 const add=input=>{assert.deepEqual(revisionProblems(input,s),[]);const r={...input,id:id(),revision:1,status:'PUBLISHED',verifiedBy:'owner',verifiedAt:'2026-11-22T00:00:00Z',variantId:input.variantId||null,printerId:input.printerId||null};s.revisions.push(r);return r;};
 const profiles=CONFIG.profiles.map(p=>{const printer=CONFIG.printers.find(x=>x.code===p.printerCode);const r=add({kind:'PROFILE',code:p.key,printerId:printer.code,body:{...p,name:p.key,technology:printer.technology,processCode:p.key,plate:printer.plate}});s.inventory.push({key:materialStockKey(r.body),available:5000,revision:1});return r;});
 const specs=[['prod-bdaman-white',4,[50,40,60]],['prod-bdaman-takeshi-robot',1,[50,40,60]],['magazine-b-daman-wild-wyvern-sp-2',2,[55,20,120]],['super-b-daman-jba-original-sp-3',2,[50,40,60]],['de-chan-dong-e-unit-sp-1',2,[120,100,20]]];
 const packaging=add({kind:'COMPONENT',code:'PACK',body:{name:'pack',unit:'bộ',routing:'PURCHASED',objectsPerUnit:1,mirrorRequired:false,technology:'',material:'Giấy',color:'',appearance:''}});s.inventory.push({key:`component:${packaging.id}`,available:1000,revision:1});
 for(const [slug,quantity,dims] of specs){
  const variantId=id();const components=componentsFor({id:variantId,slug,sku:slug,product_name:slug,variant_name:'Mặc định',length_mm:dims[0],width_mm:dims[1],height_mm:dims[2]}).map(add);
  const bom=add({kind:'BOM',code:variantId,variantId,body:{lines:[...components.map(c=>({componentRevisionId:c.id,quantity:1})),{componentRevisionId:packaging.id,quantity:1}]}});
  for(const c of components)s.inventory.push({key:`component:${c.id}`,available:0,revision:1});s.inventory.push({key:`finished:${variantId}:${bom.id}`,available:0,revision:1});
  s.items.push({id:id(),orderId:slug,orderNumber:slug,variantId,sku:slug,quantity,placedAt:'2026-11-20T01:00:00Z',orderStatus:'CONFIRMED',paymentStatus:'PAID',paymentTiming:'PREPAID',bomRevisionId:bom.id,groupId:null,packedAt:null,dispatchReadyAt:null});
  for(const c of components){const profile=profiles.find(p=>p.body.technology===c.body.technology&&p.body.material===c.body.material&&p.body.color===c.body.color&&p.body.appearance===c.body.appearance);const input=batchInput(profile,[{componentRevisionId:c.id,quantity:1}],id());assert.deepEqual(checkProblems(input,s),[]);s.checks.push({...input,id:id(),verifiedBy:'owner',revoked:false});}
 }
 return s;
}
function checksFor(s,needs){const ids=[];for(const n of needs){const c=s.checks.find(c=>c.members.length===1&&c.members[0].componentRevisionId===n.componentRevisionId);for(let i=0;i<n.quantity;i++)ids.push(c.id);}return ids;}
test('uses provided printers and preserves mirrored arm groups as one BOM unit',()=>{
 assert.deepEqual(CONFIG.printers.map(p=>p.name),['Elegoo Saturn 4 Ultra 16K','Bambu Lab A1 mini']);assert.equal(CONFIG.printers[1].plate.width,180);
 const parts=componentsFor({id:'white',slug:'prod-bdaman-white',sku:'WHITE',product_name:'White',variant_name:'White'});const arms=parts.find(p=>p.body.geometryCode.endsWith('-ARMS'));assert.equal(arms.body.objectsPerUnit,2);assert.equal(arms.body.mirrorRequired,true);assert.equal(parts.length,6);assert(parts.some(p=>p.body.technology==='FDM'));
});
test('11 current units become exact component allocations, compatible jobs and nonoverlapping shared work',()=>{
 const s=configured();const needs=s.items.flatMap(i=>unmet(s,i)).filter(n=>s.revisions.find(r=>r.id===n.componentRevisionId)?.body.routing==='PRINTED');const plan=buildPlan(s,s.items.map(i=>i.id),checksFor(s,needs),'2026-11-22T00:00:00Z');
 assert.deepEqual(plan.blockers,[]);assert.equal(s.items.reduce((n,i)=>n+i.quantity,0),11);assert.equal(plan.jobs.flatMap(j=>j.allocations).reduce((n,a)=>n+a.quantity,0),46);assert.equal(plan.stocks.reduce((n,x)=>n+x.quantity,0),11);
 const intervals=plan.jobs.flatMap(j=>[j.resourceSchedule.preparation,j.resourceSchedule.unloading,j.resourceSchedule.finishing]).filter(i=>i.startAt!==i.endAt).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));
 for(let i=1;i<intervals.length;i++)assert(Date.parse(intervals[i].startAt)>=Date.parse(intervals[i-1].endAt),'operator/station overlap');
});
test('scope excludes old, unpaid and cancelled orders; one failed group creates exactly one replacement',()=>{
 const s=configured();for(const [name,patch] of [['old',{placedAt:'2026-11-19T16:59:59Z'}],['unpaid',{paymentStatus:'UNPAID'}],['cancelled',{orderStatus:'CANCELLED'}]])s.items.push({...s.items[0],id:name,...patch});
 const selected=planningCandidates(s,new Date(CONFIG.since).toISOString());assert.equal(selected.length,5);
 let failed=false;for(const item of selected){const bom=s.revisions.find(r=>r.id===item.bomRevisionId);for(const line of bom.body.lines){const qty=item.quantity*line.quantity;const bad=!failed&&line.componentRevisionId!==s.revisions.find(r=>r.code==='PACK').id?1:0;if(bad)failed=true;s.supplies.push({id:'s'+s.supplies.length,itemId:item.id,componentRevisionId:line.componentRevisionId,jobId:'finished',quantity:qty,good:qty-bad,failed:bad});}}
 const remaining=selected.flatMap(i=>unmet(s,i)).filter(n=>n.quantity>0);assert.equal(remaining.reduce((n,x)=>n+x.quantity,0),1);
 const plan=buildPlan(s,selected.map(i=>i.id),checksFor(s,remaining),'2026-11-22T00:00:00Z');assert.deepEqual(plan.blockers,[]);assert.equal(plan.jobs.flatMap(j=>j.allocations).reduce((n,a)=>n+a.quantity,0),1);
});
