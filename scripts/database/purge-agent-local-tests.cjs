/** Explicitly scoped local maintenance. Default rolls back; --apply first makes a full backup. */
const {Client}=require('pg');
const {readFileSync,mkdirSync,chmodSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const {spawnSync}=require('node:child_process');
const root=join(__dirname,'../..');
const cutoff='2026-11-20T00:00:00+07:00';
const config={host:'127.0.0.1',port:5433,database:'minhlab',user:'minhlab_dev',connectionTimeoutMillis:5000};
async function main(){
 const apply=process.argv.includes('--apply');
 if(process.argv.slice(2).some(arg=>arg!=='--apply'))throw Error('Chỉ hỗ trợ chế độ xem thử hoặc --apply.');
 const manifest=JSON.parse(readFileSync(join(root,'.local/agent-review/local-order-inventory.json'),'utf8'));
 if(manifest.cutoff!==cutoff||manifest.identity?.database!=='minhlab'||manifest.identity?.role!=='minhlab_dev'||manifest.identity?.port!==5433)throw Error('Manifest không khớp database local hoặc mốc đã xác nhận.');
 if(createHash('sha256').update(JSON.stringify(manifest.oldTestOrders)).digest('hex')!==manifest.manifestHash)throw Error('Manifest bị thay đổi.');
 if(manifest.oldTestOrders.length!==9||manifest.totals.retained!==3)throw Error('Lệnh này chỉ áp dụng manifest đã rà soát: 9 đơn test và 3 đơn cần giữ.');
 let backup=null;
 if(apply){
  const dir=join(root,'.local/backups');mkdirSync(dir,{recursive:true,mode:0o700});chmodSync(dir,0o700);
  backup=join(dir,`minhlab-before-test-cleanup-${new Date().toISOString().replace(/[:.]/g,'-')}.dump`);
  const dump=spawnSync('pg_dump',['-h',config.host,'-p',String(config.port),'-U',config.user,'-d',config.database,'-Fc','-f',backup],{stdio:['ignore','ignore','pipe']});
  if(dump.error||dump.status!==0)throw Error('Không tạo được backup PostgreSQL; chưa xóa dữ liệu.');
  chmodSync(backup,0o600);
 }
 const c=new Client(config);let transaction=false;
 try{
  await c.connect();await c.query('BEGIN');transaction=true;
  await c.query("SET LOCAL lock_timeout='5s'");await c.query("SET LOCAL statement_timeout='30s'");
  await c.query("SELECT pg_advisory_xact_lock(hashtext('minhlab-production-v1'))");
  await c.query('LOCK TABLE orders,order_items,payments IN SHARE ROW EXCLUSIVE MODE');
  await c.query('LOCK TABLE products,product_variants IN SHARE MODE');
  const current=(await c.query('SELECT id,order_number,placed_at,order_status,payment_status FROM orders WHERE placed_at<$1 ORDER BY placed_at,id FOR UPDATE',[cutoff])).rows;
  if(!current.length){await c.query('ROLLBACK');transaction=false;console.log('Không còn đơn trước mốc; không xóa thêm.');return;}
  if(createHash('sha256').update(JSON.stringify(current)).digest('hex')!==manifest.manifestHash)throw Error('Đơn test đã đổi sau kiểm kê; chạy lại db:inspect-agent-local và rà soát manifest trước khi tiếp tục.');
  const ids=current.map(order=>order.id);
  const lineIds=(await c.query('SELECT id FROM order_items WHERE order_id=ANY($1::uuid[])',[ids])).rows.map(row=>row.id);
  const paymentIds=(await c.query('SELECT id FROM payments WHERE order_id=ANY($1::uuid[])',[ids])).rows.map(row=>row.id);
  const protection=async()=>({
   retained:(await c.query("SELECT count(*)::int AS count,md5(COALESCE(jsonb_agg(to_jsonb(o) ORDER BY o.id)::text,'[]')) AS hash FROM orders o WHERE placed_at>=$1",[cutoff])).rows[0],
   products:(await c.query("SELECT md5(COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.id)::text,'[]')) AS hash FROM products p")).rows[0],
   variants:(await c.query("SELECT md5(COALESCE(jsonb_agg(to_jsonb(v) ORDER BY v.id)::text,'[]')) AS hash FROM product_variants v")).rows[0],
  });
  const before=await protection();if(before.retained.count!==3)throw Error('Số đơn cần giữ đã đổi; dừng để kiểm kê lại.');
  const guarded=(await c.query(`SELECT
   (SELECT count(*) FROM production_supplies WHERE order_item_id=ANY($1::uuid[]))+
   (SELECT count(*) FROM production_hold_items WHERE order_item_id=ANY($1::uuid[]))+
   (SELECT count(*) FROM production_holds WHERE custom_order_item_id=ANY($1::uuid[]))+
   (SELECT count(*) FROM production_jobs WHERE order_item_id=ANY($1::uuid[]))+
   (SELECT count(*) FROM quotes WHERE converted_order_id=ANY($2::uuid[]))+
   (SELECT count(*) FROM refunds WHERE payment_id=ANY($3::uuid[]) OR cancellation_order_id=ANY($2::uuid[]) OR return_request_id IN(SELECT id FROM order_return_requests WHERE order_id=ANY($2::uuid[]))) AS count`,[lineIds,ids,paymentIds])).rows[0];
  if(Number(guarded.count)>0)throw Error('Có liên kết sản xuất/kho/báo giá/hoàn tiền cần đối chiếu riêng; toàn bộ thao tác sẽ rollback.');
  const mixed=(await c.query(`SELECT count(*) AS count FROM production_plans p WHERE
   EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.body->'itemIds') x(item_id) WHERE x.item_id=ANY($1::text[])) AND
   EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.body->'itemIds') x(item_id) WHERE NOT(x.item_id=ANY($1::text[])))`,[lineIds])).rows[0];
  if(Number(mixed.count)>0)throw Error('Có kế hoạch dùng chung đơn test và đơn cần giữ; chưa xóa.');
  await c.query(`UPDATE production_plans p SET status='SUPERSEDED',decision_note='Đơn test trước 20/11/2026 đã được dọn local; giữ bản ghi lịch sử.' WHERE deleted_at IS NULL AND
   EXISTS(SELECT 1 FROM jsonb_array_elements_text(p.body->'itemIds') x(item_id) WHERE x.item_id=ANY($1::text[])) AND
   NOT EXISTS(SELECT 1 FROM production_jobs j WHERE j.plan_id=p.id) AND
   NOT EXISTS(SELECT 1 FROM production_holds h WHERE h.plan_id=p.id) AND
   NOT EXISTS(SELECT 1 FROM production_supplies s WHERE s.plan_id=p.id)`,[lineIds]);
  await c.query("DELETE FROM attachments WHERE entity_type='PAYMENT' AND entity_id=ANY($1::uuid[])",[paymentIds]);
  await c.query('DELETE FROM order_feedback WHERE order_id=ANY($1::uuid[])',[ids]);
  await c.query('DELETE FROM shipments WHERE order_id=ANY($1::uuid[])',[ids]);
  await c.query('DELETE FROM order_return_requests WHERE order_id=ANY($1::uuid[])',[ids]);
  await c.query('DELETE FROM production_requirements WHERE order_item_id=ANY($1::uuid[])',[lineIds]);
  await c.query("DELETE FROM status_history WHERE (entity_type='ORDER' AND entity_id=ANY($1::uuid[])) OR (entity_type='PAYMENT' AND entity_id=ANY($2::uuid[]))",[ids,paymentIds]);
  await c.query('DELETE FROM payments WHERE id=ANY($1::uuid[])',[paymentIds]);
  await c.query('DELETE FROM order_items WHERE id=ANY($1::uuid[])',[lineIds]);
  const removed=await c.query('DELETE FROM orders WHERE id=ANY($1::uuid[]) AND placed_at<$2',[ids,cutoff]);
  if(removed.rowCount!==9)throw Error('Số dòng xóa không đúng manifest.');
  const after=await protection();if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Dữ liệu đơn cần giữ hoặc sản phẩm thay đổi; rollback toàn bộ.');
  await c.query(`INSERT INTO audit_logs(action,entity_type,entity_id,new_values) VALUES('LOCAL_TEST_ORDERS_PURGED','ORDER',gen_random_uuid(),$1::jsonb)`,[JSON.stringify({cutoff,orderIds:ids,manifestHash:manifest.manifestHash,backup})]);
  await c.query(apply?'COMMIT':'ROLLBACK');transaction=false;
  const result={applied:apply,deleted:apply?9:0,validatedForDeletion:9,retained:3,productsUnchanged:true,backup,completedAt:new Date().toISOString()};
  const output=join(root,'.local/agent-review/local-order-cleanup-result.json');writeFileSync(output,JSON.stringify(result,null,2)+'\n',{mode:0o600});
  console.log(apply?'Đã xóa 9 đơn test; giữ nguyên 3 đơn từ ngày 20 và dữ liệu sản phẩm.':'Xem thử đạt: 9 đơn xóa được, 3 đơn và sản phẩm giữ nguyên. Đã rollback, chưa xóa.');
  if(backup)console.log(`Backup: ${backup}`);console.log(`Kết quả: ${output}`);
 }catch(error){if(transaction)await c.query('ROLLBACK');throw error;}finally{await c.end();}
}
main().catch(error=>{console.error(`Dừng dọn test: ${error.code??'ERROR'} · ${error.message}`);process.exitCode=1;});
