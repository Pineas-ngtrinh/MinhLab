import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WorkshopCalendar } from '../resource-schedule';
import type { TechnicalCheck, ProductionJob, BatchResourceSchedule } from '../../../contracts/production';
const start = Date.parse('2026-11-23T01:00:00Z');
const check: TechnicalCheck = { id: 'check', code: 'verified', profileRevisionId: 'profile', members: [{ componentRevisionId: 'part', quantity: 1 }], preparationMinutes: 10, durationMinutes: 60, plateReleaseMinutes: 10, finishingMinutes: 30, materialQuantity: 10, resourcesConfirmed: true, evidenceCode: 'fixture', verifiedBy: 'operator', revoked: false };
const overlap = (a: {startAt:string;endAt:string}, b: {startAt:string;endAt:string}) => Date.parse(a.startAt)<Date.parse(b.endAt)&&Date.parse(b.startAt)<Date.parse(a.endAt);
const labor = (s: BatchResourceSchedule) => [s.preparation,s.unloading,s.finishing];
test('different printers may print in parallel while a shared operator never overlaps tasks', () => {
 const calendar = new WorkshopCalendar([],start);
 const first = calendar.reserve('fdm',check,start);
 const second = calendar.reserve('resin',check,start);
 assert(overlap(first.schedule.printing,second.schedule.printing));
 for (const a of labor(first.schedule)) for (const b of labor(second.schedule)) assert.equal(overlap(a,b),false);
 assert.equal(overlap(first.schedule.finishing,second.schedule.finishing),false);
 assert(Date.parse(second.schedule.unloading.startAt)>=Date.parse(second.schedule.printing.endAt));
});
test('full release duration is counted once and the next preparation waits for the operator', () => {
 const calendar=new WorkshopCalendar([],start);
 const a=calendar.reserve('printer',check,start);
 const b=calendar.reserve('printer',check,start);
 assert.equal(Date.parse(a.packingAt)-Date.parse(a.schedule.printing.endAt),30*60000);
 assert.equal(b.schedule.preparation.startAt,a.packingAt);
});
test('an existing job restores its reserved resources on the next planning request', () => {
 const calendar=new WorkshopCalendar([],start);const saved=calendar.reserve('printer-a',check,start);
 const job={id:'existing',printerId:'printer-a',status:'QUEUED',startAt:saved.schedule.preparation.startAt,finishAt:saved.machineEnd,resourceSchedule:saved.schedule} as ProductionJob;
 const fresh=new WorkshopCalendar([job],start);const next=fresh.reserve('printer-b',check,start);
 for(const a of labor(saved.schedule))for(const b of labor(next.schedule))assert.equal(overlap(a,b),false);
 assert.deepEqual(fresh.blockers,[]);
});
test('legacy active work with no resource schedule does not block new batch planning',()=>{
 const calendar=new WorkshopCalendar([{id:'legacy',status:'PRINTING'} as ProductionJob],start);
 assert.deepEqual(calendar.blockers,[]);
});
test('an unfinished overdue job does not block new batch planning',()=>{
 const saved=new WorkshopCalendar([],start).reserve('printer',check,start);
 const calendar=new WorkshopCalendar([{id:'late',printerId:'printer',status:'PRINTING',startAt:saved.schedule.preparation.startAt,finishAt:saved.machineEnd,resourceSchedule:saved.schedule} as ProductionJob],Date.parse(saved.packingAt)+60000);
 assert.deepEqual(calendar.blockers,[]);
});
