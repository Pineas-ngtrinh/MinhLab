// Kiểm thử nghiệp vụ trên cơ sở dữ liệu riêng của bộ test.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
module.exports=async function({check,call, paymentReview,pool,admin,workshop,operator,reviewer,owner,other,orderInput,product}) {
 const command=(body,account=admin,key=randomUUID())=>call('production','POST',body,account.cookie,undefined,undefined,{'Idempotency-Key':key});
 const workspace=async(account=admin)=>(await call('production','GET',undefined,account.cookie)).body.data;
 const ok=async(body,account=admin,key)=>{const r=await command(body,account,key);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.data;};
 const publish=async input=>{const {id}=await ok({action:'SAVE_REVISION',input});await ok({action:'VERIFY',id});await ok({action:'PUBLISH',id});return id;};
 const inventory=async(stockKey,quantity)=>{const s=await workspace();await ok({action:'INVENTORY',stockKey,quantity,revision:s.inventory.find(i=>i.key===stockKey)?.revision??0});};
 const spec={name:'Synthetic group fixture',unit:'group',envelope:{width:10,depth:10,height:10},routing:'PRINTED',objectsPerUnit:2,mirrorRequired:true,technology:'FDM',material:'FIXTURE_PLA',color:'FIXTURE_BLACK',appearance:'OPAQUE'};
 let component,accessory,bom,profile,printer,variant,checkId,itemIds,planId,secondPlan;
 await check('production metadata APIs enforce roles and do not expose PII, prices or file paths',async()=>{
  for(const a of [owner]) assert.equal((await call('production','GET',undefined,a.cookie)).status,403);
  assert.equal((await call('production')).status,401);
  const printersBefore=Number((await pool.query('SELECT count(*) FROM printers')).rows[0].count);
  const publishedBefore=Number((await pool.query("SELECT count(*) FROM manufacturing_revisions WHERE status='PUBLISHED'")).rows[0].count);
  for(const actor of [workshop,operator,owner]) {
   assert.equal((await command({action:'AUTO_CONFIGURE'},actor)).status,403);
  }
  assert.equal(Number((await pool.query('SELECT count(*) FROM printers')).rows[0].count),printersBefore);
  assert.equal(Number((await pool.query("SELECT count(*) FROM manufacturing_revisions WHERE status='PUBLISHED'")).rows[0].count),publishedBefore);
  const s=await workspace();assert.equal(s.agent.status,'WAITING_CONFIGURATION');
  assert(!JSON.stringify(s).includes('customerEmail'));assert(!JSON.stringify(s).includes('shippingAddress'));
  // Shop-wide setup/planning actions are ADMIN-only.
  assert.equal((await command({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'WORKSHOP_FIXTURE_DRAFT',body:spec}},workshop)).status,403);
  assert.equal((await command({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'fixture',body:spec}},owner)).status,403);
  assert.equal((await command({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'private/file.stl',body:spec}})).status,400);
 });
 await check('dynamic manufacturing drafts support admin verification and publication while blocking operators; published bodies stay immutable',async()=>{
  const adminDraft=(await ok({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'FIXTURE_ADMIN_AUTO',body:spec}})).id;
  assert.equal((await command({action:'VERIFY',id:adminDraft},operator)).status,403);
  assert.equal((await command({action:'PUBLISH',id:adminDraft},operator)).status,403);
  await ok({action:'PUBLISH',id:adminDraft},admin);
  component=(await ok({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'FIXTURE_GROUP',body:spec}})).id;
  assert.equal((await command({action:'VERIFY',id:component},owner)).status,403);
  await ok({action:'VERIFY',id:component},admin);await ok({action:'PUBLISH',id:component});
  await assert.rejects(pool.query("UPDATE manufacturing_revisions SET body='{}' WHERE id=$1",[component]),/new manufacturing revision/i);
  accessory=await publish({kind:'COMPONENT',code:'FIXTURE_DECAL',body:{...spec,name:'Synthetic finishing',routing:'FINISHING',technology:'',material:'',color:'',appearance:'',objectsPerUnit:1,mirrorRequired:false}});
  printer=(await ok({action:'SAVE_PRINTER',input:{code:'FIXTURE_MACHINE',name:'Isolated synthetic machine',technology:'FDM',status:'AVAILABLE'}})).id;
  profile=await publish({kind:'PROFILE',code:'FIXTURE_PROFILE',printerId:printer,body:{name:'Synthetic verified process',technology:'FDM',material:spec.material,color:spec.color,appearance:spec.appearance,processCode:'FIXTURE_PROCESS',plate:{width:100,depth:100,height:50,margin:2,spacing:2}}});
  variant=(await pool.query(`INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status)
   SELECT id,'WORKFLOW-FIXTURE','Fixture','Fixture',9000,'ACTIVE' FROM products WHERE slug=$1 RETURNING id`,[product.slug])).rows[0].id;
  bom=await publish({kind:'BOM',code:'FIXTURE_BOM',variantId:variant,body:{lines:[{componentRevisionId:component,quantity:1},{componentRevisionId:accessory,quantity:1}]}});
  assert((await pool.query("SELECT 1 FROM production_events WHERE event_type='ManufacturingRevisionPublished' AND entity_id=$1",[bom])).rowCount);
 });
 const newOrder=async(quantity,variantId=variant,expectedBom=bom)=>{
  const order=await call('orders','POST',{...orderInput,items:[{...orderInput.items[0],productVariantId:variantId,quantity}]},owner.cookie);
  assert.equal(order.status,201,JSON.stringify(order.body));
  const number=order.body.data.orderNumber;
  assert.equal((await call('verify','POST',{orderNumber:number, review: await paymentReview(number, admin.cookie)},admin.cookie)).status,200);
  const row=(await pool.query('SELECT i.id,i.manufacturing_revision_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_number=$1',[number])).rows[0];
  assert.equal(row.manufacturing_revision_id,expectedBom);return row.id;
 };
 const propose=async(ids,checks)=>ok({action:'PROPOSE',itemIds:ids,checkIds:checks,startAt:new Date(Date.now()+3000).toISOString()});
 const checkInput=(quantity)=>({code:`FIXTURE_BATCH_${quantity}`,profileRevisionId:profile,members:[{componentRevisionId:component,quantity}],durationMinutes:1,preparationMinutes:0,finishingMinutes:1,materialQuantity:1,evidenceCode:'FIXTURE_METADATA_ONLY',resourcesConfirmed:true});
 await check('new paid checkout emits production demand and the worker proposes a reviewable plan without a fixed order list',async()=>{
  const id=await newOrder(1);const orderId=(await pool.query('SELECT order_id FROM order_items WHERE id=$1',[id])).rows[0].order_id;
  assert((await pool.query("SELECT 1 FROM production_events WHERE event_type='OrderEligible' AND entity_id=$1",[orderId])).rowCount);
  const keys=[`finished:${variant}:${bom}`,`component:${component}`,`component:${accessory}`,`material:${spec.material}:${spec.color}:${spec.appearance}`];
  const prior=new Map(['MINHLAB_PRODUCTION_WORKER_ENABLED','MINHLAB_BATCH_MIN_ORDERS'].map(k=>[k,process.env[k]]));
  try{
   await inventory(keys[0],0);await inventory(keys[1],0);await inventory(keys[2],1);await inventory(keys[3],10);
   await ok({action:'SAVE_CHECK',input:checkInput(1)},admin);
   process.env.MINHLAB_PRODUCTION_WORKER_ENABLED='true';process.env.MINHLAB_BATCH_MIN_ORDERS='1';
   const {deliver}=require('../workers/production-agent.cjs');const {ProductionService}=require('../../src/server/production.ts');
   const requests=[];const startAt=new Date(Date.now()+60_000).toISOString();
   const dependencies={workspace:async()=>{const state=await ProductionService.workspace();return {...state,items:state.items.filter(i=>i.id===id)};},runAgent:async input=>{assert.deepEqual(input.itemIds,[id]);const value=await ok({action:'RUN_AGENT',itemIds:input.itemIds,startAt},admin,input.key);requests.push(value);}};
   await deliver(pool,1,dependencies);await deliver(pool,1,dependencies);
   assert.equal(requests.length,2);assert.equal(requests[0].id,requests[1].id);
   const plan=(await workspace()).plans.find(p=>p.id===requests[0].id);assert.equal(plan.status,'PENDING_APPROVAL');assert.deepEqual(plan.body.blockers,[]);assert.deepEqual(plan.body.itemIds,[id]);assert.equal(plan.body.jobs.length,1);assert(plan.body.jobs[0].resourceSchedule);
   assert.equal(Number((await pool.query('SELECT count(*) FROM production_jobs WHERE plan_id=$1',[plan.id])).rows[0].count),0,'Worker must not approve or start jobs.');
  }finally{
   for(const [key,value] of prior){if(value===undefined)delete process.env[key];else process.env[key]=value;}
   await pool.query('DELETE FROM production_inventory WHERE stock_key=ANY($1::varchar[])',[keys]);
  }
 });
 await check('unconfirmed inventory and required accessories are explicit waiting states, never implicit zero',async()=>{
  itemIds=[await newOrder(2),await newOrder(1)];
  // Keep FIFO fixtures before earlier checkout scenarios while respecting the configured planning cutoff.
  const fixtureSince=require('../../src/server/production-scope.ts').productionPlanningSince();
  for (const [index,id] of itemIds.entries()) await pool.query("UPDATE orders SET placed_at=$2::timestamptz + $3::int * interval '1 second' WHERE id=(SELECT order_id FROM order_items WHERE id=$1)",[id,fixtureSince,index]);
  let id=(await propose(itemIds,[])).id;
  assert.equal(Number((await pool.query("SELECT count(*) FROM telegram_outbox WHERE production_plan_id=$1 AND notification_type='PRODUCTION_PLAN_DRAFTED'",[id])).rows[0].count),1);
  let p=(await workspace()).plans.find(p=>p.id===id);assert.equal(p.status,'WAITING_DATA');assert(p.body.blockers.some(x=>x.startsWith('INVENTORY_UNKNOWN')));
  assert.equal((await command({action:'APPROVE',id,revision:1,note:'Fixture'})).status,409);
  await inventory(`finished:${variant}:${bom}`,0);await inventory(`component:${component}`,0);await inventory(`component:${accessory}`,0);await inventory(`material:${spec.material}:${spec.color}:${spec.appearance}`,10);
  id=(await propose(itemIds,[])).id;p=(await workspace()).plans.find(p=>p.id===id);assert(p.body.blockers.some(x=>x.startsWith('ACCESSORY_WAITING')));
  await inventory(`component:${accessory}`,3);
  assert.equal((await command({action:'SAVE_CHECK',input:{...checkInput(3),resourcesConfirmed:false}},admin)).status,400);
  assert.equal((await command({action:'SAVE_CHECK',input:checkInput(3)},operator)).status,403);
  checkId=(await ok({action:'SAVE_CHECK',input:checkInput(3)},admin)).id;
  planId=(await propose(itemIds,[checkId])).id;
  assert.equal((await workspace()).plans.find(p=>p.id===planId).status,'PENDING_APPROVAL');
  const decision={action:'REJECT',id:planId,revision:1,note:'Admin requests a safer batch.'};
  assert.equal((await command(decision,owner)).status,403);
  assert.equal((await command(decision,workshop)).status,403);
  const rejected=await command(decision,admin);
  assert.equal(rejected.status,200,JSON.stringify(rejected.body));
  assert.equal(rejected.body.data.status,'REJECTED');
  assert.equal(Number((await pool.query('SELECT count(*) FROM production_holds')).rows[0].count),0);
  planId=(await propose(itemIds,[checkId])).id;
  secondPlan=(await propose(itemIds,[checkId])).id;
 });
 await check('admin deletes only unapproved plans, preserves rows and rejects stale/replayed misuse',async()=>{
  const id=(await propose(itemIds,[checkId])).id;
  const remove={action:'DELETE_PLAN',id,revision:1};
  assert.equal((await command(remove,workshop)).status,403);
  assert.equal((await command(remove,operator)).status,403);
  assert.equal((await command({...remove,revision:2})).status,409);
  await pool.query(`CREATE FUNCTION reject_delete_plan_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='PLAN_DELETED' THEN RAISE EXCEPTION 'fixture rollback'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER reject_delete_plan_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_delete_plan_audit()`);
  try {assert.equal((await command(remove)).status,500);assert.equal((await pool.query('SELECT deleted_at FROM production_plans WHERE id=$1',[id])).rows[0].deleted_at,null);}
  finally {await pool.query('DROP TRIGGER reject_delete_plan_audit ON audit_logs; DROP FUNCTION reject_delete_plan_audit()');}
  const key=randomUUID();await ok(remove,admin,key);await ok(remove,admin,key);
  assert((await pool.query('SELECT deleted_at,deleted_by FROM production_plans WHERE id=$1',[id])).rows[0].deleted_at);
  assert(!(await workspace()).plans.some(p=>p.id===id));
  assert.equal((await command({...remove,action:'APPROVE',note:'Fixture'})).status,404);
  assert.equal((await command(remove)).status,404);
  assert.equal(Number((await pool.query("SELECT count(*) FROM audit_logs WHERE action='PLAN_DELETED' AND entity_id=$1",[id])).rows[0].count),1);
 });
 await check('approval rolls back jobs, holds, stock and decision when audit persistence fails',async()=>{
  await pool.query(`CREATE FUNCTION reject_plan_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='PLAN_APPROVED' THEN RAISE EXCEPTION 'fixture rollback'; END IF; RETURN NEW; END $$;
   CREATE TRIGGER reject_plan_audit BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION reject_plan_audit()`);
  try {
   const r=await command({action:'APPROVE',id:planId,revision:1,note:'Fixture'});assert.equal(r.status,500);
   assert.equal(Number((await pool.query('SELECT count(*) FROM production_jobs WHERE plan_id IS NOT NULL')).rows[0].count),0);
   assert.equal(Number((await pool.query('SELECT count(*) FROM production_holds')).rows[0].count),0);
   assert.equal((await workspace()).inventory.find(i=>i.key===`component:${accessory}`).available,3);
  } finally {await pool.query('DROP TRIGGER reject_plan_audit ON audit_logs; DROP FUNCTION reject_plan_audit()');}
 });
 let approvedKey,job;
 await check('concurrent approvals commit one shared batch, and replay cannot duplicate resources or start commerce early',async()=>{
  // Refresh the timestamps after slow assertion/DB environments; both use the same committed input snapshot.
  planId=(await propose(itemIds,[checkId])).id;secondPlan=(await propose(itemIds,[checkId])).id;
  approvedKey=randomUUID();
  const body={action:'APPROVE',id:planId,revision:1,note:'Synthetic approval'};
  assert.equal((await command(body,owner)).status,403);
  assert.equal((await command(body,workshop)).status,403);
  const responses=await Promise.all([command(body,admin,approvedKey),command({action:'APPROVE',id:secondPlan,revision:1,note:'Competing fixture'})]);
  assert.equal(responses[0].status,200,JSON.stringify(responses));assert.deepEqual(responses.map(r=>r.body.data.status).sort(),['APPROVED','STALE']);
  assert.equal((await command(body,admin,approvedKey)).status,200);
  const frozenJob=(await workspace()).jobs[0];await assert.rejects(pool.query("UPDATE production_jobs SET metadata_snapshot='{}'::jsonb WHERE id=$1",[frozenJob.id]),/immutable/i);await assert.rejects(pool.query('UPDATE production_supplies SET quantity=quantity+1 WHERE job_id=$1',[frozenJob.id]),/immutable/i);
  assert.equal((await command({...body,note:'Changed payload'},admin,approvedKey)).status,409);
  const s=await workspace();assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].supplies.length,2);assert.equal(s.holds.length,1);job=s.jobs[0];
  assert(s.items.filter(i=>itemIds.includes(i.id)).every(i=>i.orderStatus==='CONFIRMED'));
  const publicOrder=s.items.find(i=>i.id===itemIds[0]);const tracked=await call('detail','GET',undefined,owner.cookie,undefined,Promise.resolve({orderNumber:publicOrder.orderNumber}));assert.equal(tracked.status,200,JSON.stringify(tracked.body));assert.equal(tracked.body.data.production[0].status,'SCHEDULED');assert(!JSON.stringify(tracked.body.data.production).includes('fileId'));assert(!JSON.stringify(tracked.body.data.production).includes('componentRevisionId'));
  const item=s.items.find(i=>i.id===itemIds[0]);
  assert.equal((await call('admin','PATCH',{orderNumber:item.orderNumber,newStatus:'IN_PRODUCTION'},admin.cookie)).status,409);
  // Early start by solo ADMIN with zero assignments; unassigned operator is denied 403.
  assert.equal((await command({action:'START',id:job.id},operator)).status,403);
  await ok({action:'START',id:job.id},admin);
  assert((await workspace()).items.filter(i=>itemIds.includes(i.id)).every(i=>i.orderStatus==='IN_PRODUCTION'));
  assert.equal((await command({action:'PACK',id:itemIds[0]},admin)).status,409);
 });
 await check('approved production plans cannot be deleted',async()=>{
  const plan=(await workspace()).plans.find(p=>p.status==='APPROVED');
  assert(plan);
  assert.equal((await command({action:'DELETE_PLAN',id:plan.id,revision:plan.revision})).status,409);
  assert.equal((await pool.query('SELECT deleted_at FROM production_plans WHERE id=$1',[plan.id])).rows[0].deleted_at,null);
 });
 await check('partial QC failures generate only the missing quantity; shared machine holds survive the first order packing',async()=>{
  await ok({action:'FINISH',id:job.id},admin);assert.equal((await workspace()).holds.length,1);
  await ok({action:'QC_READY',id:job.id},admin);
  const results=job.supplies.map(a=>({supplyId:a.id,good:a.itemId===itemIds[0]?a.quantity:0,failed:a.itemId===itemIds[0]?0:a.quantity}));
  assert.equal((await command({action:'QC',id:job.id,results:results.map(r=>({...r,good:r.good+1}))},admin)).status,409);
  await ok({action:'QC',id:job.id,results},admin);
  await ok({action:'PACK',id:itemIds[0]},admin);await ok({action:'READY',id:itemIds[0]},admin);
  let s=await workspace();assert.equal(s.holds.length,1);
  assert.equal(s.items.find(i=>i.id===itemIds[0]).orderStatus,'READY_TO_SHIP');assert.equal(s.items.find(i=>i.id===itemIds[1]).orderStatus,'IN_PRODUCTION');
  assert.equal((await command({action:'PACK',id:itemIds[1]},admin)).status,409);
  const one=(await ok({action:'SAVE_CHECK',input:checkInput(1)},admin)).id;
  const replan=(await propose([itemIds[1]],[one])).id;
  s=await workspace();const p=s.plans.find(p=>p.id===replan);assert.equal(p.status,'PENDING_APPROVAL');assert.equal(p.body.jobs[0].allocations.reduce((n,a)=>n+a.quantity,0),1);
  assert.equal(p.body.stocks.length,0);
  await ok({action:'APPROVE',id:replan,revision:1,note:'Reprint only failed group'});
  s=await workspace();const next=s.jobs.find(j=>j.id!==job.id);
  await new Promise(r=>setTimeout(r,Math.max(0,Date.parse(next.startAt)-Date.now()+30)));
  await ok({action:'START',id:next.id},admin);await ok({action:'FINISH',id:next.id},admin);await ok({action:'QC_READY',id:next.id},admin);
  await ok({action:'QC',id:next.id,results:next.supplies.map(a=>({supplyId:a.id,good:a.quantity,failed:0}))},admin);
  await ok({action:'SAVE_PRINTER',id:printer,input:{code:'FIXTURE_MACHINE',name:'Isolated synthetic machine',technology:'FDM',status:'MAINTENANCE'}});
  const packKey=randomUUID();await ok({action:'PACK',id:itemIds[1]},admin,packKey);
  s=await workspace();assert.equal(s.holds.length,0);assert.equal(s.printers.find(p=>p.id===printer).status,'MAINTENANCE');
  await ok({action:'PACK',id:itemIds[1]},admin,packKey);assert.equal((await workspace()).holds.length,0);
 });
 await check('missing manufacturing attributes persist as drafts and cannot be technically verified or published',async()=>{
  const id=(await ok({action:'SAVE_REVISION',input:{kind:'COMPONENT',code:'WAITING_COMPONENT',body:{name:'Unconfirmed synthetic component',unit:'',routing:'PRINTED',objectsPerUnit:null,mirrorRequired:false,technology:'',material:'',color:'',appearance:''}}})).id;
  assert.equal((await command({action:'VERIFY',id},admin)).status,409);
  assert.equal((await command({action:'PUBLISH',id})).status,409);
  const draft=(await workspace()).revisions.find(r=>r.id===id);assert.equal(draft.status,'DRAFT');assert.equal(draft.body.objectsPerUnit,null);
 });

 await check('cancelling an unstarted batch restores material once and preserves paid orders for replanning',async()=>{
  await ok({action:'SAVE_PRINTER',id:printer,input:{code:'FIXTURE_MACHINE',name:'Isolated synthetic machine',technology:'FDM',status:'AVAILABLE'}});
  const materialKey=`material:${spec.material}:${spec.color}:${spec.appearance}`;
  await inventory(materialKey,10);
  await inventory(`component:${accessory}`,1);
  const itemId=await newOrder(1);
  const check=(await workspace()).checks.find(c=>c.members.length===1&&c.members[0].quantity===1);
  assert(check);
  const {id}=await propose([itemId],[check.id]);
  await ok({action:'APPROVE',id,revision:1,note:'Isolated queued cancellation'});
  const queued=(await workspace()).jobs.find(j=>j.supplies.some(a=>a.itemId===itemId));
  assert.equal(queued.status,'QUEUED');
  const decision={action:'CANCEL_QUEUED',id:queued.id,reason:'Lịch thử bị đổi'};
  assert.equal((await command(decision,owner)).status,403);
  assert.equal((await command(decision,operator)).status,403);
  const item=(await workspace()).items.find(i=>i.id===itemId);
  const total=Number((await pool.query('SELECT grand_total FROM orders WHERE id=$1',[item.orderId])).rows[0].grand_total);
  const cancelOrder=(cookie=admin.cookie)=>call('returnAction','PATCH',
   {action:'CANCEL_AND_REFUND',amount:total,transactionReference:'FIXTURE-REFUND-ACTIVE',reason:'Fixture'},
   cookie,undefined,{orderNumber:item.orderNumber});
  assert.equal((await cancelOrder()).status,409);
  const opKey=randomUUID();
  await ok(decision,admin,opKey);
  await ok(decision,admin,opKey);
  assert.equal((await command(decision,admin)).status,409);
  const state=await workspace();
  assert.equal(state.jobs.find(j=>j.id===queued.id).status,'CANCELLED');
  assert.equal(state.inventory.find(i=>i.key===materialKey).available,10);
  assert.equal(state.inventory.find(i=>i.key===`component:${accessory}`).available,0);
  assert.equal(state.items.find(i=>i.id===itemId).orderStatus,'CONFIRMED');
  assert(!state.holds.some(h=>h.id===queued.holdId));
  // Now cancelling+refunding a second unstarted paid order restores allocated component/accessory stock too.
  await inventory(`component:${accessory}`,1);
  const cancelItem=await newOrder(1);
  const cancelPlan=(await propose([cancelItem],[check.id])).id;
  await ok({action:'APPROVE',id:cancelPlan,revision:1,note:'Approve before cancel-and-refund'});
  const cancelJob=(await workspace()).jobs.find(j=>j.supplies.some(a=>a.itemId===cancelItem));
  await ok({action:'CANCEL_QUEUED',id:cancelJob.id,reason:'Khách yêu cầu hủy trước khi in'},admin);
  const cancelTarget=(await workspace()).items.find(i=>i.id===cancelItem);
  const cancelTotal=Number((await pool.query('SELECT grand_total FROM orders WHERE id=$1',[cancelTarget.orderId])).rows[0].grand_total);
  assert.equal((await call('returnAction','PATCH',{action:'CANCEL_AND_REFUND',amount:cancelTotal,transactionReference:'FIXTURE-REFUND-COMP-STOCK',reason:'Hủy hoàn kho linh kiện'},admin.cookie,undefined,{orderNumber:cancelTarget.orderNumber})).status,200);
  assert.equal((await workspace()).inventory.find(i=>i.key===`component:${accessory}`).available,1);
 });
 await check('AI runtime fixture bounds metadata/tools and concurrent retries reuse one committed draft',async()=>{
  const envKeys=['MINHLAB_PRODUCTION_AGENT_ENABLED','MINHLAB_PRODUCTION_AGENT_METADATA_AUTHORIZED','MINHLAB_PRODUCTION_AGENT_PROVIDER','MINHLAB_PRODUCTION_AGENT_MODEL','MINHLAB_PRODUCTION_AGENT_API_KEY'];
  const before=Object.fromEntries(envKeys.map(k=>[k,process.env[k]]));const originalFetch=global.fetch;let fetchCalls=0;
  try {
   Object.assign(process.env,{MINHLAB_PRODUCTION_AGENT_ENABLED:'true',MINHLAB_PRODUCTION_AGENT_METADATA_AUTHORIZED:'true',MINHLAB_PRODUCTION_AGENT_PROVIDER:'openai',MINHLAB_PRODUCTION_AGENT_MODEL:'synthetic-fixture-model',MINHLAB_PRODUCTION_AGENT_API_KEY:'synthetic-key-never-sent'});
   const chosen=(await workspace()).items.find(i=>i.orderStatus==='CONFIRMED');assert(chosen);
   global.fetch=async(_url,options)=>{
    fetchCalls++;const b=JSON.parse(options.body);assert.equal(b.tools,undefined);assert.equal(b.messages.length,2);
    assert(!JSON.stringify(b).includes(chosen.id));throw new Error('fixture timeout');
   };
   const body={action:'RUN_AGENT',itemIds:[chosen.id],startAt:new Date(Date.now()+3600000).toISOString()};const key=randomUUID();
   const concurrent=await Promise.all([command(body,admin,key),command(body,admin,key)]);
   assert(concurrent.some(r=>r.status===200),JSON.stringify(concurrent));assert(concurrent.every(r=>[200,409].includes(r.status)),JSON.stringify(concurrent));
   const success=concurrent.find(r=>r.status===200);assert(concurrent.some(r=>typeof r.body?.data?.explanation==='string'));const replay=await command(body,admin,key);assert.equal(replay.status,200,JSON.stringify(replay.body));assert.equal(replay.body.data.id,success.body.data.id);assert.equal(fetchCalls,1);
   const changed=await command({...body,startAt:new Date(Date.now()+7200000).toISOString()},admin,key);assert.equal(changed.status,409);assert.equal(fetchCalls,1);
   const rows=(await pool.query('SELECT status,plan_id FROM production_agent_runs WHERE plan_id=$1',[success.body.data.id])).rows;assert.equal(rows.length,1);assert.equal(rows[0].status,'SUCCEEDED');
   const plan=(await workspace()).plans.find(p=>p.id===success.body.data.id);assert.notEqual(plan.status,'APPROVED');
  } finally {global.fetch=originalFetch;for(const [k,v]of Object.entries(before)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
 });
 await check('new manufacturing publication is data driven and does not rewrite old order or job revisions',async()=>{
  const old=(await workspace()).items.find(i=>i.id===itemIds[1]).bomRevisionId;
  const newBom=await publish({kind:'BOM',code:'FIXTURE_BOM',variantId:variant,body:{lines:[{componentRevisionId:component,quantity:2},{componentRevisionId:accessory,quantity:1}]}});
  assert.notEqual(newBom,old);assert.equal((await workspace()).items.find(i=>i.id===itemIds[1]).bomRevisionId,old);
  const newInput={...orderInput,items:[{...orderInput.items[0],productVariantId:variant,quantity:1}]};
  const r=await call('orders','POST',newInput,owner.cookie);assert.equal(r.status,201);
  const pinned=(await pool.query('SELECT i.manufacturing_revision_id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.order_number=$1',[r.body.data.orderNumber])).rows[0];assert.equal(pinned.manufacturing_revision_id,newBom);
 });

 await check('two customers compete for one stocked unit; cancellation, refund and shipping respect its reservation',async()=>{
  const s=await workspace();
  assert(s.revisions.some(r=>r.kind==='BOM'&&r.variantId===variant&&r.status==='PUBLISHED'));
  const latest=(await pool.query(`SELECT id FROM manufacturing_revisions WHERE variant_id=$1 AND kind='BOM' AND status='PUBLISHED'
    ORDER BY published_at DESC,revision DESC,id DESC LIMIT 1`,[variant])).rows[0].id;
  const stockKey=`finished:${variant}:${latest}`;
  const input={...orderInput,items:[{...orderInput.items[0],productVariantId:variant,quantity:1}]};
  const buy=(cookie=owner.cookie)=>call('orders','POST',input,cookie,undefined,undefined,{'Idempotency-Key':randomUUID()});
  const qty=async()=>Number((await pool.query('SELECT available FROM production_inventory WHERE stock_key=$1',[stockKey])).rows[0].available);
  await inventory(stockKey,1);
  await pool.query("UPDATE products SET production_mode='IN_STOCK' WHERE slug=$1",[product.slug]);
  try {
   const both=await Promise.all([buy(owner.cookie),buy(other.cookie)]);
   assert.deepEqual(both.map(x=>x.status).sort(),[201,409],JSON.stringify(both));
   const won=both.find(x=>x.status===201).body.data;
   assert.equal(await qty(),0);
   const listed=(await call('catalog')).body.data.products.find(p=>p.id===product.slug);
   assert.equal(listed.variants.find(v=>v.id===variant).available,false);
   const cancel=(token)=>call('detail','PATCH',{action:'CANCEL_UNPAID',notTransferred:true},'',undefined,
    {orderNumber:won.orderNumber},token?{'X-Order-Tracking-Token':token}:{});
   assert.equal((await cancel()).status,404);
   assert.equal((await cancel(won.trackingToken)).status,200);
   assert.equal((await cancel(won.trackingToken)).status,200);
   assert.equal(await qty(),1);
   const next=await buy(owner.cookie);
   assert.equal(next.status,201,JSON.stringify(next.body));
   const {orderNumber,trackingToken}=next.body.data;
   const transition=(newStatus,cookie=admin.cookie,handoff)=>call('admin','PATCH',{orderNumber,newStatus,handoff},cookie);
   assert.equal((await call('declare','POST',{orderNumber,trackingToken,transactionReference:'FIXTURE-BANK-STOCK'})).status,200);
   assert.equal((await call('detail','PATCH',{action:'CANCEL_UNPAID',notTransferred:true},owner.cookie,undefined,{orderNumber})).status,409);
   assert.equal((await transition('CANCELLED')).status,409);
   assert.equal((await call('verify','POST',{orderNumber, review: await paymentReview(orderNumber, admin.cookie)},admin.cookie)).status,200);
   assert.equal((await transition('IN_PRODUCTION')).status,409);
   const total=Number((await pool.query('SELECT grand_total FROM orders WHERE order_number=$1',[orderNumber])).rows[0].grand_total);
   const refund={action:'CANCEL_AND_REFUND',amount:total,transactionReference:'FIXTURE-STOCK-RETURN',reason:'Bản kiểm thử hoàn trước giao'};
   const record=(body=refund,cookie=admin.cookie)=>call('returnAction','PATCH',body,cookie,undefined,{orderNumber});
   assert.equal((await record(refund,operator.cookie)).status,403);
   assert.equal((await record({...refund,amount:total-1})).status,409);
   const recorded=await Promise.all([record(),record()]);
   assert(recorded.every(r=>r.status===200),JSON.stringify(recorded));
   assert.equal(recorded.filter(r=>r.body.data.alreadyRecorded===true).length,1);
   assert.equal(await qty(),1);
   const refundCount=(await pool.query(`SELECT count(*)::int AS total FROM refunds
    WHERE cancellation_order_id=(SELECT id FROM orders WHERE order_number=$1)`,[orderNumber])).rows[0].total;
   assert.equal(refundCount,1);
   const shippingOrder=await buy(owner.cookie);
   assert.equal(shippingOrder.status,201,JSON.stringify(shippingOrder.body));
   const shippedNumber=shippingOrder.body.data.orderNumber;
   assert.equal((await call('verify','POST',{orderNumber:shippedNumber, review: await paymentReview(shippedNumber, admin.cookie)},admin.cookie)).status,200);
   const ready=(await workspace()).items.find(i=>i.orderNumber===shippedNumber);
   assert.equal(ready.stockReserved,true);
   assert.equal((await command({action:'PACK',id:ready.id},operator)).status,403);
   await ok({action:'PACK',id:ready.id},admin);
   await ok({action:'READY',id:ready.id},admin);
   const ship=await call('admin','PATCH',{orderNumber:shippedNumber,newStatus:'SHIPPED',
    handoff:{carrierName:'Fixture carrier',trackingNumber:'FIXTURE-SHIP-1'}},admin.cookie);
   assert.equal(ship.status,200,JSON.stringify(ship.body));
   assert.equal((await call('admin','PATCH',{orderNumber:shippedNumber,newStatus:'COMPLETED'},admin.cookie)).status,200);
   assert.equal((await call('detail','GET',undefined,'',undefined,{orderNumber:shippedNumber})).status,404);
   const customerView=await call('detail','GET',undefined,owner.cookie,undefined,{orderNumber:shippedNumber});
   assert.equal(customerView.body.data.shipment.trackingNumber,'FIXTURE-SHIP-1');
   assert(customerView.body.data.shipment.deliveredAt);
   assert.equal(await qty(),0);
  } finally {
   await pool.query("UPDATE products SET production_mode='MADE_TO_ORDER' WHERE slug=$1",[product.slug]);
  }
 });
 await check('orders for a new variant pick up its first published BOM, then retain the pinned version',async()=>{
  const {rows:[newVariant]}=await pool.query(`INSERT INTO product_variants(product_id,sku,variant_name,color_name,sale_price,status)
   SELECT id,'FIXTURE-LATE-BOM','Late BOM','Fixture',9000,'ACTIVE' FROM products WHERE slug=$1 RETURNING id`,[product.slug]);
  const olderItem=await newOrder(1,newVariant.id,null);
  const currentBom=async id=>(await workspace()).items.find(item=>item.id===id).bomRevisionId;
  const requirement=async id=>(await pool.query('SELECT bom_revision_id FROM production_requirements WHERE order_item_id=$1',[id])).rows[0]?.bom_revision_id;
  assert.equal(await currentBom(olderItem),null);
  const input={kind:'BOM',code:'FIXTURE_LATE_BOM',variantId:newVariant.id,body:{lines:[{componentRevisionId:component,quantity:1}]}};
  const first=await publish(input);
  assert.equal(await currentBom(olderItem),first);
  assert.equal(await requirement(olderItem),undefined);
  await ok({action:'PREPARE',itemIds:[olderItem]});
  assert.equal(await requirement(olderItem),first);
  const second=await publish({...input,body:{lines:[{componentRevisionId:component,quantity:2}]}});
  const newerItem=await newOrder(1,newVariant.id,second);
  assert.equal(await currentBom(olderItem),first);
  assert.equal(await currentBom(newerItem),second);
 });
 await check('505 completed historical production rows cannot exhaust snapshot cap, while genuine active work is retained and invalid cutoff fails loudly',async()=>{
  const prevSince=process.env.MINHLAB_PRODUCTION_ORDERS_SINCE;
  const cutoff=new Date(Date.now()-60_000).toISOString();
  const {rows:[histPlan]}=await pool.query(`INSERT INTO production_plans(revision,status,snapshot_hash,body,proposed_by)
   VALUES(1,'APPROVED',repeat('a',64),'{"itemIds":[],"stocks":[],"jobs":[],"blockers":[],"warnings":[],"groupId":null}'::jsonb,'fixture') RETURNING id`);
  const histGroup=randomUUID();
  const activeGroup=randomUUID();
  const {rows:[releasedHold]}=await pool.query(`INSERT INTO production_holds(printer_id,group_id,plan_id,released_at)
   VALUES($1,$2,$3,now()-interval '2 days') RETURNING id`,[printer,histGroup,histPlan.id]);
  const {rows:[activeHold]}=await pool.query(`INSERT INTO production_holds(printer_id,group_id,plan_id,released_at)
   VALUES($1,$2,$3,NULL) RETURNING id`,[printer,activeGroup,histPlan.id]);
  const {rows:[doneJob]}=await pool.query(`INSERT INTO production_jobs(job_number,assigned_printer_id,plan_id,hold_id,check_id,status,planned_start_at,planned_finish_at,metadata_snapshot)
   VALUES('JOB-HD-'||left(gen_random_uuid()::text,20),$1,$2,$3,$4,'COMPLETED',now()-interval '3 days',now()-interval '2 days','{}'::jsonb) RETURNING id`,[printer,histPlan.id,releasedHold.id,checkId]);
  const {rows:[openJob]}=await pool.query(`INSERT INTO production_jobs(job_number,assigned_printer_id,plan_id,hold_id,check_id,status,planned_start_at,planned_finish_at,metadata_snapshot)
   VALUES('JOB-HO-'||left(gen_random_uuid()::text,20),$1,$2,$3,$4,'QUEUED',now()+interval '1 hour',now()+interval '2 hours','{}'::jsonb) RETURNING id`,[printer,histPlan.id,activeHold.id,checkId]);
  // 505 đơn lịch sử trước ngày chốt đã hoàn tất in, đã nhả giữ máy, đã đóng gói nhưng order_status vẫn READY_TO_SHIP (chờ giao).
  const inserted=await pool.query(`
   WITH nums AS (SELECT generate_series(1, 505) AS n),
   ins_orders AS (
    INSERT INTO orders(order_number,customer_id,customer_name_snapshot,customer_email_snapshot,customer_phone_snapshot,
      shipping_recipient_name,shipping_recipient_phone,shipping_address_line,shipping_province_name,
      payment_timing,payment_status,order_status,subtotal,shipping_fee,grand_total,placed_at)
    SELECT 'FIXTURE-HIST-'||n, $1::uuid, 'Fixture', 'hist@example.test', '0900000000',
      'Fixture', '0900000000', '1 Fixture', 'HCM',
      'PREPAID', 'PAID', 'READY_TO_SHIP', 9000, 0, 9000, TIMESTAMPTZ '2026-11-10T00:00:00Z'
    FROM nums RETURNING id
   ),
   ins_items AS (
    INSERT INTO order_items(order_id,product_variant_id,item_type,sku_snapshot,item_name_snapshot,quantity,unit_price,line_total,production_mode_snapshot)
    SELECT id, $2::uuid, 'READY_PRODUCT', 'WORKFLOW-FIXTURE', 'Fixture', 1, 9000, 9000, 'MADE_TO_ORDER'
    FROM ins_orders RETURNING id, order_id
   ),
   ins_req AS (
    INSERT INTO production_requirements(order_item_id,bom_revision_id,group_id,packed_at,dispatch_ready_at)
    SELECT id, $3::uuid, $4::uuid, now()-interval '2 days', now()-interval '2 days' FROM ins_items
   ),
   ins_hi AS (
    INSERT INTO production_hold_items(hold_id,order_item_id)
    SELECT $5::uuid, id FROM ins_items
   ),
   ins_sup AS (
    INSERT INTO production_supplies(order_item_id,component_revision_id,job_id,plan_id,quantity,good,inspected_at)
    SELECT id, $6::uuid, $7::uuid, $8::uuid, 1, 1, now()-interval '2 days' FROM ins_items
   )
   SELECT id AS item_id, order_id FROM ins_items`, [owner.id, variant, bom, histGroup, releasedHold.id, component, doneJob.id, histPlan.id]);
  // Thêm 1 đơn lịch sử trước ngày chốt nhưng vẫn có giữ máy + job QUEUED thực sự đang hoạt động.
  const {rows:[activeHist]}=await pool.query(`
   WITH o AS (
    INSERT INTO orders(order_number,customer_id,customer_name_snapshot,customer_email_snapshot,customer_phone_snapshot,
      shipping_recipient_name,shipping_recipient_phone,shipping_address_line,shipping_province_name,
      payment_timing,payment_status,order_status,subtotal,shipping_fee,grand_total,placed_at)
    VALUES('FIXTURE-HIST-ACTIVE',$1::uuid,'Fixture','hist@example.test','0900000000','Fixture','0900000000','1 Fixture','HCM','PREPAID','PAID','IN_PRODUCTION',9000,0,9000,TIMESTAMPTZ '2026-11-10T00:00:00Z')
    RETURNING id
   ),
   i AS (
    INSERT INTO order_items(order_id,product_variant_id,item_type,sku_snapshot,item_name_snapshot,quantity,unit_price,line_total,production_mode_snapshot)
    SELECT id,$2::uuid,'READY_PRODUCT','WORKFLOW-FIXTURE','Fixture',1,9000,9000,'MADE_TO_ORDER' FROM o RETURNING id,order_id
   ),
   req AS (INSERT INTO production_requirements(order_item_id,bom_revision_id,group_id) SELECT id,$3::uuid,$4::uuid FROM i),
   hi AS (INSERT INTO production_hold_items(hold_id,order_item_id) SELECT $5::uuid,id FROM i),
   sup AS (INSERT INTO production_supplies(order_item_id,component_revision_id,job_id,plan_id,quantity) SELECT id,$6::uuid,$7::uuid,$8::uuid,1 FROM i)
   SELECT id AS item_id, order_id FROM i`, [owner.id, variant, bom, activeGroup, activeHold.id, component, openJob.id, histPlan.id]);
  try {
   process.env.MINHLAB_PRODUCTION_ORDERS_SINCE='invalid-cutoff-value';
   assert.equal((await call('production','GET',undefined,operator.cookie)).status,503,'invalid cutoff must fail with 503 instead of widening scope');
   process.env.MINHLAB_PRODUCTION_ORDERS_SINCE=cutoff;
   const latestBom=(await pool.query("SELECT id FROM manufacturing_revisions WHERE kind='BOM' AND variant_id=$1 AND status='PUBLISHED' ORDER BY published_at DESC,revision DESC,id DESC LIMIT 1",[variant])).rows[0]?.id??null;
   const recentId=await newOrder(1,variant,latestBom);
   const s=await workspace();
   assert(s.items.some(i=>i.id===recentId),'recent eligible item must appear despite 505 completed historical rows');
   assert(s.items.some(i=>i.id===activeHist.item_id),'genuine active pre-cutoff item must be retained');
   assert(!s.items.some(i=>i.orderNumber.startsWith('FIXTURE-HIST-')&&i.orderNumber!=='FIXTURE-HIST-ACTIVE'),'completed historical rows must be excluded from snapshot');
   assert(s.items.length<100,`expected compact snapshot without 505 completed historical rows, got ${s.items.length}`);
  } finally {
   if(prevSince===undefined) delete process.env.MINHLAB_PRODUCTION_ORDERS_SINCE; else process.env.MINHLAB_PRODUCTION_ORDERS_SINCE=prevSince;
   const orderIds=[...inserted.rows.map(r=>r.order_id),activeHist.order_id];
   const allItemIds=[...inserted.rows.map(r=>r.item_id),activeHist.item_id];
   await pool.query('DELETE FROM production_supplies WHERE order_item_id = ANY($1::uuid[])',[allItemIds]);
   await pool.query('DELETE FROM production_hold_items WHERE order_item_id = ANY($1::uuid[])',[allItemIds]);
   await pool.query('DELETE FROM production_jobs WHERE id = ANY($1::uuid[])',[[doneJob.id,openJob.id]]);
   await pool.query('DELETE FROM production_holds WHERE id = ANY($1::uuid[])',[[releasedHold.id,activeHold.id]]);
   await pool.query('DELETE FROM production_requirements WHERE order_item_id = ANY($1::uuid[])',[allItemIds]);
   await pool.query('DELETE FROM production_plans WHERE id=$1',[histPlan.id]);
   await pool.query('DELETE FROM order_items WHERE order_id = ANY($1::uuid[])',[orderIds]);
   await pool.query('DELETE FROM orders WHERE id = ANY($1::uuid[])',[orderIds]);
  }
 });
 await check('soft-deleting an agent draft allows one fresh visible replacement without reviving deleted plans or miscounting plansProposed',async()=>{
  const prevSince=process.env.MINHLAB_PRODUCTION_ORDERS_SINCE;
  const prevEnabled=process.env.MINHLAB_PRODUCTION_WORKER_ENABLED;
  const prevMin=process.env.MINHLAB_BATCH_MIN_ORDERS;
  const prevHours=process.env.MINHLAB_BATCH_MAX_WAIT_HOURS;
  const {deliver}=require('../workers/production-agent.cjs');
  const {runProductionAgent}=require('../../src/server/production-agent.ts');
  try {
   const {rows:[{now}]}=await pool.query("SELECT now() + interval '5 milliseconds' AS now");
   const cutoff=new Date(now).toISOString();
   await new Promise(r=>setTimeout(r,20));
   process.env.MINHLAB_PRODUCTION_ORDERS_SINCE=cutoff;
   process.env.MINHLAB_PRODUCTION_WORKER_ENABLED='true';
   process.env.MINHLAB_BATCH_MIN_ORDERS='1';
   process.env.MINHLAB_BATCH_MAX_WAIT_HOURS='1';
   const latestBom=(await pool.query("SELECT id FROM manufacturing_revisions WHERE kind='BOM' AND variant_id=$1 AND status='PUBLISHED' ORDER BY published_at DESC,revision DESC,id DESC LIMIT 1",[variant])).rows[0]?.id??null;
   const targetItemId=await newOrder(1,variant,latestBom);
   const visiblePlansFor=async id=>(await workspace()).plans.filter(p=>p.body.itemIds.includes(id));

   // 1. Worker tạo bản nháp đầu tiên -> plansProposed === 1
   const firstSweep=await deliver(pool,1);
   assert.equal(firstSweep.plansProposed,1,JSON.stringify(firstSweep));
   const firstVisible=await visiblePlansFor(targetItemId);
   assert.equal(firstVisible.length,1);
   const firstPlanId=firstVisible[0].id;

   // 2. ADMIN xóa mềm bản nháp -> nhu cầu vẫn đủ điều kiện, không hiện bản nháp
   await ok({action:'DELETE_PLAN',id:firstPlanId,revision:firstVisible[0].revision},admin);
   assert.equal((await visiblePlansFor(targetItemId)).length,0);
   assert((await pool.query('SELECT deleted_at FROM production_plans WHERE id=$1',[firstPlanId])).rows[0].deleted_at);

   // 3. Quét lại -> tạo đúng 1 bản thay thế mới hiển thị (không hồi sinh firstPlanId)
   const secondSweep=await deliver(pool,1);
   assert.equal(secondSweep.plansProposed,1,JSON.stringify(secondSweep));
   const secondVisible=await visiblePlansFor(targetItemId);
   assert.equal(secondVisible.length,1);
   const secondPlanId=secondVisible[0].id;
   assert.notEqual(secondPlanId,firstPlanId);
   assert((await pool.query('SELECT deleted_at FROM production_plans WHERE id=$1',[firstPlanId])).rows[0].deleted_at);

   // 4. Quét lặp lại khi dữ liệu không đổi -> không tạo trùng, plansProposed === 0
   const thirdSweep=await deliver(pool,1);
   assert.equal(thirdSweep.plansProposed,0,JSON.stringify(thirdSweep));
   assert(thirdSweep.skippedUnchanged>=1,JSON.stringify(thirdSweep));
   assert.equal((await visiblePlansFor(targetItemId)).length,1);

   // 5. Gọi runProductionAgent trực tiếp: replay trên bản sống trả created=false; sau khi xóa + crash recovery không hồi sinh bản đã xóa
   const directKey='fixed-delete-replay-key-0001';
   const directFirst=await runProductionAgent({itemIds:[targetItemId],key:directKey});
   assert.equal(directFirst.created,true);
   const directReplay=await runProductionAgent({itemIds:[targetItemId],key:directKey});
   assert.equal(directReplay.id,directFirst.id);
   assert.equal(directReplay.created,false);

   // Xóa bản directFirst và giả lập crash (plan_id=NULL trong production_agent_runs) -> production_operations không được hồi sinh bản đã xóa
   await ok({action:'DELETE_PLAN',id:directFirst.id,revision:1},admin);
   await pool.query('UPDATE production_agent_runs SET plan_id=NULL,status=\'FAILED\',lease_until=NULL WHERE plan_id=$1',[directFirst.id]);
   const concurrent=await Promise.allSettled([
    runProductionAgent({itemIds:[targetItemId],key:directKey}),
    runProductionAgent({itemIds:[targetItemId],key:directKey}),
   ]);
   const succeeded=concurrent.filter(r=>r.status==='fulfilled').map(r=>r.value);
   assert(succeeded.length>=1,JSON.stringify(concurrent));
   const replacementIds=new Set(succeeded.map(r=>r.id));
   assert.equal(replacementIds.size,1,'concurrent sweeps after deletion must never produce two replacements');
   const [replacementId]=[...replacementIds];
   assert.notEqual(replacementId,directFirst.id,'recovery through production_operations must never revive a deleted plan');
   assert.equal((await pool.query('SELECT deleted_at FROM production_plans WHERE id=$1',[replacementId])).rows[0].deleted_at,null);
   // Dọn sạch bản nháp của ca test để không ảnh hưởng các bước sau
   await ok({action:'DELETE_PLAN',id:secondPlanId,revision:1},admin);
   await ok({action:'DELETE_PLAN',id:replacementId,revision:1},admin);
  } finally {
   if(prevSince===undefined) delete process.env.MINHLAB_PRODUCTION_ORDERS_SINCE; else process.env.MINHLAB_PRODUCTION_ORDERS_SINCE=prevSince;
   if(prevEnabled===undefined) delete process.env.MINHLAB_PRODUCTION_WORKER_ENABLED; else process.env.MINHLAB_PRODUCTION_WORKER_ENABLED=prevEnabled;
   if(prevMin===undefined) delete process.env.MINHLAB_BATCH_MIN_ORDERS; else process.env.MINHLAB_BATCH_MIN_ORDERS=prevMin;
   if(prevHours===undefined) delete process.env.MINHLAB_BATCH_MAX_WAIT_HOURS; else process.env.MINHLAB_BATCH_MAX_WAIT_HOURS=prevHours;
  }
 });
};
