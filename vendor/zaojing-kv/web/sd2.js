const endpoint='/api/tools/zaojing-kv/'
export const accountId=new URL(location.href).searchParams.get('account')||''
export async function siteApi(route,data={},signal){
 const response=await fetch(endpoint+route,{method:'POST',headers:{'Content-Type':'application/json','X-Zaojing-Account':accountId},body:JSON.stringify(data),signal})
 const value=await response.json()
 if(!response.ok)throw Error(value.error||'操作未完成，请保留当前输入')
 if(value.accountId&&value.accountId!==accountId)throw Error('账号已变化，请重新打开造境 KV')
 return value
}
export let siteStatus=await siteApi('status').catch(error=>{
 document.body.replaceChildren(Object.assign(document.createElement('p'),{role:'alert',textContent:error.message}))
 throw error
})
export function scopedStorage(storage){
 const key=name=>'zaojing:'+accountId+':'+name
 return {getItem:name=>storage.getItem(key(name)),setItem:(name,value)=>storage.setItem(key(name),value),removeItem:name=>storage.removeItem(key(name))}
}
export const localStore=scopedStorage(localStorage),sessionStore=scopedStorage(sessionStorage)
let preferences
try{preferences=JSON.parse(localStore.getItem('generation-settings')||'null')}catch{}
preferences||={}
function writePreferences(){localStore.setItem('generation-settings',JSON.stringify(preferences))}
export const selectedProject=()=>preferences.projectId||''
export function restoreProject(id){if(typeof id==='string'){preferences.projectId=id;writePreferences()}}
export function generationSettings(routeId){
 const route=siteStatus.routes.find(row=>row.id===routeId)
 if(!route)throw Error('原生图模型已不可用，请在页面设置中重新选择')
 const saved=preferences.routes?.[routeId]||{}
 return {model:route.model,channelId:route.channelId,quality:route.quality||'auto',resolution:route.resolution||'1K',aspectRatio:route.aspectRatio||'auto',...saved}
}
export async function pageSettings({modal,$,esc,onApplied}){
 modal('页面设置','<p>生图使用当前账号积分，手动排版和本地导出免费。</p><div id="siteSettingsForm"></div><p id="siteSettingsFeedback" role="status"></p><div class="foot"><button id="siteApply" class="primary">应用</button></div>')
 let chosen=localStore.getItem('kv-engine')||siteStatus.routes[0]?.id||''
 let projectId=preferences.projectId||'',draftRoutes=structuredClone(preferences.routes||{})
 const form=$('siteSettingsForm'),feedback=$('siteSettingsFeedback')
 function options(items,current){
  const values=items.map(item=>typeof item==='string'?item:item.value)
  return items.map(item=>{
   const value=typeof item==='string'?item:item.value,label=typeof item==='string'?({auto:'自动',medium:'中',high:'高',max:'最高'}[item]||item):item.label
   return '<option value="'+esc(value)+'"'+(value===current?' selected':'')+'>'+esc(label)+'</option>'
  }).join('')+(current&&!values.includes(current)?'<option selected value="'+esc(current)+'">'+esc(current)+'（当前不可用）</option>':'')
 }
 function capture(){
  projectId=$('siteProject').value
  draftRoutes[chosen]={quality:$('siteQuality').value,resolution:$('siteResolution').value,aspectRatio:$('siteRatio').value}
 }
 function draw(){
  const projects=siteStatus.projects||[],routes=siteStatus.routes||[],route=routes.find(row=>row.id===chosen)
  const settings={quality:route?.quality||'auto',resolution:route?.resolution||'1K',aspectRatio:route?.aspectRatio||'auto',...draftRoutes[chosen]}
  form.innerHTML='<label>归属项目<select id="siteProject"><option value="">请选择项目</option>'+options(projects.map(p=>({value:p.id,label:p.name})),projectId)+'</select></label><label>模型与线路<div class="row"><select id="siteModel">'+options(routes.map(r=>({value:r.id,label:r.label})),chosen)+(!chosen?'<option value="">暂无可用模型</option>':'')+'</select><button id="siteRefresh" type="button">更新</button></div></label><div class="row"><label>质量<select id="siteQuality">'+options(route?.qualities||[settings.quality],settings.quality)+'</select></label><label>分辨率<select id="siteResolution">'+options(route?.resolutions||[settings.resolution],settings.resolution)+'</select></label><label>比例<select id="siteRatio">'+options(route?.aspectRatios||[settings.aspectRatio],settings.aspectRatio)+'</select></label></div>'
  $('siteModel').onchange=()=>{const next=$('siteModel').value;capture();chosen=next;draw()}
  $('siteRefresh').onclick=async()=>{
   capture();const button=$('siteRefresh');button.disabled=true;feedback.textContent='正在读取当前模型目录…'
   try{siteStatus=await siteApi('status');draw();feedback.textContent='已更新，保留当前选择'}catch(error){feedback.textContent=error.message;button.disabled=false}
  }
  if(!routes.length)feedback.textContent='当前暂无可用模型，手动排版和导出仍可使用'
  else if(!projects.length)feedback.textContent='当前没有可生成的项目，请先在本站创建或取得项目权限'
 }
 draw()
 $('siteApply').onclick=async()=>{
  capture()
  const route=siteStatus.routes.find(row=>row.id===chosen)
  if(!route){feedback.textContent='请选择当前可用的模型';return}
  const saved=draftRoutes[chosen]
  for(const [value,allowed] of [[saved.quality,route.qualities],[saved.resolution,route.resolutions],[saved.aspectRatio,route.aspectRatios]])if(allowed&&!allowed.includes(value)){feedback.textContent='原参数当前不可用，请重新选择';return}
  if(projectId&&!siteStatus.projects.some(project=>project.id===projectId)){feedback.textContent='原项目当前不可用，请重新选择';return}
  preferences.projectId=projectId;preferences.routes=draftRoutes
  writePreferences();localStore.setItem('kv-engine',chosen)
  $('dlg').close();await onApplied(chosen)
 }
}
export function quoteSummary(quote){
 const items=quote.items.filter(item=>item.state==='prepared')
 const first=items[0]
 const route=siteStatus.routes.find(row=>row.model===first.model&&row.channelId===first.channelId)
 const project=siteStatus.projects.find(row=>row.id===first.projectId)
 const refs=first.referenceLabels||[]
 return [
  [project?.name,route?.label||first.model,first.resolution,first.aspectRatio==='auto'?'自动比例':first.aspectRatio,first.quality==='auto'?'自动质量':first.quality].filter(Boolean).join(' · '),
  refs.length?'参考顺序：'+refs.map((v,i)=>(i+1)+'. '+v).join(' → '):'',
  '尚未受理 '+items.length+' 张，预计合计 '+quote.total+' 点。确认后提交这些图片？已有任务继续查询，不计入本次确认。'
 ].filter(Boolean).join('\n')
}
export async function confirmQuote(quote){
 if(quote.stopped||Array.isArray(quote.items)&&!quote.items.some(item=>item.state==='prepared'))return {id:quote.id}
 if(quote.requiresRequote||!quote.inputHash||Date.parse(quote.expiresAt)<=Date.now()){
  if(!confirm('原报价已过期，重新获取尚未受理项的报价？'))return null
  quote=await siteApi('quote',{requestId:quote.id,action:'requote'})
 }
 if(quote.stopped||!quote.items?.some(item=>item.state==='prepared'))return {id:quote.id}
 if(!confirm(quoteSummary(quote)))return null
 return siteApi('jobs',{requestId:quote.id,quoteId:quote.id,inputHash:quote.inputHash,total:quote.total,revision:quote.revision,confirmed:true})
}
export function requestLibrary({target,capacity=1,draftId}){
 const requestId=crypto.randomUUID()
 return new Promise((resolve,reject)=>{
  const receive=event=>{
   if(event.origin!==location.origin||event.source!==parent||event.data?.type!=='sd2:zaojing-kv:picked'||event.data.accountId!==accountId||event.data.requestId!==requestId)return
   window.removeEventListener('message',receive)
   if(event.data.error)reject(Error(event.data.error));else resolve(event.data.references||[])
  }
  window.addEventListener('message',receive)
  parent.postMessage({type:'sd2:zaojing-kv:pick',accountId,requestId,draftId,target,capacity},location.origin)
 })
}
