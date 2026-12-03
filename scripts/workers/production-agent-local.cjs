/** Foreground local watcher; Ctrl+C stops it. No provider or notification credentials are loaded. */
const fs=require('node:fs'),path=require('node:path');
function localTarget(root){
 const base=fs.realpathSync(path.join(root,'.local/vps-pull'));
 const folder=fs.realpathSync(fs.readFileSync(path.join(base,'latest-path.txt'),'utf8').trim());
 if(!folder.startsWith(base+path.sep))throw Error('Bản sao phải nằm trong .local/vps-pull.');
 const database=JSON.parse(fs.readFileSync(path.join(folder,'result.json'),'utf8')).database;
 if(!/^minhlab_vps_\d{8}_\d{6}$/.test(database))throw Error('Worker này chỉ dùng bản sao VPS local.');
 return database;
}
function localEnvironment(database,env=process.env){
 if(!/^minhlab_vps_\d{8}_\d{6}$/.test(database))throw Error('Database local không hợp lệ.');
 return {...env,MINHLAB_ENV_FROM_PROCESS:'true',DATABASE_URL:`postgresql://minhlab_app@127.0.0.1:5433/${database}`,MIGRATION_DATABASE_URL:'',NEXT_PUBLIC_SITE_URL:'http://localhost:3000',RESEND_API_KEY:'',EMAIL_FROM:'',TELEGRAM_BOT_TOKEN:'',TELEGRAM_WEBHOOK_SECRET:'',MINHLAB_PRODUCTION_AGENT_ENABLED:'false',MINHLAB_PRODUCTION_AGENT_METADATA_AUTHORIZED:'false',MINHLAB_PRODUCTION_WORKER_ENABLED:'true',MINHLAB_BATCH_MIN_ORDERS:env.MINHLAB_BATCH_MIN_ORDERS??'1',MINHLAB_BATCH_MAX_WAIT_HOURS:env.MINHLAB_BATCH_MAX_WAIT_HOURS??'24',MINHLAB_PRODUCTION_ORDERS_SINCE:'2026-11-20T00:00:00+07:00'};
}
async function main(){
 const root=path.resolve(__dirname,'../..'),database=localTarget(root);Object.assign(process.env,localEnvironment(database));
 const {createPool}=require('../lib/database.cjs');const {deliver}=require('./production-agent.cjs');
 const pool=createPool(),lease=await pool.connect();let timer,inFlight,stopping=false;
 try{
  const locked=(await lease.query("SELECT pg_try_advisory_lock(hashtext('minhlab-local-production-agent')) AS locked")).rows[0].locked;
  if(!locked)throw Error('Đã có một worker local chạy cho database này.');
 }catch(error){lease.release();await pool.end();throw error;}
 console.log(`Agent local đang theo dõi ${database}; quét mỗi 30 giây, chỉ lập nháp. Ctrl+C để dừng.`);
 async function stop(){
  if(stopping)return;stopping=true;clearTimeout(timer);
  try{await inFlight;}catch{}
  try{await lease.query("SELECT pg_advisory_unlock(hashtext('minhlab-local-production-agent'))");}finally{lease.release();await pool.end();if(globalThis.minhlabPgPool)await globalThis.minhlabPgPool.end();}
  console.log('Đã dừng agent local.');
 }
 process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
 async function tick(){
  if(stopping)return;
  try{inFlight=deliver(pool);const result=await inFlight;console.log(`Agent: ${result.status} · ${result.processed} lượt xử lý.`);}
  catch{console.error('Agent chưa xử lý được lượt này; sẽ thử lại sau 30 giây.');}
  finally{inFlight=undefined;if(!stopping)timer=setTimeout(()=>void tick(),30_000);}
 }
 await tick();
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={localTarget,localEnvironment};
