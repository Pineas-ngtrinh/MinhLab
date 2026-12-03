/** Read-only local inventory. Never loads .env files or outputs customer identity. */
const {Client}=require('pg');
const {mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const cutoff='2026-11-20T00:00:00+07:00';
async function main(){
 const client=new Client({host:'127.0.0.1',port:5433,database:'minhlab',user:'minhlab_dev',connectionTimeoutMillis:5000});
 try{
  await client.connect();
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const identity=(await client.query('SELECT current_database() AS database,current_user AS role,inet_server_port() AS port')).rows[0];
  const orders=(await client.query(`SELECT id,order_number,placed_at,order_status,payment_status FROM orders WHERE placed_at<$1 ORDER BY placed_at,id`,[cutoff])).rows;
  const totals=(await client.query(`SELECT count(*)::int AS total,count(*) FILTER(WHERE placed_at<$1)::int AS before_cutoff,count(*) FILTER(WHERE placed_at>=$1)::int AS retained FROM orders`,[cutoff])).rows[0];
  const groups=(await client.query(`SELECT (placed_at<$1) AS before_cutoff,order_status,payment_status,count(*)::int AS count FROM orders GROUP BY 1,2,3 ORDER BY 1,2,3`,[cutoff])).rows;
  const jobs=(await client.query(`SELECT DISTINCT j.id,j.job_number,j.status,j.plan_id,j.hold_id,
   EXISTS(SELECT 1 FROM production_supplies s JOIN order_items i ON i.id=s.order_item_id JOIN orders o ON o.id=i.order_id WHERE s.job_id=j.id AND o.placed_at>=$1) AS also_serves_retained
   FROM production_jobs j WHERE j.order_item_id IN(SELECT i.id FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.placed_at<$1)
    OR EXISTS(SELECT 1 FROM production_supplies s JOIN order_items i ON i.id=s.order_item_id JOIN orders o ON o.id=i.order_id WHERE s.job_id=j.id AND o.placed_at<$1)
   ORDER BY j.id`,[cutoff])).rows;
  const tables=(await client.query(`SELECT c.relname AS child,p.relname AS parent,k.conname,pg_get_constraintdef(k.oid) AS definition
   FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_class p ON p.oid=k.confrelid
   JOIN pg_namespace n ON n.oid=c.relnamespace WHERE k.contype='f' AND n.nspname='public' ORDER BY p.relname,c.relname,k.conname`)).rows;
  const products=(await client.query('SELECT publication_status,count(*)::int AS count FROM products GROUP BY publication_status ORDER BY publication_status')).rows;
  await client.query('COMMIT');
  const result={capturedAt:new Date().toISOString(),cutoff,identity,totals,groups,oldTestOrders:orders,relatedJobs:jobs,productCounts:products,foreignKeys:tables,manifestHash:createHash('sha256').update(JSON.stringify(orders)).digest('hex')};
  const dir=join(__dirname,'../../.local/agent-review');mkdirSync(dir,{recursive:true,mode:0o700});
  const output=join(dir,'local-order-inventory.json');writeFileSync(output,JSON.stringify(result,null,2)+'\n',{mode:0o600});
  process.stdout.write(`Đã kiểm kê chỉ đọc. Đơn test cũ: ${totals.before_cutoff}; đơn cần giữ: ${totals.retained}.\nKết quả: ${output}\nChưa xóa dữ liệu.\n`);
 }finally{await client.end();}
}
main().catch(error=>{process.stderr.write(`Không kiểm kê được PostgreSQL local: ${error.code??'ERROR'} · ${error.message}\n`);process.exitCode=1;});
