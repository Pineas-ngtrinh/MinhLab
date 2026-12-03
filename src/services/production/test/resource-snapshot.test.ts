import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { PoolClient } from 'pg';
import type { ProductionSnapshot, ProductionPlan, TechnicalCheck } from '../../../contracts/production';
import { WorkshopCalendar } from '../../../domain/production/resource-schedule';
import { PostgresProductionWriter } from '../../../repositories/production/production.repository';

test('approval stores resource intervals in the immutable job metadata and retains per-order allocations', async () => {
 const check: TechnicalCheck = { id: 'check', code: 'verified', profileRevisionId: 'profile', members: [{componentRevisionId:'part',quantity:2}], preparationMinutes:10,durationMinutes:60,plateReleaseMinutes:5,finishingMinutes:15,materialQuantity:10,resourcesConfirmed:true,evidenceCode:'fixture',verifiedBy:'technician',revoked:false };
 const reservation=new WorkshopCalendar([],Date.parse('2026-11-23T00:00:00Z')).reserve('printer',check,Date.parse('2026-11-23T00:00:00Z'));
 const snapshot: ProductionSnapshot={items:[],inventory:[],supplies:[],printers:[],jobs:[],holds:[{id:'hold',printerId:'printer',groupId:'group',itemIds:[]}],checks:[check],revisions:[{id:'profile',kind:'PROFILE',code:'profile',revision:1,status:'PUBLISHED',verifiedBy:'technician',verifiedAt:null,printerId:'printer',variantId:null,body:{name:'profile',technology:'FDM',material:'PLA',color:'BLACK',appearance:'OPAQUE',processCode:'verified'}}]};
 let metadata: unknown;const allocated: unknown[]=[];
 const client={query:async(sql:string,values:unknown[])=>{
  if(sql.includes('INSERT INTO production_jobs'))metadata=JSON.parse(String(values[6]));
  if(sql.includes('INSERT INTO production_supplies'))allocated.push(values);
  return {rowCount:1,rows:[{id:'job',order_item_id:'line'}]};
 }} as unknown as PoolClient;
 const writer=new PostgresProductionWriter(client);writer.snapshot=async()=>snapshot;
 const plan: ProductionPlan={id:'plan',revision:1,status:'PENDING_APPROVAL',snapshotHash:'hash',proposedBy:'agent',decisionNote:null,body:{itemIds:['line-a','line-b'],groupId:'group',stocks:[],blockers:[],warnings:[],jobs:[{checkId:'check',printerId:'printer',startAt:reservation.schedule.preparation.startAt,finishAt:reservation.machineEnd,packingAt:reservation.packingAt,resourceSchedule:reservation.schedule,allocations:[{itemId:'line-a',componentRevisionId:'part',quantity:1},{itemId:'line-b',componentRevisionId:'part',quantity:1}]}]}};
 await writer.applyPlan(plan,'admin');
 assert.deepEqual((metadata as {resourceSchedule:unknown}).resourceSchedule,reservation.schedule);
 assert.equal(allocated.length,2);
 assert.deepEqual(allocated.map(row=>(row as unknown[])[0]),['line-a','line-b']);
});
