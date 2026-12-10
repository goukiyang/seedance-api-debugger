import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
const root=process.env.MODEL3D_LOCAL_TEST_ROOT;
if(!root)throw new Error('MODEL3D_LOCAL_TEST_ROOT required');
const env=JSON.parse(await fs.readFile(path.join(root,'environment.json'),'utf8'));
if(env.MODEL3D_DRY_RUN_ONLY!=='1'||!env.DATABASE_URL?.includes('model3d-local'))throw new Error('Isolated local dry-run only');
const endpoint=process.env.MODEL3D_LOCAL_TEST_URL||'http://127.0.0.1:3337';
if(!['127.0.0.1','localhost'].includes(new URL(endpoint).hostname))throw new Error('Local service only');
const keys=JSON.parse(await fs.readFile(path.join(root,'member-keys.json'),'utf8'));
const expected=JSON.parse(await fs.readFile(path.join(root,'runner-task.json'),'utf8'));
const home=path.join(root,'runner-source');await fs.mkdir(home,{recursive:true,mode:0o700});
await fs.writeFile(path.join(home,'sd2.json'),JSON.stringify({baseUrl:endpoint,runnerId:'model3d-api01-local',pollSec:2}),{mode:0o600});
process.env.TRIPO_RUNNER_HOME=home;process.env.TRIPO_SD2_TOKEN=env.MODEL3D_RUNNER_TOKEN;
const call=(tool,args)=>new Promise((resolve,reject)=>{const req=http.request({socketPath:'/Users/gouki-youdoo/.sd2-tripo-runner/runnerd.sock',method:'POST',path:'/call'},res=>{let body='';res.on('data',part=>body+=part);res.on('end',()=>{const r=JSON.parse(body);r.ok?resolve(r.data):reject(new Error(r.error));});});req.on('error',reject);req.end(JSON.stringify({tool,args,agent:'model3d-api01-dry-run'}));});
const jobs=new Map();
const {startSd2Source}=await import('../ops/model3d-runner/sd2-source.mjs');
await startSd2Source({
 async enqueue(tool,args,agent,meta){if(args.dry_run!==true)throw new Error('ONLY_DRY_RUN_ALLOWED');if(meta.sd2TaskId!==expected.taskId)throw new Error('UNEXPECTED_LOCAL_TASK');const job=await call(tool,args);const entry={...job,id:job.jobId,sd2TaskId:meta.sd2TaskId};jobs.set(entry.id,entry);return entry;},
 findJob(predicate){return [...jobs.values()].find(predicate);},
 async waitJob(id){const until=Date.now()+260000;for(;;){const job=await call('tripo_get_task',{task_id:id});if(!['queued','running'].includes(job.status))return job;if(Date.now()>until)throw new Error('LOCAL_DRY_RUN_WAIT_TIMEOUT');await new Promise(resolve=>setTimeout(resolve,1500));}},
 tripo:{async getTask(){throw new Error('REAL_GENERATION_FORBIDDEN');},async download(){throw new Error('REAL_GENERATION_FORBIDDEN');}}
});
const until=Date.now()+280000;
for(;;){
 const response=await fetch(`${endpoint}/api/v1/3d/tasks/${expected.taskId}`,{headers:{authorization:`Bearer ${keys.memberKey}`}});const task=await response.json();
 if(task.status==='succeeded'){console.log(JSON.stringify({result:'PASS',source:'MODEL3D-API01 candidate sd2-source.mjs',queue:'existing Mac runnerd shared queue',dryRun:task.dryRun,chargedPoints:task.chargedPoints,refundedPoints:task.refundedPoints,taskId:task.id}));process.exit(0);}
 if(['failed','review_required'].includes(task.status)){console.log(JSON.stringify({result:'FAIL',status:task.status,error:task.error}));process.exit(1);}
 if(Date.now()>until)throw new Error('LOCAL_RUNNER_ACCEPTANCE_TIMEOUT');
 await new Promise(resolve=>setTimeout(resolve,2000));
}
