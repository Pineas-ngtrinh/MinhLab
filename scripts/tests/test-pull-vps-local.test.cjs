const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {spawnSync}=require('node:child_process');
const script=fs.readFileSync(path.join(__dirname,'../database/pull-vps-local.sh'),'utf8');
function run(fail=''){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'minhlab-pull-test-'));const bin=path.join(root,'bin');fs.mkdirSync(bin);fs.mkdirSync(path.join(root,'scripts/database'),{recursive:true});fs.writeFileSync(path.join(root,'scripts/database/pull-vps-local.sh'),script);
 const log=path.join(root,'calls');
 const common=`#!/bin/bash\nprintf '%s %s\\n' "$(basename "$0")" "$*" >> "$CALL_LOG"\nif [[ "$(basename "$0")" == "$FAIL_COMMAND" ]]; then exit 7; fi\n`;
 for(const name of ['ssh','pg_restore','pg_dump','pg_isready','createdb','node'])fs.writeFileSync(path.join(bin,name),common+(name==='node'?'if [[ -n "${PULL_RESULT:-}" ]]; then echo \'{}\' > "$PULL_RESULT"; fi\n':''),{mode:0o700});
 fs.writeFileSync(path.join(bin,'scp'),common+`for last; do :; done\ncd "$last"\nfor f in database.dump private-files.tar purge-journal.tar source-reference.tar.gz; do echo test > "$f"; done\nshasum -a 256 database.dump private-files.tar purge-journal.tar source-reference.tar.gz > SHA256SUMS\n`,{mode:0o700});
 const result=spawnSync('bash',[path.join(root,'scripts/database/pull-vps-local.sh')],{env:{...process.env,PATH:bin+':'+process.env.PATH,CALL_LOG:log,FAIL_COMMAND:fail,MINHLAB_VPS_REMOTE:'deploy@example.test',MINHLAB_VPS_PORT:'2202',MINHLAB_VPS_SSH_KEY:'/fixture/test-key'},encoding:'utf8'});
 const calls=fs.existsSync(log)?fs.readFileSync(log,'utf8'):'';return{root,result,calls,cleanup:()=>fs.rmSync(root,{recursive:true,force:true})};
}
test('pull restores only a new DB, backs up current DB and keeps provider sending disabled',()=>{const x=run();try{
 assert.equal(x.result.status,0,x.result.stderr);assert.match(x.calls,/ssh -t -p 2202 -i \/fixture\/test-key .* deploy@example\.test/);assert.match(x.calls,/scp -P 2202 -i \/fixture\/test-key/);assert.match(x.calls,/pg_dump .* -d minhlab -Fc/);assert.match(x.calls,/pg_restore .* -d minhlab_vps_\d{8}_\d{6} --no-owner --no-privileges --single-transaction --exit-on-error/);assert.doesNotMatch(x.calls,/--clean|dropdb|down -v/);
 assert.match(x.calls,/pg_dump -U minhlab_owner/);assert.match(script,/sudo -n tar --exclude='\.deployed' --exclude='\.env\*'/);assert.match(x.calls,/exec -T web tar -C \/var\/lib\/minhlab\/purge-journal/);
 const folder=fs.readFileSync(path.join(x.root,'.local/vps-pull/latest-path.txt'),'utf8').trim();const launcher=fs.readFileSync(path.join(folder,'start-local.sh'),'utf8');assert.match(launcher,/RESEND_API_KEY=''/);assert.match(launcher,/MINHLAB_PRIVATE_FILES_ENABLED=false/);assert.match(launcher,/postgresql:\/\/minhlab_app@127.0.0.1:5433\/minhlab_vps_/);
 }finally{x.cleanup();}});
for(const failed of ['pg_dump','ssh','pg_restore'])test(`failure in ${failed} stops subsequent steps and never switches current config`,()=>{const x=run(failed);try{assert.notEqual(x.result.status,0);assert.ok(!fs.existsSync(path.join(x.root,'.local/vps-pull/latest-path.txt')));assert.doesNotMatch(x.calls,/node scripts\/database\/db-migrate/);if(failed==='pg_dump')assert.doesNotMatch(x.calls,/^ssh /m);}finally{x.cleanup();}});

test('VPS operations reject a missing remote before backup, packaging or SSH',()=>{
 for(const name of ['database/pull-vps-local.sh','deploy/deploy-vps-update.sh']){
  const result=spawnSync('bash',[path.join(__dirname,'..',name)],{env:{...process.env,MINHLAB_VPS_REMOTE:''},encoding:'utf8'});
  assert.notEqual(result.status,0);
  assert.match(result.stderr,/Set MINHLAB_VPS_REMOTE to user@host/);
  assert.equal(result.stdout,'');
 }
});
