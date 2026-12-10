import assert from 'node:assert/strict';
import fs from 'node:fs';
const root=process.env.MODEL3D_LOCAL_TEST_ROOT;
if(!root)throw new Error('MODEL3D_LOCAL_TEST_ROOT required');
const env=JSON.parse(fs.readFileSync(root+'/environment.json','utf8'));
if(env.MODEL3D_DRY_RUN_ONLY!=='1'||!env.DATABASE_URL?.includes('model3d-local'))throw new Error('Isolated local dry-run only');
const keys=JSON.parse(fs.readFileSync(root+'/member-keys.json','utf8'));
const input={tool:'tripo_text_to_3d',args:{model_type:'hd',ai_model:'H3.5',prompt:'a small ceramic teapot',texture_quality:'2K'},dryRun:true};
async function api(path:string,body?:unknown,key=keys.memberKey){const res=await fetch('http://127.0.0.1:3337'+path,{method:body?'POST':'GET',headers:{authorization:`Bearer ${key}`,'content-type':'application/json',...(body&&path.endsWith('/tasks')?{'Idempotency-Key':'http-dryrun-'+Date.now()}: {})},body:body?JSON.stringify(body):undefined});return {res,data:await res.json()};}
(async()=>{
 const models=await api('/api/v1/3d/models');assert.equal(models.res.status,200);
 const denied=await api('/api/internal/model3d-runner/claim',{runnerId:'member-denied'});assert.equal(denied.res.status,401);
 const quote=await api('/api/v1/3d/quotes',input);assert.equal(quote.res.status,200);
 const create=await api('/api/v1/3d/tasks',{quoteId:quote.data.quoteId});assert.equal(create.res.status,202);
 const own=await api('/api/v1/3d/tasks/'+create.data.id);assert.equal(own.res.status,200);
 const other=await api('/api/v1/3d/tasks/'+create.data.id,undefined,keys.otherMemberKey);assert.equal(other.res.status,404);
 fs.writeFileSync(root+'/runner-task.json',JSON.stringify({taskId:create.data.id,requestId:create.data.requestId}),{mode:0o600});
 console.log(JSON.stringify({models:'PASS',quote:'PASS',create:'PASS',ownerRead:'PASS',otherMemberRefused:'PASS',memberRunnerRefused:'PASS',taskId:create.data.id,dryRun:true}));
})().catch(error=>{console.error(error);process.exitCode=1;});
