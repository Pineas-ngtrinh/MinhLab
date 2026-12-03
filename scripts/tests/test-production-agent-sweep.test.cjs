const {test}=require('node:test');const assert=require('node:assert/strict');
process.env.MINHLAB_ENV_FROM_PROCESS='true';
process.env.MINHLAB_PRODUCTION_WORKER_ENABLED='true';
process.env.MINHLAB_PRODUCTION_ORDERS_SINCE='2026-11-20T00:00:00+07:00';
const {deliver}=require('../workers/production-agent.cjs');
const item=(id,placedAt)=>({id,orderId:id,orderNumber:id,variantId:'variant',sku:'sku',quantity:1,placedAt,orderStatus:'CONFIRMED',paymentStatus:'PAID',paymentTiming:'PREPAID',bomRevisionId:null,groupId:null,packedAt:null,dispatchReadyAt:null});
const snapshot={items:[item('recent','2026-11-20T01:00:00Z'),item('historical','2026-11-18T00:00:00Z')],plans:[],variants:[],revisions:[],checks:[],inventory:[],printers:[],supplies:[],holds:[],jobs:[]};
const pool={query:async()=>({rows:[]})};
test('periodic sweep considers aged recent orders even with no pending event',async()=>{
 const requests=[];
 const result=await deliver(pool,10,{workspace:async()=>snapshot,now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async input=>requests.push(input)});
 assert.equal(result.processed,1);assert.equal(result.plansProposed,1);assert.equal(result.skippedUnchanged,0);assert.equal(requests.length,1);assert.deepEqual(requests[0].itemIds,['recent']);
 const again=[];await deliver(pool,10,{workspace:async()=>snapshot,now:()=>Date.parse('2026-11-23T01:00:00Z'),runAgent:async input=>again.push(input)});
 assert.equal(again[0].key,requests[0].key);
});
test('unchanged pending plan is not proposed again on a periodic sweep',async()=>{
 const {createHash}=require('node:crypto');const {plans,variants,...state}=snapshot;
 const plan={status:'WAITING_DATA',snapshotHash:createHash('sha256').update(JSON.stringify(state)).digest('hex'),body:{itemIds:['recent']}};
 let calls=0;const skipped=await deliver(pool,10,{workspace:async()=>({...snapshot,plans:[plan]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{calls++}});
 assert.equal(calls,0);assert.equal(skipped.processed,1);assert.equal(skipped.plansProposed,0);assert.equal(skipped.skippedUnchanged,1);
});
test('periodic provider errors propagate rather than reporting a successful sweep',async()=>{
 await assert.rejects(deliver(pool,10,{workspace:async()=>snapshot,now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{throw Error('offline')}}),/offline/);
});

function matchingPlan(status, jobs=[]) {
 const {createHash}=require('node:crypto');const {plans,variants,...state}=snapshot;
 return {id:'old-plan',revision:1,status,snapshotHash:createHash('sha256').update(JSON.stringify(state)).digest('hex'),body:{itemIds:['recent'],jobs}};
}
test('new eligible order within the 2-day wave changes scope while later orders wait in the next wave',async()=>{
 const calls=[];const deps={now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async r=>calls.push(r)};
 await deliver(pool,10,{...deps,workspace:async()=>snapshot});
 await deliver(pool,10,{...deps,workspace:async()=>({...snapshot,items:[...snapshot.items,item('new-order','2026-11-21T23:59:00Z'),item('next-wave','2026-11-22T23:59:00Z')]})});
 assert.deepEqual(calls[1].itemIds,['recent','new-order']);assert.notEqual(calls[0].key,calls[1].key);
});
test('stale plans get fresh stable keys while unchanged pending plans stay valid regardless of clock time',async()=>{
 const calls=[];const deps={now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async r=>calls.push(r)};
 await deliver(pool,10,{...deps,workspace:async()=>snapshot});
 const stale=matchingPlan('STALE');
 await deliver(pool,10,{...deps,workspace:async()=>({...snapshot,plans:[stale]})});
 await deliver(pool,10,{...deps,workspace:async()=>({...snapshot,plans:[stale]})});
 const res=await deliver(pool,10,{...deps,workspace:async()=>({...snapshot,plans:[matchingPlan('PENDING_APPROVAL',[{startAt:'2026-11-22T00:00:00Z'}])]})});
 assert.notEqual(calls[0].key,calls[1].key);assert.equal(calls[1].key,calls[2].key);assert.equal(calls.length,3);
 assert.equal(res.skippedByReason.existingPending,1);
});
test('an unchanged human rejection is not automatically proposed again',async()=>{
 let calls=0;const res=await deliver(pool,10,{workspace:async()=>({...snapshot,plans:[matchingPlan('REJECTED')]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>calls++});
 assert.equal(calls,0);
 assert.equal(res.candidateScopes,1);
 assert.equal(res.deferredByThreshold,0);
 assert.equal(res.skippedUnchanged,1);
 assert.deepEqual(res.skippedByReason,{rejected:1,existingPending:0,waitingData:0,replay:0});
});
test('idempotent replay returning created=false does not increment plansProposed',async()=>{
 const res=await deliver(pool,10,{workspace:async()=>snapshot,now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>({id:'existing-plan',created:false})});
 assert.equal(res.processed,1);assert.equal(res.plansProposed,0);assert.equal(res.skippedUnchanged,1);
 assert.deepEqual(res.skippedByReason,{rejected:0,existingPending:0,waitingData:0,replay:1});
});
test('worker distinguishes no demand, threshold deferral, existing pending, and waiting data',async()=>{
 const noDemand=await deliver(pool,10,{workspace:async()=>({...snapshot,items:[]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{throw Error('should not run');}});
 assert.equal(noDemand.candidateScopes,0);assert.equal(noDemand.deferredByThreshold,0);assert.equal(noDemand.scopesEvaluated,0);

 // 1 đơn mới đặt 1 giờ (ngưỡng mặc định 3 đơn hoặc chờ 24 giờ) -> bị hoãn theo ngưỡng gom mẻ.
 const deferred=await deliver(pool,10,{workspace:async()=>({...snapshot,items:[item('fresh','2026-11-22T23:00:00Z')]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{throw Error('should not run');}});
 assert.equal(deferred.candidateScopes,1);assert.equal(deferred.deferredByThreshold,1);assert.equal(deferred.scopesEvaluated,0);

 // Phương án chờ duyệt còn hạn -> existingPending = 1.
 const existingPending=await deliver(pool,10,{workspace:async()=>({...snapshot,plans:[matchingPlan('PENDING_APPROVAL',[{startAt:'2026-11-24T00:00:00Z'}])]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{throw Error('should not run');}});
 assert.deepEqual(existingPending.skippedByReason,{rejected:0,existingPending:1,waitingData:0,replay:0});

 // Phương án thiếu dữ liệu -> waitingData = 1.
 const waitingData=await deliver(pool,10,{workspace:async()=>({...snapshot,plans:[matchingPlan('WAITING_DATA')]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{throw Error('should not run');}});
 assert.deepEqual(waitingData.skippedByReason,{rejected:0,existingPending:0,waitingData:1,replay:0});

 // Bản nháp cũ bị kẹt mã lỗi thời gian -> tự lập lại thay vì skip.
 const legacyBlocked={...matchingPlan('WAITING_DATA'),body:{itemIds:['recent'],jobs:[],blockers:['ACTIVE_JOB_OVERRUN:old-job','SCHEDULE_UNCONFIRMED:old']}};
 let replanned=0;
 const recovered=await deliver(pool,10,{workspace:async()=>({...snapshot,plans:[legacyBlocked]}),now:()=>Date.parse('2026-11-23T00:00:00Z'),runAgent:async()=>{replanned++;return {id:'fresh-plan',created:true};}});
 assert.equal(replanned,1);assert.equal(recovered.plansProposed,1);
});
