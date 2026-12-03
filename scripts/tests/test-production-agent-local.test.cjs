const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {localTarget,localEnvironment}=require('../workers/production-agent-local.cjs');
test('local watcher rejects production targets and disables provider/notification credentials',()=>{
 assert.throws(()=>localEnvironment('minhlab'),/local/);
 const env=localEnvironment('minhlab_vps_20261122_095553',{DATABASE_URL:'postgresql://production/db',RESEND_API_KEY:'secret',TELEGRAM_BOT_TOKEN:'secret',MINHLAB_PRODUCTION_AGENT_ENABLED:'true'});
 assert.equal(env.DATABASE_URL,'postgresql://minhlab_app@127.0.0.1:5433/minhlab_vps_20261122_095553');assert.equal(env.RESEND_API_KEY,'');assert.equal(env.TELEGRAM_BOT_TOKEN,'');assert.equal(env.MINHLAB_ENV_FROM_PROCESS,'true');assert.equal(env.MINHLAB_PRODUCTION_AGENT_ENABLED,'false');assert.equal(env.MINHLAB_PRODUCTION_WORKER_ENABLED,'true');
});
test('watcher resolves only the selected local clone and rejects an escaped pointer',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'minhlab-worker-target-'));try{
  const base=path.join(root,'.local/vps-pull'),folder=path.join(base,'copy');fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(base,'latest-path.txt'),folder);fs.writeFileSync(path.join(folder,'result.json'),JSON.stringify({database:'minhlab_vps_20261122_095553'}));assert.equal(localTarget(root),'minhlab_vps_20261122_095553');
  fs.writeFileSync(path.join(base,'latest-path.txt'),root);assert.throws(()=>localTarget(root),/\.local\/vps-pull/);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
