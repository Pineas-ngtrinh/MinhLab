const fs=require('node:fs'),path=require('node:path');const {spawn}=require('node:child_process');
const {localTarget}=require('../workers/production-agent-local.cjs');
const root=path.resolve(__dirname,'../..');
try{
 localTarget(root);
 const folder=fs.realpathSync(fs.readFileSync(path.join(root,'.local/vps-pull/latest-path.txt'),'utf8').trim());
 const child=spawn('bash',[path.join(folder,'start-local.sh')],{cwd:root,stdio:'inherit'});
 child.once('error',error=>{console.error(error.message);process.exitCode=1;});child.once('exit',code=>{process.exitCode=code??1;});
}catch(error){console.error(`Chưa có bản local hợp lệ: ${error.message}`);process.exitCode=1;}
