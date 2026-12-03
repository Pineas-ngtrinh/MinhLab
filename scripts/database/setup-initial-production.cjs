/** Local-only maintenance: reuse production policy/repository, never touch VPS or money states. */
process.env.MINHLAB_ENV_FROM_PROCESS='true';process.umask(0o077);
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');const {Client}=require('pg');
require('../lib/register-typescript.cjs');
const {PostgresProductionWriter,lockProduction}=require('../../src/repositories/production/production.repository.ts');
const {createProductionService}=require('../../src/services/production/production.service.ts');
const {revisionProblems,checkProblems,buildPlan,suggestBatchChecks,materialStockKey,unmet}=require('../../src/domain/production/planning.ts');
const {planningCandidates}=require('../../src/domain/production/order-scope.ts');
const {CONFIG,codeFor,componentsFor,batchInput}=require('../lib/initial-production-config.cjs');
const ROOT=path.resolve(__dirname,'../..');const marker='initial-production-configuration-v1';
const oldPlans=[
 ['b4a33fd5-73f1-42dc-8255-88742df7017b',1,'SUPERSEDED','bd47b65c5c2bc2c429bdfb181c9bce6a'],
 ['489665e7-1c9d-4fdc-8abe-2f2d78d8a2cd',1,'WAITING_DATA','acf584259d820a3f0f25c919afd503ae'],
 ['73367019-38b2-4863-bfbe-5362cd711278',1,'WAITING_DATA','c4ab7f7b1fbbda3e4783e2e1efadace8'],
];
function pgDump(){for(const p of ['/opt/homebrew/opt/postgresql@18/bin/pg_dump','/usr/local/opt/postgresql@18/bin/pg_dump'])if(fs.existsSync(p))return p;return 'pg_dump';}
async function fingerprint(c){const out={};for(const table of ['products','product_variants','product_images','orders','order_items','payments'])out[table]=(await c.query(`SELECT md5(COALESCE(string_agg(to_jsonb(t)::text,E'\\n' ORDER BY id),'')) AS hash FROM ${table} t`)).rows[0].hash;return JSON.stringify(out);}
async function main(){
 const folder=path.resolve(fs.readFileSync(path.join(ROOT,'.local/vps-pull/latest-path.txt'),'utf8').trim());
 if(!folder.startsWith(path.join(ROOT,'.local/vps-pull')+path.sep))throw Error('Đường dẫn bản sao local không hợp lệ.');
 const database=JSON.parse(fs.readFileSync(path.join(folder,'result.json'),'utf8')).database;
 if(!/^minhlab_vps_\d{8}_\d{6}$/.test(database))throw Error('Chỉ thiết lập trên bản sao VPS local mới.');
 const backupDir=path.join(ROOT,'.local/backups');fs.mkdirSync(backupDir,{recursive:true,mode:0o700});
 const backup=path.join(backupDir,`${database}-before-production-${Date.now()}.dump`);
 execFileSync(pgDump(),['-h','127.0.0.1','-p','5433','-U','minhlab_dev','-d',database,'-Fc','-f',backup],{stdio:['ignore','ignore','inherit']});
 const c=new Client({host:'127.0.0.1',port:5433,user:'minhlab_dev',database,connectionTimeoutMillis:5000});
 await c.connect();let result;
 try{
  await c.query('BEGIN');await lockProduction(c);const w=new PostgresProductionWriter(c);
  const done=await w.replay(marker);if(done){await c.query('ROLLBACK');console.log('Cấu hình đã được thiết lập; không ghi đè hoặc đặt lại tồn kho.');return;}
  if((await c.query('SELECT 1 FROM manufacturing_revisions LIMIT 1')).rowCount)throw Error('Đã có dữ liệu sản xuất khác; cần đối chiếu trước khi nhập cấu hình ban đầu.');
  if((await c.query('SELECT 1 FROM production_jobs LIMIT 1')).rowCount||(await c.query('SELECT 1 FROM production_holds LIMIT 1')).rowCount)throw Error('Đã có mẻ/giữ máy; dừng để không đụng công việc đã phát sinh.');
  const admin=(await c.query("SELECT u.id FROM users u WHERE u.status='ACTIVE' AND u.deleted_at IS NULL AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE ur.user_id=u.id AND r.code='ADMIN' AND r.is_active) ORDER BY u.created_at,u.id LIMIT 1")).rows[0];
  if(!admin)throw Error('Chưa có tài khoản ADMIN hoạt động để sở hữu cấu hình.');
  const actor={id:admin.id,role:'ADMIN'};
  const service=createProductionService({transaction:run=>run(w),hash:v=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex'),now:()=>new Date().toISOString(),planningSince:()=>new Date(CONFIG.since).toISOString()});
  const before=await fingerprint(c);let seq=0;const key=()=>`initial-setup-v1-${String(++seq).padStart(5,'0')}`;
  const removed=[];
  for(const [id,revision,status,bodyMd5] of oldPlans){
   const p=(await c.query('SELECT revision,status,deleted_at,md5(body::text) AS body_md5 FROM production_plans WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!p||p.deleted_at)continue;
   if(p.revision!==revision||p.status!==status||p.body_md5!==bodyMd5)throw Error('Kế hoạch cũ đã đổi; không tự xóa.');
   await service.deletePlan(actor,key(),id,revision);removed.push(id);
  }
  const variants=(await c.query(`SELECT v.id,v.sku,v.variant_name,v.color_name,v.length_mm,v.width_mm,v.height_mm,v.weight_grams,p.name AS product_name,p.slug,p.product_code
   FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.publication_status='PUBLISHED' AND p.compliance_status='APPROVED' AND v.status IN ('ACTIVE','OUT_OF_STOCK') ORDER BY p.sort_order,p.id,v.id`)).rows;
  if(!variants.length)throw Error('Không có biến thể đã công bố để thiết lập.');
  async function publish(input){
   const errors=revisionProblems(input,await w.snapshot());if(errors.length)throw Error(errors.join(' · '));
   const id=await w.saveRevision(input,admin.id);
   // Owner-authorized initial engineering configuration; provenance remains in the audit/result.
   await w.setRevision(id,'DRAFT',admin.id,true);await w.setRevision(id,'PUBLISHED',admin.id);
   await w.audit('INITIAL_MANUFACTURING_CONFIG',id,admin.id,{source:CONFIG.source,kind:input.kind,code:input.code});
   return id;
  }
  const profiles=[],printerIds=new Map();
  for(const setting of CONFIG.printers){const {plate,...printer}=setting;printerIds.set(setting.code,await w.savePrinter(printer,admin.id));}
  for(const setting of CONFIG.profiles){
   const printer=CONFIG.printers.find(p=>p.code===setting.printerCode),printerId=printerIds.get(printer.code);
   const body={name:`${printer.name} · ${setting.color}`,technology:printer.technology,material:setting.material,color:setting.color,appearance:setting.appearance,processCode:`PROCESS-${setting.key}-01`,plate:printer.plate};
   const id=await publish({kind:'PROFILE',code:`PROFILE-${setting.key}`,printerId,body});profiles.push({id,printerId,body});
   await w.inventory(materialStockKey(body),CONFIG.materialAvailable,0,admin.id);
  }
  const packaging=await publish({kind:'COMPONENT',code:'PACKAGING-01',body:{name:'Bộ vật tư đóng gói',unit:'bộ',routing:'PURCHASED',objectsPerUnit:1,mirrorRequired:false,technology:'',material:'Giấy và túi bảo vệ',color:'Mặc định',appearance:'OPAQUE'}});
  await w.inventory(`component:${packaging}`,CONFIG.packagingAvailable,0,admin.id);
  const components=new Map(),weights=new Map();
  for(const v of variants.filter(v=>v.slug!=='prod-bdaman-takeshi-combo')){
   const inputs=componentsFor(v),ids=[];
   for(const input of inputs){const id=await publish(input);ids.push(id);weights.set(id,(Number(v.weight_grams)||25)/inputs.length);await w.inventory(`component:${id}`,0,0,admin.id);}
   components.set(v.id,ids);
  }
  let gift;
  if(variants.some(v=>v.slug==='prod-bdaman-takeshi-combo')){
   const profile=CONFIG.profiles.find(p=>p.key==='PETG-ORANGE');
   gift=await publish({kind:'COMPONENT',code:'DISPLAY-BASE-01',body:{name:'Đế trưng bày tặng kèm combo',unit:'cái',routing:'PRINTED',objectsPerUnit:1,mirrorRequired:false,technology:'FDM',material:profile.material,color:profile.color,appearance:profile.appearance,geometryCode:'DISPLAY-BASE-01',finishedColor:'Cam',envelope:{width:80,depth:60,height:10}}});weights.set(gift,20);await w.inventory(`component:${gift}`,0,0,admin.id);
  }
  for(const v of variants){
   let ids=components.get(v.id)||[];
   if(v.slug==='prod-bdaman-takeshi-combo')ids=['prod-bdaman-takeshi-robot','prod-bdaman-takeshi-armor','prod-bdaman-big-tank'].flatMap(slug=>{const part=variants.find(x=>x.slug===slug);if(!part)throw Error('Combo thiếu sản phẩm thành phần.');return components.get(part.id);}).concat(gift);
   const lines=ids.map(componentRevisionId=>({componentRevisionId,quantity:1}));lines.push({componentRevisionId:packaging,quantity:1});
   const bom=await publish({kind:'BOM',code:codeFor('BOM',v.id),variantId:v.id,body:{lines}});await w.inventory(`finished:${v.id}:${bom}`,0,0,admin.id);
  }
  let s=await w.snapshot();
  const printable=s.revisions.filter(r=>r.kind==='COMPONENT'&&r.body.routing==='PRINTED');
  for(const component of printable){
   const profile=profiles.find(p=>p.body.technology===component.body.technology&&p.body.material===component.body.material&&p.body.color===component.body.color&&p.body.appearance===component.body.appearance);const input=batchInput(profile,[{componentRevisionId:component.id,quantity:1}],codeFor('BATCH',component.id),weights);
   const errors=checkProblems(input,s);if(errors.length)throw Error(errors.join(' · '));await w.saveCheck(input,admin.id);
  }
  let items=planningCandidates(await w.snapshot(),new Date(CONFIG.since).toISOString());
  if(items.length)await service.prepare(actor,key(),items.map(i=>i.id));
  s=await w.snapshot();items=planningCandidates(s,new Date(CONFIG.since).toISOString());
  const startAt=new Date(Date.now()+10*60_000).toISOString();
  const baseline=buildPlan(s,items.map(i=>i.id),[],startAt);const needs=new Map();
  for(const blocker of baseline.blockers){const m=/^TECHNICAL_CHECK_REQUIRED:([^:]+):(\d+)$/.exec(blocker);if(m)needs.set(m[1],(needs.get(m[1])||0)+Number(m[2]));}
  // Add exact mixed batches when the same domain layout validator accepts them.
  for(const profile of profiles){
   const pending=[...needs].filter(([id])=>s.revisions.some(r=>r.id===id&&r.body.technology===profile.body.technology&&r.body.material===profile.body.material&&r.body.color===profile.body.color&&r.body.appearance===profile.body.appearance));
   const members=[];for(const [componentRevisionId,count] of pending)for(let i=0;i<count;i++){
    const proposed=members.map(m=>({...m}));const old=proposed.find(m=>m.componentRevisionId===componentRevisionId);if(old)old.quantity++;else proposed.push({componentRevisionId,quantity:1});
    const input=batchInput(profile,proposed,codeFor('MIX',JSON.stringify(proposed)),weights);
    if(!checkProblems(input,s).length){members.splice(0,members.length,...proposed);}else if(members.length){
     await w.saveCheck(batchInput(profile,[...members],codeFor('MIX',JSON.stringify(members)),weights),admin.id);members.splice(0,members.length,{componentRevisionId,quantity:1});
    }else throw Error('Một đơn vị linh kiện vượt bàn in đã chọn.');
   }
   if(members.length)await w.saveCheck(batchInput(profile,members,codeFor('MIX',JSON.stringify(members)),weights),admin.id);
  }
  s=await w.snapshot();let plan=null;
  if(items.length){const ids=items.map(i=>i.id),checkIds=suggestBatchChecks(s,ids,startAt);const body=buildPlan(s,ids,checkIds,startAt);if(body.blockers.length)throw Error(body.blockers.join(' · '));const saved=await service.propose(actor,key(),ids,checkIds,startAt);plan=await w.plan(saved.id);}
  if(await fingerprint(c)!==before)throw Error('Dữ liệu catalogue/đơn/thanh toán đã đổi; rollback để bảo toàn.');
  const demand=Object.values(items.reduce((out,i)=>{out[i.sku]??={sku:i.sku,quantity:0};out[i.sku].quantity+=i.quantity;return out;},{}));
  result={configuredAt:new Date().toISOString(),database,backup,source:CONFIG.source,ordersSince:CONFIG.since,variantsConfigured:variants.length,printers:printerIds.size,oldPlansRemoved:removed.length,eligibleOrders:new Set(items.map(i=>i.orderId)).size,eligibleLines:items.length,demand,plan:plan?{id:plan.id,status:plan.status,batches:plan.body.jobs.length,blockers:plan.body.blockers,startAt}:null,ordersAndPaymentsUnchanged:true};
  await w.remember(marker,admin.id,crypto.createHash('sha256').update(marker).digest('hex'),result);await c.query('COMMIT');
 }catch(error){await c.query('ROLLBACK');throw error;}finally{await c.end();}
 const dir=path.join(ROOT,'.local/agent-review');fs.mkdirSync(dir,{recursive:true,mode:0o700});const output=path.join(dir,'initial-production-setup.json');fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n',{mode:0o600});
 console.log(`Đã cấu hình ${result.variantsConfigured} biến thể, ${result.printers} máy; dọn ${result.oldPlansRemoved} kế hoạch cũ.\nĐơn đủ điều kiện: ${result.eligibleOrders}; phương án: ${result.plan?.status||'chưa có nhu cầu'}; số mẻ: ${result.plan?.batches||0}.\nGiữ nguyên sản phẩm, giá, đơn và thanh toán. Chưa duyệt hoặc khởi động máy.\nKết quả: ${output}`);
}
main().catch(e=>{console.error(`Dừng thiết lập, chưa commit: ${e.code||'ERROR'} · ${e.message}`);process.exitCode=1;});
