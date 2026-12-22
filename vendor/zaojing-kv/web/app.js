import {mountComposer,greyModel} from './composer.js'
let composer
import {direction as shotDirection,setupDirection} from './direction.js'
import {diagnose,referenceReview} from './critique.js'
import {accountId,siteApi,siteStatus,localStore,sessionStore,pageSettings,generationSettings,selectedProject,restoreProject,confirmQuote,requestLibrary} from './sd2.js'
import {analyze,composition,cutout} from './analyze.js'
import {styleTag,cropPosition,cardRects,ideaGroups,ideaItems,ideaSets,ideaLabels,ideaPrompt,hallGuide,hallSettings,slotState,slots,presets,samples,taglines,artBriefs,sceneFor,loadArtwork,init,canvas,names,uses,group,sizes,dims,styles,render,layout,image,drawFit,boxes} from './art.js'
import {download,output} from './export.js'

const $=id=>document.getElementById(id),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icons={
 sidebar:'M3 4h18v16H3zM9 4v16M5.8 8h.4m-.4 4h.4',
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 clock:'M3 5v5h5M3.5 10a9 9 0 1 1 1.9 8M12 7v5l3.5 2',
 work:'M4 4h16v16H4zM4 9h16M9 9v11',
 folder:'M3 19V5h7l2 3h9v11z',
 screen:'M3 4h18v13H3zM12 17v3M8 20h8',
 framing:'M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5M8 12h8M12 8v8',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 3M12 18h.01',save:'M4 3h13l4 4v14H3V3h1M8 3v6h8V3M7 21v-8h10v8',download:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',upload:'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',plus:'M4 12h16M12 4v16',undo:'M9 5 3 11l6 6M3 11h11q8 0 7 8',redo:'M15 5l6 6-6 6m6-6H10q-8 0-7 8',full:'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',pic:'M3 4h18v16H3zM3 17l5-5 3 3 5-6 5 6M8 8h.1',person:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0',brush:'M9 14 19 3q4-1 2 3l-9 11M3 21q2-1 2-4t4-3q5 1 2 5t-8 2',color:'M20 15Q25 3 12 2Q2 2 2 12t12 10q2-1 1-4t5-3M7 10h.5M11 6h.5M16 9h.5',copy:'M8 8h13v13H8zM4 16H3V3h13v1',refresh:'M21 10A9 9 0 1 0 21 15M21 4v6h-6',spark:'M10 3q0 9 8 10-8 0-8 9 0-9-8-9 8-1 8-10ZM19 2v6m-3-3h6'}
const icon=k=>'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[k]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.icon)))
// crypto.randomUUID is unavailable on HTTP office networks.
function uuid(){
 if(crypto.randomUUID)return crypto.randomUUID()
 const bytes=crypto.getRandomValues(new Uint8Array(16))
 bytes[6]=bytes[6]&15|64;bytes[8]=bytes[8]&63|128
 return Array.from(bytes,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('')
}
const trial=null
const api=siteApi
const dialog=$('dlg')
function modal(heading,html,wide=false){
 dialog.className=wide?'wide':''
 dialog.innerHTML='<div class="row"><h2>'+esc(heading)+'</h2><button id="close" aria-label="关闭">✕</button></div><div id="modalBody">'+html+'</div><p id="error" role="alert"></p>'
 $('close').onclick=()=>dialog.close()
 if(!dialog.open)dialog.showModal()
 dialog.scrollTop=0
}
let timer
function toast(msg){
 if(dialog.open){$('error').textContent=msg;return}
 $('toast').textContent=msg;$('toast').hidden=false;clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,3800)
}
window.addEventListener('unhandledrejection',e=>toast(e.reason.message||'操作失败'))
document.querySelector("main").inert=true
document.querySelector('header').inert=true
await loadArtwork()
const db=await new Promise((ok,no)=>{
 const r=indexedDB.open('zaojing-kv:'+accountId,1)
 r.onupgradeneeded=()=>r.result.createObjectStore('entries',{keyPath:'id'})
 r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('请启用浏览器站点存储'))
}).catch(()=>null)
function browserStore(method,arg){return new Promise((ok,no)=>{
 const tx=db.transaction('entries','readwrite'),r=tx.objectStore('entries')[method](arg)
 tx.oncomplete=()=>ok(r.result);tx.onabort=()=>no(Error('本机存储空间不足，请导出后清理历史'))
})}
// Keep legacy UUID records readable. New full-resolution works sort after template/role IDs.
function browserAll(kind,project=x=>x){
 return new Promise((resolve,reject)=>{
   const rows=[],tx=db.transaction('entries','readonly')
   const scan=tx.objectStore('entries').openCursor(kind==='work'?null:IDBKeyRange.upperBound('work:',true))
   scan.onsuccess=()=>{
     const cursor=scan.result
     if(!cursor)return
     const row=cursor.value
     if(row.kind===kind)rows.push(project(row))
     cursor.continue()
   }
   tx.oncomplete=()=>resolve(rows.sort((a,b)=>b.time-a.time))
   tx.onabort=()=>reject(Error('读取本机记录失败'))
 })
}
let library=null,ready=false,editVersion=0,draftTimer,writingDraft=Promise.resolve()
const editSession=uuid()
const tabKey='zaojing-tab-draft',legacyQuickKey='zaojing-reload'
const quickKey=id=>'zaojing-reload:'+id
let draftId=sessionStore.getItem(tabKey)||'draft:'+uuid()
const layoutWarning=document.createElement('small')
layoutWarning.className='warning'
$('status').before(layoutWarning)
let refreshPreparedQuote=null
function bindDraft(id,revision){
 if(id!==draftId){
  refreshPreparedQuote=null
  $('status').replaceChildren()
 }
 sessionStore.setItem(tabKey,id);draftId=id
 if(Number.isSafeInteger(revision))library?.expectRevision(id,revision)
}
function readQuick(id){
 let row
 try{row=JSON.parse(sessionStore.getItem(quickKey(id))||'null')}catch{}
 if(row?.id===id)return row
 try{row=JSON.parse(sessionStore.getItem(legacyQuickKey)||'null')}catch{}
 return row?.id===id?row:null
}
function clearQuickSnapshot(row){
 const current=readQuick(row.id)
 if(current&&current.time<=row.time&&(current._editSession!==row._editSession||!Number.isSafeInteger(current._editVersion)||current._editVersion<=row._editVersion)){
  sessionStore.removeItem(quickKey(row.id))
  let legacy
  try{legacy=JSON.parse(sessionStore.getItem(legacyQuickKey)||'null')}catch{}
  if(legacy?.id===row.id&&legacy.time<=row.time)sessionStore.removeItem(legacyQuickKey)
 }
}

const persistence=$('persistence')
function savedState(label,state='ok'){
 persistence.dataset.state=state
 persistence.textContent=label
}
function draftRecord(){
 const st=stamp()
 return {id:draftId,time:Date.now(),kind:'draft',source:'自动草稿',st,batch,focus:selected,drafts,
   batchId,showSlots,manual:mode==='layout',title:st.title||st.brief?.slice(0,36)||ideaLabels(st)||compositionTitle(st)}
}
// Persist incoming assets before they appear in an editable draft. A synchronous
// reload snapshot can then reference their existing media keys.
async function prepareAsset(f,max){
 const src=await readPic(f,max)
 if(library)await library.pack({src})
 return src
}
function markEdit(){
 if(!ready||!library)return
 editVersion++;dirty=true;clearTimeout(draftTimer)
 savedState('正在保存','busy')
 draftTimer=setTimeout(flushDraft,300)
}
function flushDraft(){
 clearTimeout(draftTimer)
 if(!library||!dirty)return writingDraft
 const version=editVersion,r=draftRecord()
 sessionStore.setItem(tabKey,r.id)
 r.src=thumb(r.st)
 writingDraft=writingDraft.then(async()=>{
   await library.store('put',r)
   clearQuickSnapshot({...r,_editVersion:version,_editSession:editSession})
   if(version===editVersion&&r.id===draftId){
     dirty=false
     savedState('草稿已保存')
   }
   return true
 }).catch(e=>{
   if(version===editVersion&&r.id===draftId){
     savedState('保存失败 · 重试','error')
     toast('请保留此页并先导出。'+e.message)
   }
   return false
 })
 return writingDraft
}
function quickSave(){
 if(!library||!ready||!dirty)return
 try{
   // Synchronous, small snapshot for a reload during the debounce window.
   const row=library.packNow({...draftRecord(),_revision:library.revision(draftId)??0,_editVersion:editVersion,_editSession:editSession})
   sessionStore.setItem(tabKey,row.id)
   sessionStore.setItem(quickKey(row.id),JSON.stringify(row))
   return true
 }catch{return false}
}
window.addEventListener('pagehide',quickSave)
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&ready&&dirty&&library){quickSave();flushDraft()}
})
window.addEventListener('beforeunload',e=>{
 if(!library||!dirty)return
 const captured=quickSave()
 if(!captured||persistence.dataset.state==='error'){
   e.preventDefault();e.returnValue=true
 }
})
persistence.onclick=()=>persistence.dataset.state==='error'?flushDraft():recent({draftMode:!!library})
const refreshButton=$('refreshStudio')
const refreshKey='zaojing-refresh:'+location.pathname
refreshButton.onclick=async()=>{
 if(!ready||job||refreshButton.disabled)return
 refreshButton.disabled=true
 refreshButton.setAttribute('aria-busy','true')
 const main=document.querySelector('main')
 main.inert=true
 document.querySelector('header').inert=true
 try{
   const response=await fetch(location.pathname,{cache:'no-store',signal:AbortSignal.timeout(6000)})
   if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw Error('工作台暂时无法访问，请检查连接。')
   if(library){
     if(dirty)await flushDraft()
     if(dirty)throw Error('草稿保存失败，已暂停刷新。')
   }else{
     if(!db)throw Error('浏览器存储不可用，请先导出当前画面。')
     await browserStore('put',draftRecord())
     sessionStore.setItem(refreshKey,draftId)
   }
   location.reload()
 }catch(e){
   main.inert=false
   document.querySelector('header').inert=false
   refreshButton.disabled=false
   refreshButton.removeAttribute('aria-busy')
   refreshButton.focus()
   toast(e.name==='TimeoutError'||e instanceof TypeError?'工作台连接失败，已保留当前页面。':e.message)
 }
}
document.addEventListener('keydown',e=>{
 if($('composer').hidden&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'&&!dialog.open){
   e.preventDefault();if(!job)$('save').click()
 }
})
async function migrateLegacy(){
 if(!db)return
 const migrated='zaojing-migrated-v1'
 const ids=new Set(JSON.parse(localStore.getItem(migrated)||'[]'))
 for(const kind of ['work','tpl','role']){
   for(const id of await browserAll(kind,r=>({id:r.id,time:r.time})).then(rows=>rows.map(row=>row.id))){
     if(ids.has(id))continue
     const row=await browserStore('get',id)
     if(!row)continue
     if(row.kind==='work')row.batch??=[]
     await library.store('migrate',row)
     ids.add(id)
     localStore.setItem(migrated,JSON.stringify([...ids]))
   }
 }
}
const store=(method,arg)=>library?library.store(method,arg):browserStore(method,arg)
const activeKey=()=>library?'task:'+draftId:'active'
const all=(kind,project)=>library?library.all(kind,project):browserAll(kind,project)
const put=(kind,data)=>store('put',{id:uuid(),time:Date.now(),kind,...data})
const compositionNotes=[
 '主角居右向前冲出，左侧形成大面积呼吸空间，以对角动势引导视线',
 '主体居中聚拢，环形节奏和层叠景深，底部保留标题区',
 '视觉重心偏左，利用斜向前景和纵深营造对抗感',
 '主体偏右，宽阔远景和引导线构成叙事纵深',
 '主体上中部突出，近景点缀围合，底部留净空',
 '中心对称，前中远三层，框景烘托中央视觉焦点',
 '动态侧向构图，运动轨迹延展到留白处',
 '产品或主体居中，干净的背景与轮廓光强化质感',
 '多人互动群像，中心主体最大，周边错落呼应',
 '主体集中在上方，视线引向下方的活动信息区',
 '横向登录背景，下方预留服务器和按钮，左侧留公告区，禁止绘制 UI',
 '纵向登录背景，视觉焦点偏上，下方简洁，禁止绘制 UI'
]
const aiStart=()=>({...init(),heroes:[],count:'1',title:'',sub:'',autoLayout:true,autoStyle:true})
let s=aiStart(),past=[],future=[],batch=[],selected=-1,showMore=false,job=null,mode='none',dirty=false
const fields='players rating genre lettering title sub cta date selling size brand rx scale brief negative count strength realm notice age'.split(' ')
const copy=x=>structuredClone(x)
const stamp=()=>({...s,siteProjectId:selectedProject(),heroes:[...(s.heroes||[])],refs:s.refs.map(x=>({...x}))})
// Batch references are immutable. Undo restores the strip and working version together.
let batchId='',drafts={},switching=false
const resumeKey='zaojing-last-work'
function snapshot(){
 return {st:stamp(),batch,selected,batchId,drafts,showSlots,manual:mode==='layout',overlay:!$('layoutTools').hidden,screen:$('screen').selectedIndex}
}
function rememberBatch(saved=false){
 try{
   if(batchId)localStore.setItem(resumeKey,JSON.stringify({id:batchId,index:selected,saved}))
   else localStore.removeItem(resumeKey)
 }catch{}
}
function checkpoint(){
 past.push(snapshot());if(past.length>25)past.shift()
 future=[];dirty=true;markEdit();buttons()
}
async function walk(from,to){
 if(!from.length||job||switching)return
 switching=true
 try{
   const step=from.at(-1)
   await loadState(step.st)
   to.push(snapshot());from.pop()
   ;({st:s,batch,selected,batchId,drafts,showSlots}=step)
   if(step.manual!==(mode==='layout'))setMode(step.manual?'layout':preferred)
   $('screen').selectedIndex=step.screen
   $('layoutTools').hidden=!step.overlay
   $('layoutToggle').setAttribute('aria-pressed',String(step.overlay))
   rememberBatch();sync();markEdit()
 }finally{switching=false}
}
async function switchCandidate(i){
 if(job||switching||!batch[i])return
 if(i===selected){showSlots=false;refreshStrip();return}
 switching=true
 try{
   const next=copy(drafts[i]||batch[i].st)
   await loadState(next)
   checkpoint()
   if(selected>=0)drafts={...drafts,[selected]:stamp()}
   selected=i;s=next;showSlots=false
   if(s.role&&mode!=='layout')setMode('layout')
   $('layoutTools').hidden=true;$('layoutToggle').setAttribute('aria-pressed','false')
   rememberBatch();sync();pane('center')
   if(dialog.open&&$('bigPreview'))renderLarge()
 }finally{switching=false}
}
function cycle(step){
 if(batch.length>1)return switchCandidate(selected<0?(step>0?0:batch.length-1):(selected+step+batch.length)%batch.length)
}
function renderLarge(){
 $('bigPreview').replaceChildren(withLayout(preview(s,Math.min(2560,Math.max(...dims(s))),{safe:$('safe').checked}).canvas))
 $('bigNumber').textContent=selected>=0?'方案 '+(selected+1)+' / '+batch.length:'当前画面'
}
function openLarge(){
 modal('画布预览','<div id="bigPreview"></div><div class="bigNav" '+(batch.length<2?'hidden':'')+'><button id="bigPrev">‹　上一张</button><b id="bigNumber"></b><button id="bigNext">下一张　›</button></div>',true)
 $('bigPrev').onclick=()=>cycle(-1);$('bigNext').onclick=()=>cycle(1)
 renderLarge()
}
window.addEventListener('keydown',e=>{
 if(!$('composer').hidden||e.defaultPrevented||job||e.altKey||e.metaKey||e.ctrlKey||e.shiftKey||e.isComposing||!['ArrowLeft','ArrowRight'].includes(e.key))return
 if(e.target.closest('textarea,input,select,[contenteditable],#ideaMenu')||$('ideaMenu').matches(':popover-open'))return
 if(dialog.open&&$('review')){
   const opts=[...$('variants').children],index=opts.findIndex(b=>b.getAttribute('aria-pressed')==='true')
   if(opts.length>1){e.preventDefault();opts[(index+(e.key==='ArrowRight'?1:-1)+opts.length)%opts.length].click()}
   return
 }
 if(dialog.open&&!$('bigPreview')||batch.length<2)return
 e.preventDefault();cycle(e.key==='ArrowRight'?1:-1)
})

function buttons(){$('undo').disabled=!past.length;$('redo').disabled=!future.length}
async function loadState(st){await Promise.all([st.bg,st.role,st.logo].filter(Boolean).map(image));restoreProject(st.siteProjectId)}
const rail=$('toggleLibrary'),desktop=matchMedia('(min-width:951px)')
function setRail(collapsed){
 document.querySelector('main').classList.toggle('wideCanvas',collapsed)
 rail.setAttribute('aria-expanded',String(!collapsed))
 rail.title=collapsed?'展开模板与素材栏':'收起模板与素材栏'
 rail.setAttribute('aria-label',rail.title)
}
rail.onclick=()=>setRail(rail.getAttribute('aria-expanded')==='true')
desktop.addEventListener('change',()=>setRail(false))
function pane(id){if(id==='left')setRail(false);document.querySelector('main').dataset.pane=id;document.querySelectorAll('button[data-pane]').forEach(b=>b.classList.toggle('active',b.dataset.pane===id))}
document.querySelectorAll('button[data-pane]').forEach(b=>b.onclick=()=>pane(b.dataset.pane))
$('create').onclick=()=>pane('center')
function preview(st=s,max=1200,opts={}){
 let [w,h]=dims(st),k=max/Math.max(w,h)
 return render(st,Math.round(w*k),Math.round(h*k),opts)
}
// Preview guides live only on a display canvas. They are excluded from render(), history and files.
const cardCache=new Map()
function cardPreview(state,width,staticCard){
 if(!staticCard)return preview(state,width).canvas
 const key=state.tpl+'-'+width
 if(!cardCache.has(key)){
   if(cardCache.size>=30)cardCache.delete(cardCache.keys().next().value)
   cardCache.set(key,preview(state,width).canvas)
 }
 return cardCache.get(key)
}
let focusPosition=.50
function withLayout(a,st=s,force=false){
 if(!force&&$('layoutTools').hidden)return a
 const c=a.getContext('2d'),w=a.width,h=a.height,unit=Math.min(w,h)
 function box(x,y,dx,dy,text,stroke,fill,r=.01){
  x*=w;y*=h;dx*=w;dy*=h
  c.beginPath();c.roundRect(x,y,dx,dy,unit*r)
  c.fillStyle=fill;c.fill();c.strokeStyle=stroke;c.lineWidth=unit*.0026;c.stroke()
  if(!text)return
  c.fillStyle='#fff';c.textAlign='center';c.textBaseline='middle';c.font='600 '+unit*.029+'px Microsoft YaHei,sans-serif'
  c.shadowColor='#141a21';c.shadowBlur=5
  c.fillText(text,x+dx/2,y+dy/2,dx*.92);c.shadowBlur=0
 }
 c.save()
 const ink='#102234a8',line='#ffffffb0'
 const title=st.title||'游戏名称'
 if(!force&&$('screen').selectedIndex===1){
   box(0,.8,1,.2,'','transparent','#0d0c18f2',0)
   box(.046,.846,.34,.10,title,'transparent','transparent')
   box(.79,.848,.16,.1,'开始游戏','transparent','#7851ef',.045)
   box(.875,.59,.098,.18,'扫码区','#fff',ink)
   box(.04,.04,.14,.09,'标识区',line,ink)
   c.restore();return a
 }
 const shade=c.createLinearGradient(0,0,0,h)
 for(const [p,alpha] of [[0,'bf'],[.4,'00'],[.54,'00'],[1,'fa']])shade.addColorStop(p,'#0b1030'+alpha)
 if(!st.hall){c.fillStyle=shade;c.fillRect(0,0,w,h)}
 c.fillStyle='white';c.textAlign='left';c.font='bold '+unit*.025+'px Microsoft YaHei'
 c.fillText('最近玩过',w*.035,h*.072);c.fillText('09:32',w*.877,h*.072)
 c.font='bold '+unit*.049+'px Microsoft YaHei';c.fillText(title,w*.035,h*.155,w*.42)
 c.font='600 '+unit*.023+'px Microsoft YaHei';c.fillText([st.players,st.rating,st.genre].filter(Boolean).join('     '),w*.035,h*.211,w*.4)
 for(const {i,x,y,w:b,h:d} of cardRects(w,h,force ? .54 : focusPosition)){
   c.save()
   c.beginPath();c.roundRect(x,y,b,d,b*.12)
   if(!i){c.shadowColor='#0c081cc4';c.shadowBlur=b*.15;c.strokeStyle='#fff';c.lineWidth=w*.008;c.stroke();c.shadowBlur=0}
   c.clip()
   const demo=i?template(init(),(i+12+st.tpl)%12):st
   const card=slotState(demo,1)
   if(!i&&st.hall)card.temp=null
   c.drawImage(cardPreview(card,Math.min(410,Math.max(95,Math.round(b*1.6))),i!==0),x,y,b,d)
   c.restore()
 }
 c.restore()
 return a
}
function setLayout(active){
 $('layoutTools').hidden=!active
 $('layoutToggle').setAttribute('aria-pressed',String(active))
 draw()
}
$('layoutToggle').onclick=()=>setLayout($('layoutTools').hidden)
$('screen').onchange=draw
$('exitLayout').onclick=()=>setLayout(false)
for(const b of document.querySelectorAll('#layoutTools [data-focus]'))b.onclick=()=>{
 focusPosition=Number(b.dataset.focus)
 for(const item of document.querySelectorAll('#layoutTools [data-focus]'))item.setAttribute('aria-pressed',String(item===b))
 draw()
}
$('help').onclick=()=>modal('造境 KV · 使用说明','<h3>找回作品</h3><p>顶部「我的作品」打开原始图片。历史记录可切换作品与草稿。编辑自动保存，按 Ctrl + S 另存独立版本。选中一张候选后，用方向键左右切换。</p><h3>素材画风</h3><p>优先跟随主角。无主角时，优先用标为「画风」的参考图。也可以锁定 2D 或 3D。</p><h3>连接自己的账号</h3><p>在顶部「账号连接」保存密钥或完成授权，测试后点击「选择生图引擎」，选模型并应用。造境使用独立配置，不读取其他工具的账号。</p><h3>1　输入主题或选择人物</h3><p>直接选择灵感标签、套用灵感组合，或输入主题、上传角色。点击已选数量可查看会提交的画面要求。一张图对应一位角色，点击头像可设为主角。设定细节、画风与意向图从「意向参考」单独上传。</p><h3>2　选构图，一键生成</h3><p>默认让 AI 自动构图。也可选大厅背景等模板，或识别海报存为我的模板。模板仅提供构图规则。生成时会向选定引擎发送主题与所选图片，每张单独请求，请确认有权使用。画布示例不会自动提交。</p><h3>3　选稿与导出</h3><p>可重绘、扩图或切到手动排版微调。上机预览中的选项卡不会写入大厅背景。导出前检查裁切、商用授权与文字。</p><h3>4　回看作品</h3><p>点顶部「历史记录」，再点封面切换同批方案、查看主题和参考。仅「复用」或「恢复到画布」会替换当前画面。清除本站数据前请下载重要作品。</p><div class="foot"><button id="backToArt" class="primary">回到创作</button></div>')||($('backToArt').onclick=()=>dialog.close())

let liveFrame,settleTimer,sliding=false
function queueCanvas(drag=false){
 sliding=drag
 if(!liveFrame)liveFrame=requestAnimationFrame(()=>{liveFrame=0;draw()})
 clearTimeout(settleTimer)
 settleTimer=setTimeout(finishCanvas,175)
}
function finishCanvas(){
 clearTimeout(settleTimer);settleTimer=0
 if(liveFrame||sliding){sliding=false;draw()}
 if(showSlots||!batch.length)refreshStrip()
}
function draw(){
 if(liveFrame){cancelAnimationFrame(liveFrame);liveFrame=0}
 syncDirection();inspectArt.hidden=mode==='layout'||!s.bg
 const showing=!$('layoutTools').hidden
 for(const id of ['onlyArt','cardView']){
   const active=id==='cardView'?showing:!showing
   $(id).classList.toggle('active',active);$(id).setAttribute('aria-pressed',String(active))
 }
 $('layoutToggle').textContent=s.hall&&showing?'看纯底图':'上机预览'
 if(s.hall){
    for(const [key,label] of [['hallLift','liftValue'],['hallFade','fadeValue'],['hallDepth','depthValue'],['hallTint','tintValue']]){
      $(label).value=key==='hallTint'?s[key]:s[key]+'%'
    }
 }
 for(const b of document.querySelectorAll('[data-focus]'))b.hidden=$('screen').selectedIndex!==0
 const match=sceneFor(s)
 $('reuseHint').textContent=!(s.temp||s.role)?'':mode!=='layout'?'已使用构图区域，原海报不会随构图发送。':s.bg?'保留上传的背景，按文字重绘需切换 AI 通道。':(match<0?'可输入运动、派对、探险或节庆。':'本地匹配「'+['雪山','烈焰','赛博','森林','运动','派对','探险','节庆'][match]+'」。')+'自由绘制需 AI 通道。'
 const [w,h]=dims(s),a=$('board'),o=preview(s,sliding?840:1440,{safe:$('safe').checked})
 a.width=o.canvas.width;a.height=o.canvas.height;a.getContext('2d').drawImage(w/h<1.5||w/h>1.9?o.canvas:withLayout(o.canvas),0,0)
 $('layoutToggle').disabled=w/h<1.5||w/h>1.9
 if($('layoutToggle').disabled){$('layoutTools').hidden=true;$('layoutToggle').setAttribute('aria-pressed','false')}
 $('layoutToggle').title=$('layoutToggle').disabled?'请切换至 16:9 横版':'模拟主机遮挡，导出不包含界面'
 $('canvasTitle').textContent=s.hall?'大厅背景 · 无字　'+w+' × '+h:(s.temp?(s.temp.saved?'我的模板 · ':'临时 · ')+s.temp.name:names[s.tpl])+'　'+w+' × '+h
 if(mode!=='layout'){
   const description=s.hall?'大厅背景':s.temp?s.temp.name:s.autoLayout?'智能构图':names[s.tpl]
   $('canvasTitle').textContent=(s.generated?'AI 成图':s.bg?'背景参考':'构图示例')+' · '+description+'　'+w+' × '+h
 }
 $('canvasTitle').title=o.warning||'点击微调构图区域'
 layoutWarning.textContent=o.warning||''
 layoutWarning.hidden=!o.warning
 refreshPreparedQuote?.()
}
function thumb(st){return preview(st,360).canvas.toDataURL('image/jpeg',.86)}
let showSlots=true
$('slotsTab').onclick=()=>{showSlots=true;refreshStrip()}
$('batchTab').onclick=()=>{if(!batch.length)return recent();showSlots=false;refreshStrip()}
$('prevCandidate').onclick=()=>cycle(-1)
$('nextCandidate').onclick=()=>cycle(1)
function setupTabs(parent,buttons,panels,label){
 parent.setAttribute('role','tablist')
 parent.setAttribute('aria-label',label)
 buttons.forEach((b,i)=>{
   b.setAttribute('role','tab');b.setAttribute('aria-controls',panels[i].id)
   panels[i].setAttribute('role','tabpanel')
   b.addEventListener('keydown',ev=>{
     const n={ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1}[ev.key]
     if(n===undefined)return
     ev.preventDefault();buttons[n].focus();buttons[n].click()
   })
 })
 return index=>buttons.forEach((b,i)=>{
   b.setAttribute('aria-selected',String(i===index));b.tabIndex=i===index?0:-1
   if(i===index)panels[i].setAttribute('aria-labelledby',b.id)
 })
}
const sourceTab=setupTabs($('tplTab').parentElement,[$('tplTab'),$('assetTab')],[$('templates'),$('assets')],'选择素材')
sourceTab(0)
const modeTab=setupTabs($('workMode'),[$('aiTab'),$('manualTab')],[$('controls'),$('controls')],'创作方式')
const resultTab=setupTabs($('previewTabs'),[$('slotsTab'),$('batchTab')],[$('strip'),$('strip')],'预览内容')
function refreshStrip(){
 if(!batch.length)showSlots=true
 $('batchTab').firstChild.nodeValue=batch.length?'候选方案 ':'找回候选'
 $('batchTab').title=batch.length?'查看生成的候选图':'从历史记录找回以前生成的方案'
 $('prevCandidate').hidden=$('nextCandidate').hidden=batch.length<2
 $('total').textContent=batch.length?batch.length+' 张':''
 $('candidateNumber').textContent=batch.length>1&&selected>=0?(selected+1)+' / '+batch.length:''
 $('candidateNumber').hidden=!$('candidateNumber').textContent
 $('slotsTab').classList.toggle('current',showSlots)
 $('batchTab').classList.toggle('current',!showSlots)
 $('compare').hidden=$('refresh').hidden=showSlots
 $('suite').hidden=!showSlots
 $('compare').disabled=batch.length<2
 resultTab(showSlots?0:1)
 const strip=$('strip'),last=[...strip.children].indexOf(document.activeElement)
 const reuse=showSlots&&strip.classList.contains('slots')&&strip.children.length===slots.length
 if(!reuse)strip.replaceChildren()
 strip.classList.toggle('slots',showSlots)
 if(showSlots){
    slots.forEach(([label,w,h],i)=>{
      const st=slotState(s,i),b=reuse?strip.children[i]:document.createElement('button')
      b.title=label+' · '+w+' × '+h+(i===3?' · 无字底图':'')
      b.className=s.hall?i===3?'slotOn':'':i!==3&&dims(s).join()===[w,h].join()?'slotOn':''
      b.setAttribute('aria-pressed',String(!!b.className))
      if(!reuse)b.innerHTML='<div></div><strong>'+label+'</strong><small>'+w+' × '+h+'</small>'
      b.firstChild.replaceChildren(preview(st,320).canvas)
      b.onclick=()=>{
        checkpoint();s=slotState(s,i)
        if(s.hall)$('screen').selectedIndex=0
        $('layoutTools').hidden=!s.hall;$('layoutToggle').setAttribute('aria-pressed',String(s.hall))
        sync();pane('center')
      }
      if(!reuse)strip.append(b)
    })
    return
 }
 const items=batch
 items.forEach((r,i)=>{
   const b=document.createElement('button');b.className=selected===i?'chosen':''
   b.innerHTML='<img alt="方案 '+(i+1)+'"><span>'+(batch.length?'方案 ':'示例 ')+(i+1)+'</span>';b.firstChild.src=r.src
   if(r.st?.generation?.name){b.title=r.st.generation.name;b.lastChild.textContent+=' · '+b.title}
   b.setAttribute('aria-pressed',String(selected===i))
   b.onclick=()=>switchCandidate(i)
   $('strip').append(b)
 })
 if(last>=0)strip.children[last]?.focus({preventScroll:true})
}
function template(st,n){
 
 if(!st.comboEdited&&st.title===samples[st.tpl])st.title=samples[n]
 if(!st.comboEdited&&(st.sub&&st.sub===taglines[st.tpl]||!st.sub&&!taglines[st.tpl]&&st.title===samples[n]))st.sub=taglines[n]
 const genres=['体感运动','音乐节奏','体感足球','户外探险','节庆活动','节庆活动','体感网球','外设新品','亲子互动','限时活动','乐园冒险','太空探索']
 if(st.genre===genres[st.tpl])st.genre=genres[n]
 st.edition=3;st.lettering??='pop';st.style=presets[n];st.theme=0
 st.tpl=n;st.temp=null;st.rx=[70,50,31,76,50,50,33,50,72,50,65,50][n]
 return st
}
function wireframe(st){
 const [w,h]=dims(st),k=370/Math.max(w,h),a=canvas(Math.round(w*k),Math.round(h*k)),c=a.getContext('2d')
 c.fillStyle='#182134';c.fillRect(0,0,a.width,a.height)
 layout(st).forEach(([x,y,b,d],i)=>{
   const X=x*a.width/100,Y=y*a.height/100,B=b*a.width/100,D=d*a.height/100
   c.fillStyle=['#417880','#e9effb','#eb8558','#97aacc'][i]||'transparent'
   if(i===4){c.strokeStyle='#ffffff70';c.setLineDash([5,4]);c.strokeRect(X,Y,B,D);return}
   if(i===1){c.fillRect(X,Y,B,D*.55);c.fillRect(X,Y+D*.77,B*.65,D*.15);return}
   c.beginPath();c.roundRect(X,Y,B,D,4);c.fill()
   if(!i){
    c.fillStyle='#96c8c9';c.beginPath();c.arc(X+B/2,Y+D*.28,Math.min(B,D)*.17,0,Math.PI*2);c.fill()
    c.beginPath();c.roundRect(X+B*.17,Y+D*.51,B*.66,D*.48,[B*.3,B*.3,1,1]);c.fill()
   }
 })
 if(st.hall)hallGuide(c,a.width,a.height,st)
 return a.toDataURL()
}
function templateRecord(temp,ratio,hall=s.hall,settings=s){
 const st={hall:!!hall,...hallSettings(settings),rx:Number(s.rx??70),edition:s.edition,lettering:s.lettering,tpl:s.tpl,size:s.size,custom:ratio,style:s.style,theme:s.theme,scale:92,temp:{...copy(temp),hallLayout:!!hall,saved:true}}
 if(settings===s&&s.direction){const {batch,...shot}=s.direction;st.direction=copy(shot)}
 return {st,name:st.temp.name,src:wireframe(st)}
}
let revision=0,structure=true
$('structure').textContent='看效果'
$('structure').setAttribute('aria-pressed','true')
$('structure').onclick=()=>{
 structure=!structure
 $('structure').textContent=structure?'看效果':'看构图'
 $('structure').setAttribute('aria-pressed',String(structure))
 gallery()
}
async function gallery(){
 const filter=$('filter').selectedIndex,box=$('gallery'),seq=++revision,[w,h]=dims(s)
 const key=[filter,w<h,w===h,structure].join('/')
 if(filter!==5&&box.dataset.key===key){
   for(const b of box.children)b.setAttribute('aria-pressed',String(b.id==='hallTemplate'?!!s.hall&&!s.temp?.saved:!s.hall&&!s.temp&&+b.dataset.tpl===s.tpl&&(mode==='layout'||!s.autoLayout)))
   return
 }
 const focused=box.contains(document.activeElement)?document.activeElement.closest('.personal')?.dataset.id:null
 box.dataset.key=key
 box.replaceChildren();box.classList.toggle('tall',w<h)
 $('builtIn').classList.toggle('active',filter!==5);$('mine').classList.toggle('active',filter===5)
 $('structure').hidden=$('filter').hidden=filter===5
 $('tplCount').textContent=''
 if(filter===5){
    const saved=await all('tpl')
    if(seq!==revision)return
    $('tplCount').textContent=saved.length+' 个构图 · '+(library?'本机作品库':'当前浏览器')
    if(!saved.length)box.innerHTML='<p style="grid-column:1/-1">拖入海报识别构图，或在画布下方点「存为模板」。</p>'
    saved.forEach(r=>{
      const d=document.createElement('div');d.className='personal';d.dataset.id=r.id
      d.innerHTML='<button class="tpl"><img>'+esc(r.name)+'</button><small>'+dims(r.st).join(' × ')+'</small><div class="row"><button>重命名</button><button>删除</button></div>'
      const [use,rename,del]=d.querySelectorAll('button')
      use.title=r.name+' · '+composition(layout(r.st))
      use.setAttribute('aria-pressed',String(s.temp?.id===r.id))
      d.querySelector('img').src=r.src
      use.onclick=()=>{checkpoint();Object.assign(s,copy(r.st),hallSettings(r.st));s.temp.id=r.id;sync();pane('center');toast('已套用构图，上传人物或输入主题即可生成')}
      rename.onclick=async()=>{const name=prompt('模板名称',r.name)?.trim().slice(0,50);if(name){r.name=r.st.temp.name=name;await store('put',r);if(s.temp?.id===r.id){s.temp.name=name;draw()}gallery()}}
      del.onclick=async()=>{if(confirm('删除此个人模板？')){await store('delete',r.id);if(s.temp?.id===r.id){s.temp={...s.temp,id:null,saved:false};draw()}gallery()}}
      box.append(d);if(focused===r.id)use.focus({preventScroll:true})
    });return
 }
 const vertical=w<h
 names.forEach((name,n)=>{
    if(filter&&filter!==group(n)+1)return
    const a=document.createElement('button');a.className='tpl';a.dataset.tpl=n;a.setAttribute('aria-pressed',String(!s.hall&&!s.temp&&n===s.tpl&&(mode==='layout'||!s.autoLayout)))
    const st=template(init(),n)
    st.size=vertical?1:w===h?2:0
    const [W,H]=dims(st),k=340/Math.max(W,H)
    if(structure){
      const guide=greyModel(st)
      const label=composition(layout(st)).split(' · ').pop()
      a.append(guide,label)
    }else a.append(render(st,Math.round(W*k),Math.round(H*k)).canvas,name)
    a.title=name+' · '+composition(layout(st))
    a.onclick=()=>{checkpoint();choose(n,false);pane('center')}
    box.append(a)
    if(n===0){
       const hall=document.createElement('button'),demo=slotState(init(),3)
       hall.id='hallTemplate';hall.className='tpl'
       hall.setAttribute('aria-pressed',String(!!s.hall&&!s.temp?.saved))
       hall.title='中上部聚焦 · 前景自然延伸 · 选项卡仅预览'
       if(structure){
         const guide=greyModel(demo)
         hall.append(guide,'上图下卡')
       }else{
         const sample=preview(demo,340).canvas
         hall.append(withLayout(sample,demo,true),'大厅背景')
       }
       hall.onclick=()=>{
         checkpoint()
         s=slotState(s,3);s.temp=null
         $('screen').selectedIndex=0
         showSlots=!batch.length
         setLayout(true);sync();pane('center')
       }
       box.append(hall)
    }
 })
 $('tplCount').textContent=box.children.length+' 款构图'
}
$('mine').onclick=()=>{$('filter').selectedIndex=5;gallery()}
$('builtIn').onclick=()=>{$('filter').selectedIndex=0;gallery()}
function direction(){
 const [w,h]=dims(s),idx=w>h?0:w<h?1:2
 const gcd=(a,b)=>b?gcd(b,a%b):a,g=gcd(w,h)
 $('aspect').textContent=w/g+' : '+h/g
 for(const b of $('directions').children){b.classList.toggle('active',+b.dataset.size===idx);b.setAttribute('aria-pressed',String(+b.dataset.size===idx))}
}
for(const b of $('directions').children)b.onclick=()=>{
 checkpoint();if(s.hall)setLayout(false);s.hall=!!s.hall&&+b.dataset.size===0;s.size=+b.dataset.size;s.custom=null
 if(!s.hall&&!s.temp&&group(s.tpl)===3)template(s,s.size===1?11:10)
 sync()
}
function choose(n,changeSize){
 if(changeSize&&n===10&&dims(s)[1]>dims(s)[0])n=11
 if(s.hall){s.hall=false;s.size=0;s.custom=null;setLayout(false)}
 s.autoLayout=false;template(s,n);if(n===11||n===10){s.size=n===11?1:0;s.custom=null}
 sync()
}
$('smartStyle').onclick=()=>{checkpoint();s.autoStyle=true;styleUI()}
$('smartLayout').onclick=()=>{
 checkpoint();s.autoLayout=true;s.temp=null;s.hall=false;setLayout(false);sync()
}
function inputPictures(st,editing=false){
 if(editing)return st.refs.slice(0,8)
 const pics=(st.heroes||[]).map((src,i)=>({src,type:i?'指定角色 '+(i+1):'指定主角色 1'}))
 pics.push(...st.refs)
 if(st.bg&&!st.generated&&!pics.some(p=>p.src===st.bg))pics.push({type:'背景参考',src:st.bg})
 return pics
}
function styleSource(types){
 for(const kind of ['待修改','指定主角色','画风','角色','意向','场景','背景参考','细节']){
   const i=types.findIndex(t=>t.startsWith(kind))
   if(i!==-1)return i
 }
 return -1
}
const transfer=(st,types)=>st.medium==='preset'&&!!styleTag(st)&&!types.some(t=>t.startsWith('待修改'))
function mediumUI(){
 const pics=inputPictures(s),i=styleSource(pics.map(p=>p.type))
 const show=mode!=='layout'&&i>=0
 const tag=mode!=='layout'&&styleTag(s)
 $('styleTransfer').hidden=!tag
 $('styleHeading').textContent=tag?'环境氛围':'美术风格'
 $('mediumPanel').hidden=$('styleNote').hidden=!show
 if(show){
    $('mediumThumb').src=pics[i].src
    $('medium').value=s.medium||'auto'
    $('mediumLabel').textContent='画风基准 · '+(s.heroes?.length?'主角':pics[i].type+'图 '+(i+1))
    $('mediumInfo').textContent=s.medium==='3d'?'保留体积、材质与光影':s.medium==='2d'?'保留线条、笔触与上色':'保留原图的 2D / 3D 画风'
    $('styleNote').textContent='下方选项只调整环境和氛围，不改变素材的表现方式。'
 }
 if(show&&tag){
   const change=s.medium==='preset'
   $('mediumLabel').textContent=change?'转绘 · '+tag.label:'保留素材画风'
   $('mediumInfo').textContent=change?'保留身份，重绘比例和质感':'标签仅影响氛围。可选「按标签转绘」'
   $('styleNote').textContent=change?'按「'+tag.label+'」转绘，保留角色身份与服装。':'素材画风优先，保留原有比例和质感。'
 }
 $('smartStyle').textContent=tag?'自动':show?'跟随素材':'智能匹配'
 for(const button of $('styles').children)button.hidden=button.dataset.visible==='false'||(show||tag)&&['二次元','写实','卡通'].includes(button.textContent)
}
$('medium').onchange=()=>{checkpoint();s.medium=$('medium').value;mediumUI();syncDirection()}
function mediumGuide(st,types){
 const i=styleSource(types)
 if(i<0)return ''
 if(transfer(st,types))return '按所选美术风格重新绘制全部场景和角色，允许改变原有媒介及头身比例。保留输入角色的身份特征与服装配色。'
 const three='3D 立体渲染，延续原图建模比例、真实体积、曲面转折、材质粗糙度、接触阴影与环境反光，禁止降维为平涂插画或描边漫画'
 const two='2D 绘制，保留原线条粗细、轮廓、笔触、色块分区与原有明暗层级，禁止改成三维建模、塑胶质感或写实渲染'
 const lock=st.medium==='3d'?three:st.medium==='2d'?two:
   '先观察基准图的造型和渲染方式。若为立体素材，继续使用'+three+'。若为二维素材，继续使用'+two+'。若为混合媒介、照片或像素画，保持其原有表现方式与质感，不擅自转绘'
 return '【画风一致性优先】以图'+(i+1)+'（'+types[i]+'）为唯一画风基准。'+lock+'。角色、物件、场景和特效使用同一套视觉语言，局部编辑与原图无缝一致。其它参考图、模板、主题和标签只影响其对应内容，不改变上述渲染方式。角色重新演绎也必须保持画风。交付前检查是否发生 2D 与 3D 互转，若有则纠正。'
}
function artDirection(st,types){
 const lock=mediumGuide(st,types)
 if(!lock&&!styleTag(st))return st.autoStyle?'按主题和素材智能选择画风。':[styles[st.style],artBriefs[st.style-8]].filter(Boolean).join(' · ')
 const moods=['东方意境','','','未来科技','','暗调戏剧','温暖柔和','霓虹都市','明快的运动场氛围','欢快节奏和舞台灯光','自然探险氛围','温馨的节庆气氛']
 return [lock,!st.autoStyle&&moods[st.style]?'环境氛围：'+moods[st.style]:''].filter(Boolean).join('\n')
}
function styleUI(){
 $('smartStyle').classList.toggle('active',!!s.autoStyle)
 const previousStyles=[...$('styles').children]
 ;[8,9,10,11,0,1,2,3,4,5,6,7].forEach(i=>{
   const name=styles[i]
   const show=showMore||i>=8||i===s.style
   const b=previousStyles.find(el=>+el.dataset.style===i)||document.createElement('button')
   const active=(mode==='layout'||!s.autoStyle)&&s.style===i
   b.className=active?'active':'';b.setAttribute('aria-pressed',String(active))
   b.dataset.visible=String(show);b.hidden=!show
   if(b.isConnected)return
   b.dataset.style=i;b.textContent=name
   if(i>=8){
     const pic=document.createElement('i')
     pic.style.backgroundPosition=(i%2?'100%':'0')+' '+(i>9?'100%':'0')
     b.prepend(pic);b.title=artBriefs[i-8]
   }
   b.onclick=()=>{checkpoint();s.autoStyle=false;s.style=i;s.edition=3;s.theme=0;styleUI();draw();if(showSlots||!batch.length)refreshStrip()};$('styles').append(b)
 })
 $('moreStyles').textContent=showMore?'收起':'更多'
 mediumUI()
}
$('onlyArt').onclick=()=>setLayout(false)
$('cardView').onclick=()=>{$('screen').selectedIndex=0;setLayout(true)}
function updateHallFinish(st,blend){
 if(hallSettings(st).hallBlend==='classic'&&st.hallDepth===94&&blend!=='classic')st.hallDepth=78
 st.hallBlend=blend
 return st
}
$('hallBlend').onchange=()=>{
 checkpoint()
 updateHallFinish(s,$('hallBlend').value)
 sync()
}
$('hallRepair').onclick=()=>{$('paint').click();$('maskHall')?.click()}
$('hallReset').onclick=()=>{checkpoint();Object.assign(s,hallSettings());sync()}
for(const key of ['hallLift','hallFade','hallDepth','hallTint']){
 const el=$(key)
 el.oninput=()=>{
   if(!el.dataset.started){checkpoint();el.dataset.started='1'}else markEdit()
   s[key]=key==='hallTint'?el.value:+el.value
   queueCanvas(true)
 }
 el.onchange=el.onblur=()=>{el.dataset.started='';if(settleTimer)finishCanvas()}
}
$('goTemplates').onclick=()=>{assets(false);pane('left');$('left').scrollTop=0}
$('layoutChoice').onchange=()=>{
 const key=$('layoutChoice').value
 if(key==='auto')return $('smartLayout').click()
 if(key==='temp')return
 checkpoint()
 if(key==='hall'){s=slotState(s,3);s.temp=null;$('screen').selectedIndex=0;setLayout(false);sync()}
 else{choose(+key,false)}
}
// The picker mutates only a new array of labels; snapshots and past candidates stay intact.
function setupIdeas(){
 const menu=$('ideaMenu'),list=$('ideaList'),find=$('ideaFind'),help=$('ideaDescription')
 const sets=$('ideaSets'),inspect=$('ideaInspect'),clear=$('ideaClear')
 const topics=ideaGroups.find(g=>g.name==='题材'),section=$('topicSection')
 const looks=ideaGroups.find(g=>g.name==='美术风格')
 function sections(g){
   section.replaceChildren(new Option('全部'+g.name+' · '+g.items.length,''))
   section.setAttribute('aria-label','筛选'+g.name+'分类')
   for(const name of new Set(g.items.map(i=>i.section))){
     section.add(new Option(name+' · '+g.items.filter(i=>i.section===name).length,name))
   }
 }
 sections(topics)
 const normalize=v=>v.toLowerCase().replace(/[\s·-]/g,'')
 const matches=(i,q)=>[i.label,i.name,i.detail,i.aliases].some(v=>normalize(v).includes(q))||normalize(i.section)===q
 const searchable=new Map(ideaGroups.flatMap(g=>g.items.map(i=>[i.label,i])))
 const buttons=ideaGroups.map(g=>{
   const b=document.createElement('button')
   b.dataset.category=g.name;b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','ideaMenu')
   b.onclick=()=>open(b,g)
   $('ideaGroups').append(b)
   return b
 })
 let anchor,current
 const picked=()=>ideaItems(s)
 const isOpen=()=>menu.matches(':popover-open')
 function syncTags(){
   const chosen=picked()
   buttons.forEach((b,i)=>{
     const g=ideaGroups[i],items=chosen.filter(item=>item.name===g.name)
     const value=items.map(item=>item.label).join('、')
     b.title=value?g.name+' · '+value:'选择'+g.name
     b.setAttribute('aria-label',b.title)
     b.classList.toggle('tagOn',!!value)
     b.innerHTML='<span>'+esc(items.length>1?g.name+' × '+items.length:value||g.name)+'</span>'
   })
   const look=buttons[ideaGroups.indexOf(looks)]
   look.insertAdjacentHTML('afterbegin',icon('color'))
   if(!styleTag(s))look.insertAdjacentHTML('beforeend','<small>'+looks.items.length+' 款</small>')
   clear.hidden=inspect.hidden=!chosen.length
   inspect.textContent='已选 '+chosen.length+' 项　查看生成要求 ›'
 }
 function update(labels){
   checkpoint()
   s.ideas=labels
   if(!styleTag(s)&&s.medium==='preset')s.medium='auto'
   syncTags();syncDirection();mediumUI()
 }
 function position(){
   if(!isOpen())return
   const r=anchor.getBoundingClientRect(),edge=10,H=window.visualViewport?.height||innerHeight,offset=window.visualViewport?.offsetTop||0
   const below=H+offset-r.bottom-8,above=r.top-offset-8
   const room=Math.max(above,below)
   const overlay=room<260
   menu.style.maxHeight=Math.max(120,Math.min(460,(overlay?H:room)-edge*2))+'px'
   menu.style.left=Math.max(edge,Math.min(innerWidth-edge-menu.offsetWidth,$('ideaPanel').getBoundingClientRect().right-menu.offsetWidth))+'px'
   menu.style.top=Math.max(offset+edge,Math.min(offset+H-edge-menu.offsetHeight,overlay?offset+(H-menu.offsetHeight)/2:below>=above?r.bottom+6:r.top-6-menu.offsetHeight))+'px'
 }
 function close(){
   if(isOpen())menu.hidePopover()
   if(anchor&&!anchor.hidden)anchor.focus({preventScroll:true})
 }
 function chooseItem(g,item){
   const tags=picked(),same=tags.filter(x=>x.name===g.name)
   const remove=tags.some(x=>x.label===item.label)
   if(!remove&&g.limit>1&&same.length>=g.limit){
     help.textContent='最多选 '+g.limit+' 个'+g.name+'，再点已选项可移除。';return
   }
   const next=tags.filter(x=>x.label!==item.label&&(g.limit>1||x.name!==g.name))
   if(!remove)next.push(item)
   update(next.map(x=>x.label))
   if(g.limit===1&&!find.value.trim())return close()
   const top=list.scrollTop
   fill()
   list.scrollTop=top
   ;[...list.querySelectorAll('button')].find(b=>b.dataset.tag===item.label)?.focus({preventScroll:true})
 }
 function fill(){
   const combo=anchor===sets,preview=anchor===inspect
   const q=normalize(find.value),items=picked()
   const browsing=(current===topics||current===looks)&&!q
   section.hidden=!browsing
   $('ideaHint').hidden=browsing
   list.replaceChildren();list.scrollTop=0
   list.className=preview?'instructions':combo?'recipes':'options'
   $('ideaTitle').textContent=preview?'生成要求':combo?'灵感组合':q?'搜索全部标签':current.name
   $('ideaHint').textContent=preview?items.length+' 项':combo?'替换标签，保留输入内容':q?'跨分类搜索':current.limit===1?'单选 · 再点取消':'最多选择 '+current.limit+' 项'
   find.hidden=preview
   find.placeholder=combo?'搜索组合，如 格斗、卡丁车、萌宠':'搜索全部标签，如 格斗、FPS、强透视'
   if(current===looks)find.placeholder='搜索风格，如 英雄联盟、欧美卡通、3D、厚涂'
   find.setAttribute('aria-label',combo?'搜索灵感组合':'搜索全部标签')
   help.textContent=preview?'以上要求会随主题一起提交给 AI。':combo?'选择一套后，可继续调整单个标签。':browsing?current.name+'单选，再点取消。搜索可跨分类查找。':'点击选择，悬停或聚焦查看画面效果。'
   if(preview){
     const shot=shotDirection(s)
     list.textContent=ideaPrompt(s,shot.ignore,styleSource(inputPictures(s).map(x=>x.type))>=0&&s.medium!=='preset')+'\n'+shot.plan(0,+s.count).text
   }else if(combo){
     for(const set of ideaSets){
       if(q&&!normalize(set.label).includes(q)&&!set.tags.some(t=>matches(searchable.get(t),q)))continue
       const b=document.createElement('button')
       b.innerHTML='<strong>'+esc(set.label)+'</strong><span>'+esc(set.tags.slice(0,4).join(' · '))+'</span>'
       b.onmouseenter=b.onfocus=()=>help.textContent=set.tags.join(' · ')
       b.onclick=()=>{update([...set.tags]);close()}
       list.append(b)
     }
   }else{
     for(const g of q?ideaGroups:[current]){
       const results=g.items.filter(item=>q?matches(item,q):!browsing||!section.value||item.section===section.value)
       if(!results.length)continue
       if(q)results.sort((a,b)=>Number(normalize(b.label)===q)-Number(normalize(a.label)===q))
       if(q){const title=document.createElement('strong');title.textContent=g.name;list.append(title)}
       let group=''
       for(const item of results){
         if(browsing&&!section.value&&item.section!==group){
           group=item.section
           const title=document.createElement('strong');title.textContent=group;list.append(title)
         }
         const b=document.createElement('button')
         b.textContent=item.label;b.dataset.tag=item.label
         if(g===looks){
           b.className='lookCard'
           const desc=document.createElement('small')
           desc.textContent=item.detail.split('，').slice(0,2).join(' · ')
           b.append(desc)
         }
         b.setAttribute('aria-pressed',String(items.some(x=>x.label===item.label)))
         b.onmouseenter=b.onfocus=()=>help.textContent=item.detail+(item.mood?'。'+item.mood:'')
         b.onclick=()=>chooseItem(g,item)
         list.append(b)
       }
     }
   }
   if(!list.childNodes.length)list.innerHTML='<span class="empty">没有匹配项，换个关键词试试</span>'
   position()
 }
 function open(b,g){
   if(isOpen())menu.hidePopover()
   anchor=b;current=g;find.value='';if(g===topics||g===looks)sections(g);section.value=''
   fill()
   menu.showPopover()
   b.setAttribute('aria-expanded','true')
   position()
   if(current===topics||current===looks){
     const selected=list.querySelector('[aria-pressed=true]')
     if(selected)list.scrollTop=Math.max(0,selected.getBoundingClientRect().top-list.getBoundingClientRect().top-42)
   }
   if(b===inspect){list.tabIndex=0;list.focus({preventScroll:true})}
   else{list.removeAttribute('tabindex');if(matchMedia('(pointer: fine)').matches)find.focus({preventScroll:true})}
 }
 menu.addEventListener('beforetoggle',e=>{
   if(e.newState==='closed')anchor?.setAttribute('aria-expanded','false')
 })
 menu.onkeydown=e=>{
   if(e.key==='Escape'){e.preventDefault();close();return}
   if(e.target===section)return
   if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)||e.isComposing)return
   const opts=[...list.querySelectorAll('button')]
   if(!opts.length)return
   if(e.key==='Enter'){
     if(e.target===find){e.preventDefault();opts[0].click()}
     return
   }
   e.preventDefault()
   const index=opts.indexOf(e.target)
   opts[(index<0?(e.key==='ArrowUp'?opts.length-1:0):index+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length].focus()
 }
 find.oninput=fill
 section.onchange=fill
 sets.onclick=()=>open(sets)
 inspect.onclick=()=>open(inspect)
 clear.onclick=()=>{update([]);buttons[0].focus({preventScroll:true})}
 $('ideaClose').onclick=close
 window.addEventListener('resize',position)
 window.visualViewport?.addEventListener('resize',position)
 window.visualViewport?.addEventListener('scroll',position)
 document.querySelector('.scroll').addEventListener('scroll',position,{passive:true})
 return syncTags
}
const syncTags=setupIdeas()
const syncDirection=setupDirection({$,state:()=>s,modal,esc,patch:change=>{
 checkpoint();s.direction={...s.direction,...change};syncDirection()
}})
const inspectArt=document.createElement('button')
inspectArt.id='diagnose';inspectArt.textContent='画面诊断'
$('commands').prepend(inspectArt)
inspectArt.onclick=()=>{
 const st=stamp(),pics=inputPictures(st),source=pics[styleSource(pics.map(p=>p.type))]?.src
 const route=routes.find(r=>r.id===mode)
 diagnose({st,route,api,preview,modal,$,image,source,improve:change=>{
   const base=preview(st,Math.min(2048,Math.max(...dims(st))),{base:true}).canvas.toDataURL()
   run({st,n:1,base,refine:true,append:true,action:'优化当前整幅作品。保留题材、已有角色数量、服装、画风和主要场景，仅调整以下内容。'+change})
 }})
}
function sync(){
 endVoice()
 syncTags()
 if(s.hall&&$('hallControls').hidden)$('hallSettings').open=true
 $('hallControls').hidden=!s.hall
 $('hallRepair').hidden=!s.hall||!s.bg||mode==='layout'
 $('titleLabel').textContent=s.hall?'大厅标题 · 仅预览':'主标题'
 $('subField').hidden=$('more').hidden=!!s.hall
 if(s.hall){
    const settings=hallSettings(s)
    // Old records keep the original appearance. Only an explicit choice
    // of the old gradient should carry forward to a new generation.
    const legacy=!s.hallBlend&&settings.hallBlend==='classic'
    Object.assign(s,settings)
    if(legacy)delete s.hallBlend
    for(const key of Object.keys(settings))$(key).value=settings[key]
 }
 $('cardView').disabled=dims(s)[0]/dims(s)[1]<1.5||dims(s)[0]/dims(s)[1]>1.9
 
 $('customSize').hidden=true
 $('currentSize').hidden=!s.custom
 for(const key of fields)$(key).value=s[key]??(key==='lettering'?'clean':'')
 if(s.custom){$('currentSize').textContent=s.custom.join(' × ');$('size').value='current'}
 if(!$('uses').children.length)$('uses').innerHTML=uses.map((x,i)=>'<button class="'+(i===group(s.tpl)?'active':'')+'">'+x+'</button>').join('')
 Array.from($('uses').children).forEach((b,i)=>{
   b.classList.toggle('active',i===group(s.tpl));b.setAttribute('aria-pressed',String(i===group(s.tpl)))
 })
 Array.from($('uses').children).forEach((b,i)=>b.onclick=()=>{checkpoint();choose([0,4,7,10][i],true);$('filter').selectedIndex=0;gallery();$('left').scrollTop=0})
 $('loginFields').hidden=!!s.hall||group(s.tpl)!==3
 $('noLogo').hidden=!s.logo;$('logo').textContent=s.logo?'替换 Logo':'上传 Logo'
 $('removeRole').disabled=$('cut').disabled=!s.role;$('removeBg').disabled=!s.bg
 direction()
 $('trimRole').hidden=$('trimRole').disabled=!s.role
 const manual=mode==='layout'
 s.heroes??=[]
 if(!manual&&s.role){
   s.heroes=[s.role,...s.heroes.filter(x=>x!==s.role)];s.role=''
 }
 $('swapHero').innerHTML=icon('person')+(manual?(s.role?'更换角色':'上传角色'):s.heroes.length?'添加角色':'上传角色')
 heroList()
 $('manualHint').hidden=!manual||s.heroes.length<2||!!s.generated
 $('manualHint').textContent='手动排版仅显示主角。已保留全部 '+s.heroes.length+' 位角色，切回 AI 生成可继续使用。'
 if(!$('assets').hidden)roles()
 const layouts=[new Option('智能构图','auto'),new Option('大厅背景 · 上图下卡','hall'),...names.map((n,i)=>new Option(n+' · '+composition(layout(template({...init(),size:s.size,custom:s.custom},i))).split(' · ').pop(),String(i)))]
 if(s.temp)layouts.push(new Option(s.temp.name,'temp'))
 $('layoutChoice').replaceChildren(...layouts)
 $('layoutChoice').value=s.hall&&!s.temp?.hallLayout?'hall':s.temp?'temp':s.hall?'hall':s.autoLayout?'auto':String(s.tpl)
 $('smartLayout').setAttribute('aria-pressed',String(!!s.autoLayout&&!s.temp&&!s.hall))
 $('smartLayout').innerHTML=icon('framing')+(s.autoLayout&&!s.temp&&!s.hall?'智能构图':'恢复智能构图')
 $('paint').hidden=$('extend').hidden=!manual&&!s.bg
 $('copyFields').open=manual||$('copyFields').open
 $('hallSettings').open=manual||$('hallSettings').open
 $('brief').placeholder=manual?'本地预设场景，例如森林、运动':'输入主题，或点麦克风说话。\n例如，小队在霓虹街头冲刺'
 $('reusePanel').classList.toggle('using',!!s.temp||!!s.role||mode!=='layout')
 $('reuseHint').textContent=s.temp?'本地模式按框放置角色。按主题重绘需 AI 通道。':''
 $('rx').disabled=!!s.temp&&(!s.hall||!!s.temp.hallLayout)
 styleUI();gallery();buttons();refsUI();draw();refreshStrip()
 composer?.refresh()
}
$('size').innerHTML=sizes.map(([w,h],i)=>'<option value="'+i+'">'+['横版','竖版','方图','海报','Banner','高清横版','高清竖版','竖版 4:5','竖版 3:4','游戏竖卡','活动横幅','4K 横版'][i]+'　'+w+' × '+h+'</option>').join('')+'<option id="currentSize" hidden disabled value="current"></option><option value="custom">自定义尺寸</option>'
function cancelSize(){
 $('customSize').hidden=true
 $('size').value=s.custom?'current':String(s.size)
}
$('cancelSize').onclick=cancelSize
$('applySize').onclick=()=>{
 const w=+$('customWidth').value,h=+$('customHeight').value
 if(![w,h].every(x=>Number.isInteger(x)&&x>=256&&x<=4096)||w*h>12e6){
   $('sizeWarning').textContent='请输入 256–4096 的整数，宽 × 高不能超过 1200 万';return
 }
 checkpoint()
 if(s.hall)setLayout(false)
 s.custom=[w,h];s.hall=!!s.hall&&w>h
 if(!s.hall&&!s.temp&&group(s.tpl)===3)template(s,h>w?11:10)
 sync();$('size').focus()
}
$('customSize').onkeydown=e=>{
 if(e.key==='Enter')$('applySize').click()
 if(e.key==='Escape'){cancelSize();$('size').focus()}
}
for(const key of fields){
 const el=$(key)
 el.onfocus=()=>el.dataset.started=''
 el.oninput=()=>{
   if(key==='size'&&el.value==='custom'){
     $('sizeWarning').textContent='宽高 256–4096 像素，最多 1200 万像素'
     $('customSize').hidden=false
     const [w,h]=dims(s);$('customWidth').value=w;$('customHeight').value=h
     $('customWidth').focus();$('customWidth').select()
     return
   }
   const previous=key==='brief'?sceneFor(s):null
   if(!el.dataset.started){checkpoint();el.dataset.started='1'}else markEdit()
   if(key==='size'){
     if(s.hall)setLayout(false)
     const wasHall=s.hall
     s.custom=null;s.size=+el.value;s.hall=!!wasHall&&dims(s)[0]>dims(s)[1];if(!s.hall&&!s.temp&&group(s.tpl)===3)template(s,dims(s)[1]>dims(s)[0]?11:10);sync();return
   }else{s[key]=el.value;if(key==='brand')s.theme=0}
   if(['negative','strength'].includes(key))return
   if(key==='count'){syncDirection();return}
   if(key==='brief'){
     syncDirection()
     if(previous===sceneFor(s))return
   }
   if(['players','rating','genre'].includes(key)&&$('layoutTools').hidden)return
   queueCanvas(el.type==='range')
 }
 el.onchange=()=>{el.dataset.started='';if(settleTimer)finishCanvas()}
}
// Only final phrases enter the normal input / undo / autosave pipeline.
const mic=$('dictate'),briefField=$('brief'),voiceNote=$('voiceNote')
let voice=null
function voiceStatus(message='',warn=false){
 voiceNote.classList.toggle('warn',warn)
 voiceNote.textContent=message
}
function endVoice(message='',warn=false){
 const old=voice
 voice=null
 if(old){
   clearTimeout(old.timer)
   mic.setAttribute('aria-pressed','false')
   mic.title='普通话语音输入 · 浏览器可能联网识别'
   briefField.dataset.started=''
   try{old.rec.abort()}catch{}
 }
 voiceStatus(message,warn)
}
function voiceError(reason){
 const fallback=/Win/i.test(navigator.platform)?'也可按 Win + H 听写。':'也可用输入法的麦克风。'
 endVoice(reason+fallback,true)
 briefField.focus()
}
function stopVoice(){
 const v=voice
 if(!v||v.stopping)return
 if(!v.started){endVoice();return}
 v.stopping=true
 voiceStatus('正在整理语音…')
 v.timer=setTimeout(()=>{if(voice===v)voiceError('听写超时，请重试。')},7000)
 try{v.rec.stop()}catch{endVoice()}
}
mic.onclick=()=>{
 if(voice)return stopVoice()
 if(!window.isSecureContext)return voiceError('请通过本机地址或 HTTPS 打开。')
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition
 if(!Speech)return voiceError('当前浏览器不支持语音识别。')
 if(briefField.value.length>=briefField.maxLength)return voiceStatus('主题已达字数上限，请先删减文字。',true)
 let rec
 try{rec=new Speech()}catch{return voiceError('无法启动语音输入。')}
 const v=voice={rec,started:false,next:0,at:briefField.selectionEnd,original:briefField.value}
 briefField.dataset.started=''
 rec.lang='zh-CN';rec.continuous=true;rec.interimResults=true
 mic.setAttribute('aria-pressed','true')
 mic.title='停止语音输入'
 voiceStatus('请允许麦克风访问，浏览器可能联网识别。')
 v.timer=setTimeout(()=>{if(voice===v)voiceError('麦克风未启动，请检查权限。')},30000)
 rec.onstart=()=>{
   if(voice!==v||v.stopping)return
   clearTimeout(v.timer);v.started=true
   voiceStatus('正在听写普通话 · 点方块结束')
 }
 rec.onresult=e=>{
   if(voice!==v)return
   if(briefField.value!==v.original)return endVoice()
   let interim=''
   for(let i=v.next;i<e.results.length;i++){
     const result=e.results[i],words=result[0].transcript
     if(!result.isFinal){interim+=words;continue}
     v.next=i+1
     const room=briefField.maxLength-briefField.value.length
     const text=words.slice(0,room).replace(/[\uD800-\uDBFF]$/,'')
     if(text){
       briefField.setRangeText(text,v.at,v.at,'end')
       v.at+=text.length;v.original=briefField.value
       briefField.dispatchEvent(new Event('input',{bubbles:true}))
     }
     if(words.length>=room)return endVoice('主题已达字数上限，听写已停止。',true)
   }
   voiceStatus(interim?'听写中 · '+interim:v.stopping?'正在整理语音…':'正在听写普通话 · 点方块结束')
 }
 rec.onerror=e=>{
   if(voice!==v)return
   const messages={'not-allowed':'请在浏览器中允许麦克风访问。','service-not-allowed':'浏览器未允许语音识别。','no-speech':'没有听清，请靠近麦克风重试。','audio-capture':'无法读取麦克风，请检查设备。',network:'语音识别服务连接失败。'}
   voiceError(messages[e.error]||'语音识别中断，请重试。')
 }
 rec.onend=()=>{
   if(voice!==v)return
   if(!v.next)return voiceError('没有识别到文字，请重试。')
   endVoice();briefField.focus()
 }
 try{rec.start()}catch{voiceError('语音输入启动失败。')}
}
briefField.addEventListener('beforeinput',()=>endVoice())
document.addEventListener('pointerdown',e=>{if(voice&&!mic.contains(e.target))endVoice()},true)
document.addEventListener('focusin',e=>{if(voice&&e.target!==mic)endVoice()})
document.addEventListener('keydown',e=>{if(voice&&e.key==='Escape'){e.preventDefault();endVoice()}})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&voice)endVoice()})
window.addEventListener('pagehide',()=>endVoice())
$('filter').onchange=gallery;$('safe').onchange=draw
$('moreStyles').onclick=()=>{showMore=!showMore;styleUI()}
$('color').onclick=()=>{checkpoint();s.theme=(s.theme+1)%8;draw();if(showSlots||!batch.length)refreshStrip();if(s.bg)toast('上传的背景保持原色，可在品牌设置中调整强调色')}
$('undo').onclick=()=>walk(past,future)
$('redo').onclick=()=>walk(future,past)
$('reset').onclick=async()=>{
 if(library&&dirty){
   document.querySelector('main').inert=true
   try{if(!await flushDraft())return}
   finally{document.querySelector('main').inert=false}
 }
 bindDraft('draft:'+uuid(),0)
 checkpoint();s=mode==='layout'?init():aiStart();setLayout(false);s.title='';s.sub='';selected=-1;batch=[];drafts={};batchId='';rememberBatch();sync();composer?.show()}
$('full').onclick=openLarge
$('compare').onclick=()=>{modal('候选对比','<div class="grid" id="pairs"></div>',true);batch.forEach((r,i)=>{
 const b=document.createElement('button');b.innerHTML='<img alt="方案 '+(i+1)+'" style="width:100%">';b.firstChild.src=r.src;b.append('方案 '+(i+1)+(r.st?.generation?.name?' · '+r.st.generation.name:''));b.onclick=()=>{dialog.close();switchCandidate(i)};$('pairs').append(b)
})}
function pick(fn,many=false,accept='image/png,image/jpeg,image/webp'){
 const el=$('pick');el.value='';el.multiple=many;el.accept=accept;el.onchange=async()=>{for(const f of el.files)await fn(f)};el.click()
}
async function readPic(f,max=2560){
 if(!f||f.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(f.type))throw Error('请使用 20 MB 以内的 PNG、JPG 或 WebP')
 const bmp=await createImageBitmap(f),k=Math.min(1,max/Math.max(bmp.width,bmp.height)),a=canvas(Math.max(1,Math.round(bmp.width*k)),Math.max(1,Math.round(bmp.height*k)))
 a.getContext('2d').drawImage(bmp,0,0,a.width,a.height);bmp.close()
 const src=a.toDataURL();a.width=a.height=1
 await image(src)
 return src
}
function drop(id,fn){
 const el=$(id);el.ondragover=e=>{e.preventDefault();el.classList.add('fileHover')};el.ondragleave=()=>el.classList.remove('fileHover')
 el.ondrop=async e=>{
   e.preventDefault();el.ondragleave()
   if(job)return
   for(const f of Array.from(e.dataTransfer.files))try{await fn(f)}catch(err){toast(err.message)}
 }
}
for(const k of ['bg','role','logo']){
 const add=async f=>{const src=await prepareAsset(f);checkpoint();s[k]=src;if(k==='bg'){s.crops={};s.generated=false}sync();pane('center')}
 $(k).onclick=()=>pick(add);drop(k,add)
}
for(const [id,key] of [['noLogo','logo'],['removeRole','role'],['removeBg','bg']])$(id).onclick=()=>{checkpoint();s[key]='';if(key==='bg'){s.crops={};s.generated=false}sync()}
async function useHero(src){
 if(mode==='layout'){await image(src);checkpoint();s.role=src}
 else{
   if(s.heroes.includes(src))return toast('已选这位角色')
   if(s.heroes.length+s.refs.length>=10)return toast('角色和参考图合计最多 10 张')
   checkpoint();if(!s.heroes.length)s.medium='auto';s.heroes.push(src)
 }
 sync();pane(mode==='layout'?'center':'right')
}
$('swapHero').onclick=()=>pick(async f=>useHero(await prepareAsset(f)),mode!=='layout')
drop('swapHero',async f=>useHero(await prepareAsset(f)))
function heroList(){
 const list=$('heroLine');list.replaceChildren();list.hidden=!s.heroes.length
 $('bgRef').hidden=!s.bg||!!s.generated||mode==='layout'
 if(!$('bgRef').hidden)$('bgRef').firstChild.src=s.bg
 s.heroes.forEach((src,i)=>{
  const tile=document.createElement('figure')
  tile.innerHTML='<button title="设为主角"><img><b>'+(i?'角色 '+(i+1):'主角')+'</b></button><button aria-label="移除角色 '+(i+1)+'">×</button>'
  tile.querySelector('img').src=src
  tile.firstChild.onclick=()=>{if(i){checkpoint();s.heroes.splice(i,1);s.heroes.unshift(src);s.medium='auto';sync()}}
  tile.lastChild.onclick=()=>{checkpoint();s.heroes.splice(i,1);if(!i)s.medium='auto';sync()}
  list.append(tile)
 })
 const hint=document.createElement('span');hint.textContent=s.heroes.length>1?'同图出场 · 点击头像更换主角':'每张指定一位角色，可继续添加'
 list.append(hint)
}
$('clearBg').onclick=()=>$('removeBg').click()
drop('brief',addRef)
$('brief').onpaste=e=>{const file=e.clipboardData.files[0];if(file?.type.startsWith('image/')){e.preventDefault();addRef(file)}}
$('trimRole').onclick=async()=>{
 const src=s.role,b=$('trimRole');b.disabled=true;b.textContent='抠图中…'
 try{
   const result=await cutout(await image(src),message=>{b.textContent=message});await image(result);if(library)await library.pack({src:result})
   if(s.role!==src)return
   checkpoint();s.role=result;sync();toast('请核对发丝和肢体是否完整，缺失可撤销并改用透明 PNG')
 }catch{toast('未能提取前景，请改用透明 PNG 或去纯色背景')}
 finally{b.disabled=!s.role;b.textContent='智能抠图'}
}
$('cut').onclick=async()=>{
 const im=await image(s.role),a=canvas(im.width,im.height),c=a.getContext('2d');c.drawImage(im,0,0)
 const d=c.getImageData(0,0,a.width,a.height),p=d.data,base=p.slice(0,3)
 for(let i=0;i<p.length;i+=4)if(Math.hypot(...base.map((v,k)=>Math.abs(v-p[i+k])))<48)p[i+3]=0
 c.putImageData(d,0,0);checkpoint();s.role=a.toDataURL();await image(s.role);sync();toast('已移除与左上角相近的颜色，可撤销')
}
async function addRef(f){
 if(s.refs.length>=8||s.refs.length+(s.heroes?.length||0)>=10)return toast('最多 8 张参考图，含角色合计最多 10 张')
 const src=await prepareAsset(f,4096);checkpoint();s.refs.push({src,type:mode==='layout'?'画风':'意向',name:f.name});refsUI();toast('点「提取」可把这张图片转为构图模板')
}
$('ref').onclick=()=>pick(addRef,true);drop('ref',addRef)
function refsUI(){
 mediumUI()
 for(const id of ['refs','assetRefs']){
  const el=$(id);el.replaceChildren()
  s.refs.forEach((r,i)=>{
    const d=document.createElement('div');d.className='refline'
    d.innerHTML='<img><select aria-label="参考图用途">'+['意向','画风','角色','构图','场景','细节'].map(x=>'<option>'+x+'</option>').join('')+'</select><button title="作为独立角色层">角色层</button><button title="替换背景">背景</button><button title="从这张参考图识别构图">提取</button><button aria-label="移除参考图">✕</button>'
    d.firstChild.src=r.src;d.children[1].value=r.type;d.children[1].onchange=e=>{checkpoint();r.type=e.target.value;refsUI()}
    d.children[2].onclick=async()=>{checkpoint();s.role=r.src;await image(s.role);sync()}
    d.children[3].onclick=async()=>{checkpoint();s.bg=r.src;s.crops={};s.generated=false;await image(s.bg);sync()}
    d.children[4].onclick=()=>sketch(null,r)
    d.lastChild.onclick=()=>{checkpoint();s.refs.splice(i,1);if(!s.heroes?.length)s.medium='auto';refsUI()};el.append(d)
  })
 }
}
function assets(open){
 sourceTab(open?1:0)
 $('templates').hidden=open;$('assets').hidden=!open;$('tplTab').classList.toggle('active',!open);$('assetTab').classList.toggle('active',open)
 if(open)roles()
}
$('assetTab').onclick=()=>assets(true);$('tplTab').onclick=()=>assets(false);$('library').onclick=()=>{assets(true);pane('left')}
async function importRole(f){const src=await readPic(f);await put('role',{src,name:f.name});await roles()}
$('myRole').onclick=()=>pick(importRole,true)
drop('assets',importRole)
drop('heroLine',async f=>useHero(await prepareAsset(f)))
drop('refs',addRef)

let roleRevision=0
async function roles(){
 const key=++roleRevision,rows=await all('role')
 if(key!==roleRevision)return
 const el=$('roles');el.replaceChildren()
 for(const r of rows){
   const d=document.createElement('div');d.className='refline';d.innerHTML='<img><button>放上画布</button><button>作参考</button><button aria-label="删除角色">✕</button>'
   d.firstChild.src=r.src;d.children[1].textContent=mode==='layout'?'放上画布':s.heroes?.includes(r.src)?'取消选择':'选为角色'
   d.children[1].classList.toggle('active',!!s.heroes?.includes(r.src))
   d.children[1].onclick=async()=>{
     if(mode!=='layout'&&s.heroes.includes(r.src)){checkpoint();s.heroes.splice(s.heroes.indexOf(r.src),1);sync()}
     else{await useHero(r.src);if(mode!=='layout')pane('left')}
   }
   d.children[2].onclick=()=>{if(s.refs.length>=8||s.refs.length+s.heroes.length>=10)return toast('参考图已满');checkpoint();s.refs.push({type:'角色',src:r.src});refsUI()}
   d.lastChild.onclick=async()=>{if(confirm('从角色库删除？')){await store('delete',r.id);roles()}};d.firstChild.title=(r.name||'角色')+' · 提取或生成三视图'
   const open=document.createElement('button');open.className='labThumb';open.title=d.firstChild.title
   const thumbnail=d.firstChild;d.prepend(open);open.append(thumbnail);open.onclick=()=>characterLab(r.src,r.name)
   el.append(d)
 }
}
function parseConfig(str){
 let o;try{o=JSON.parse(str)}catch{
  const value=k=>str.match(new RegExp('^\\s*'+k+':\\s*(.+)$','m'))?.[1]?.trim()
  o={name:value('name'),description:value('description'),boxes:str.split(/\r?\n/).filter(l=>/^\s*-\s*\[/.test(l)).map(l=>JSON.parse(l.slice(l.indexOf('['))))}
  if(value('canvas'))o.canvas=JSON.parse(value('canvas'))
 }
 if(!Array.isArray(o?.boxes)||o.boxes.length!==5||!o.boxes.every(a=>Array.isArray(a)&&a.length===4&&a.every(v=>Number.isFinite(v)&&v>=0&&v<=100)&&a[2]>=2&&a[3]>=2&&a[0]+a[2]<=100.01&&a[1]+a[3]<=100.01))throw Error('boxes 需要 5 组有效的 [左,上,宽,高] 百分比坐标，请参照导出的配置')
 return o
}
function displayConfig(t,hall=s.hall,settings=s){return {...(hall?{hall:hallSettings(settings)}:{}),version:1,name:t.name,canvas:dims(s),boxes:t.boxes,description:t.description||'',layers:hall?['背景','主体','顶部信息衬底','底部渐变']:['背景','场景','角色','特效','标题','副标题','卖点','按钮','Logo','公告'],regions:boxes}}
function configDownload(t){download(new Blob([JSON.stringify(displayConfig(t),null,2)],{type:'application/json'}),'KV-构图.json')}
let importing=false
async function sketch(f,ref){
 if(trial&&!trial.allowed('detect'))return toast('本次分享未开放构图识别')
 if(importing||job)return
 importing=true
 try{await openComposer(f,ref)}finally{importing=false}
}
async function openComposer(f,ref){
 let hall=!!s.hall&&!f&&!ref,settings=hallSettings(s)
 let im,areas,label=f?.name||ref?.name||s.temp?.name||names[s.tpl],description=(f||ref)?'':s.temp?.description||'',ratio=dims(s),method=''
 if(!f&&!ref){areas=layout(s);im=preview(s,960,{base:true}).canvas}
 else if(/\.(json|ya?ml)$/i.test(f?.name||'')){
   if(f.size>100000)throw Error('配置过大')
   const obj=parseConfig(await f.text());if(obj.hall){hall=true;settings=hallSettings(obj.hall)}areas=obj.boxes;label=String(obj.name||label);description=String(obj.description||'')
   if(Array.isArray(obj.canvas)&&obj.canvas.length===2&&obj.canvas.every(n=>Number.isInteger(n)&&n>=256&&n<=4096)&&obj.canvas[0]*obj.canvas[1]<=12e6)ratio=obj.canvas
 }else{
    im=await image(ref?.src||await readPic(f,4096))
    const k=Math.min(1,4096/Math.max(im.width,im.height),Math.sqrt(11990000/(im.width*im.height)))
    const scale=Math.max(k,256/Math.min(im.width,im.height))
    ratio=[Math.round(im.width*scale),Math.round(im.height*scale)]
    if(Math.max(...ratio)>4096)throw Error('画面过窄，请先裁切为海报比例')
    modal('正在识别构图','<p id="loadingModel">正在本机提取前景并计算留白，首次加载模型需要几秒钟。原图不会上传。</p>')
    const result=await analyze(im,message=>{if($('loadingModel'))$('loadingModel').textContent=message+' · 原图不会上传'})
    if(!dialog.open||!$('loadingModel'))return
    areas=result.boxes;method=result.method
    label=label.replace(/\.[^.]+$/,'').slice(0,45)
    if(!label||/^image$|^blob$/i.test(label))label=composition(areas)
 }
 modal(method?'海报构图识别':'调整构图','<div id="editLayout"><div id="detectStage"><canvas id="editCanvas" tabindex="0"></canvas></div><div><p id="analysisInfo">'+esc(method||'构图微调')+' · '+ratio.join(' × ')+'<br>按钮和 Logo 为建议区域，请核对。</p><div id="detected"></div><div id="tools" class="sheet"></div><p>拖动区域框调整位置，拖右下角缩放。</p><div id="nums" class="grid"></div><label>模板名称<input id="tempName" maxlength="50"></label><label>构图说明（可选）<input id="desc" maxlength="350" placeholder="例如，半身近景，视线向左"></label><p>仅保存布局、尺寸、风格和说明，原图与文案不入库。请确认参考素材授权。</p></div></div><div class="foot"><button id="json">导出配置</button><button id="tplOff">恢复内置构图</button><button id="confirm">仅本次使用</button><button class="primary" id="saveAndUse">保存到我的模板并使用</button></div>',true)
 $('tplOff').hidden=!!(f||ref)
 $('tempName').value=label;$('desc').value=description
 if(method){
   const button=document.createElement('button'),feedback=document.createElement('small')
   button.id='referenceShot';button.textContent='AI 分析镜头与张力'
   $('desc').parentElement.after(button,feedback)
   referenceReview({button,im,route:routes.find(r=>r.id===mode),api,description:$('desc'),feedback})
 }
 const a=$('editCanvas'),c=a.getContext('2d'),W=a.width=900,H=a.height=Math.round(900*ratio[1]/ratio[0])
 if(H>2400){a.width=Math.round(2400*W/H);a.height=2400}
 let active=0,start
 const colors=['#098c85','#d45332','#8961cd','#367acf','#475566']
 $('tools').innerHTML=boxes.map(x=>'<button>'+x+'</button>').join('')
 $('nums').innerHTML=['左','上','宽','高'].map(n=>'<label>'+n+' %<input type="number" min="0" max="100"></label>').join('')
 const fields=[...$('nums').querySelectorAll('input')]
 function update(set=true){
   $('detected').textContent=composition(areas)
   const [w,h]=[a.width,a.height];c.fillStyle='#eeece6';c.fillRect(0,0,w,h);if(im){c.drawImage(im,0,0,w,h);c.fillStyle='#0003';c.fillRect(0,0,w,h)}
   Array.from($('tools').children).forEach((b,i)=>{b.classList.toggle('active',active===i);b.onclick=()=>{active=i;update();a.focus()}})
   areas.forEach(([x,y,b,d],i)=>{
     x*=w/100;y*=h/100;b*=w/100;d*=h/100
     let z=Math.max(14,Math.min(w,h)*.043);c.lineWidth=active===i?5:2;c.fillStyle=c.strokeStyle=colors[i];c.strokeRect(x,y,b,d)
     c.fillRect(x,y,z*3,z*1.25);if(active===i){c.fillRect(x+b-z*.6,y+d-z*.6,z*.6,z*.6);c.fillStyle=colors[i]+'22';c.fillRect(x,y,b,d)}
     c.fillStyle='white';c.font=z+'px Microsoft Yahei';c.fillText(boxes[i],x+3,y+z)
   })
   if(set)fields.forEach((el,i)=>el.value=+areas[active][i].toFixed(1))
 }
 const clamp=(x,min,max)=>Math.max(min,Math.min(max,x))
 function change([x,y,w,h],set=true){
   w=clamp(w,2,100);h=clamp(h,2,100);areas[active]=[clamp(x,0,100-w),clamp(y,0,100-h),w,h];update(set)
 }
 fields.forEach((el,i)=>el.oninput=()=>{const b=areas[active].slice();b[i]=+el.value;change(b,false)})
 const point=e=>{const r=a.getBoundingClientRect();return [(e.clientX-r.left)*100/r.width,(e.clientY-r.top)*100/r.height]}
 a.onpointerdown=e=>{
   a.focus({preventScroll:true})
   const [x,y]=point(e)
   const hits=areas.map(([l,t,w,h],i)=>({i,l,t,w,h})).filter(o=>x>=o.l&&x<=o.l+o.w&&y>=o.t&&y<=o.t+o.h)
   const handle=areas[active]
   if(Math.abs(x-handle[0]-handle[2])>5||Math.abs(y-handle[1]-handle[3])>5){
    const target=hits.find(o=>x<o.l+12&&y<o.t+6)||hits.find(o=>o.i===active)||hits.sort((a,b)=>a.w*a.h-b.w*b.h)[0]
    if(target){active=target.i;update()}
   }
   const b=areas[active];start={x,y,b,resize:Math.abs(x-b[0]-b[2])<5&&Math.abs(y-b[1]-b[3])<5};a.setPointerCapture(e.pointerId)}
 a.onpointermove=e=>{if(!start)return;const [x,y]=point(e),dx=x-start.x,dy=y-start.y,[l,t,w,h]=start.b;change(start.resize?[l,t,w+dx,h+dy]:[l+dx,t+dy,w,h])}
 a.onpointerup=a.onpointercancel=()=>start=null
 const keys=document.createElement('small')
 keys.textContent='1–5 选择区域，方向键移动，Shift + 方向键调整宽高'
 $('nums').before(keys);a.setAttribute('aria-label','构图微调。'+keys.textContent)
 a.onkeydown=e=>{
   if(/^[1-5]$/.test(e.key)&&areas[+e.key-1]){e.preventDefault();active=+e.key-1;update();return}
   if(!e.key.startsWith('Arrow'))return
   e.preventDefault()
   const b=areas[active].slice(),offset=e.shiftKey?2:0
   b[offset]+=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft')
   b[offset+1]+=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp')
   if(offset){b[2]=Math.min(100-b[0],b[2]);b[3]=Math.min(100-b[1],b[3])}
   change(b)
 }
 update()
 const val=()=>({artwork:!f&&!ref&&(!s.temp||s.temp.artwork),name:$('tempName').value||'临时构图',boxes:areas,description:$('desc').value})
 $('json').onclick=()=>download(new Blob([JSON.stringify({...displayConfig(val(),hall,settings),canvas:ratio},null,2)]),'构图.json')
 $('tplOff').onclick=()=>{checkpoint();s.temp=null;s.custom=null;dialog.close();sync()}
 async function apply(save){
   const temp={...val(),hallLayout:hall}
   if(save){
     $('saveAndUse').disabled=true
     try{temp.id=await put('tpl',templateRecord(temp,ratio,hall,settings));temp.saved=true}
     finally{if($('saveAndUse'))$('saveAndUse').disabled=false}
     $('filter').selectedIndex=5
   }
   checkpoint();s.hall=hall;Object.assign(s,settings);s.temp=temp;s.custom=ratio;s.scale=92
   if(ref)s.refs=s.refs.filter(r=>r.src!==ref.src)
   if(save)assets(false)
   dialog.close();sync();pane('center')
   toast((save?'已保存到「我的模板」':'已应用临时构图')+'，现在可换角色、改标题和主题')
 }
 $('confirm').onclick=()=>apply(false);$('saveAndUse').onclick=()=>apply(true)
}
$('sketch').onclick=()=>pick(sketch,false,'image/png,image/webp,image/jpeg,.json,.yml,.yaml');drop('sketch',sketch)
$('templates').ondragover=e=>{e.preventDefault();$('templates').classList.add('drag')}
$('templates').ondragleave=()=>$('templates').classList.remove('drag')
$('templates').ondrop=e=>{
 e.preventDefault();$('templates').classList.remove('drag')
 if(!$('sketch').contains(e.target)&&e.dataTransfer.files.length)sketch(e.dataTransfer.files[0])
}
document.addEventListener('paste',e=>{
 if(dialog.open||job||e.target.closest('input,textarea,[contenteditable]'))return
 const f=e.clipboardData.files[0]
 if(f?.type.startsWith('image/')){e.preventDefault();sketch(f)}
})
$('canvasTitle').onclick=()=>sketch()
$('canvasTitle').style.cursor='pointer'
$('canvasTitle').tabIndex=0;$('canvasTitle').setAttribute('role','button')
$('canvasTitle').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();sketch()}}
$('templateSave').onclick=()=>{
 modal('另存构图','<label>模板名称<input id="tplname"></label><p>只保存布局、尺寸与风格，不包含上传的图片和文案。</p><div class="foot"><button id="adjust">微调区域</button><button id="config">导出 JSON</button><button id="addTpl" class="primary">保存到我的模板</button></div>')
 $('tplname').value=s.hall?'大厅背景':s.temp?.name||names[s.tpl]
 const current=()=>({artwork:!!s.hall&&(!s.temp||s.temp.artwork),boxes:layout(s),description:s.temp?.description||'',name:$('tplname').value||'未命名构图'})
 $('config').onclick=()=>configDownload(current());$('adjust').onclick=()=>sketch()
 $('addTpl').onclick=async()=>{
   const temp=current(),id=await put('tpl',templateRecord(temp,dims(s)))
   if(s.temp)s.temp={...s.temp,...temp,id,saved:true}
   dialog.close();$('filter').selectedIndex=5;assets(false);gallery();draw();toast('模板已保存到本人账号')
 }
}
function compositionTitle(st){
 return st.hall?'大厅背景':st.temp?.name||(st.autoLayout&&group(st.tpl)!==3?'智能构图':names[st.tpl])
}
function recordSummary(r){
 const {st,src,title,time,fav,id,lastExport}=r
 return {id,src,title,time,fav,lastExport,count:r.batch?.length||1,brief:[st.brief,ideaLabels(st)].join(' '),layout:compositionTitle(st),type:r.source||(lastExport?'导出':st.generated?'AI 成图':'保存'),model:st.generation?.model}
}
async function save(st=s,versions=batch,title='',source='保存',id='work:'+uuid()){
 const version=editVersion
 const r={st:copy(st),src:thumb(st),title:title||st.title||st.brief?.slice(0,36)||ideaLabels(st).split(' · ').slice(0,3).join(' · ')||compositionTitle(st),batch:versions,focus:selected,time:Date.now(),kind:'work',id,source,manual:mode==='layout',drafts}
 await store('put',r)
 if(version===editVersion){
    batchId=r.id;rememberBatch(true)
    if(library){markEdit();await flushDraft()}else dirty=false
 }
 return r
}
$('save').onclick=async()=>{
 $('save').disabled=true
 try{await save();toast('已存为独立作品，可从历史记录恢复')}
 finally{$('save').disabled=false}
}
async function restoreWork(r,index=-1){
 if(job)return
 let independentQuick=false
 if(r.kind==='draft'){
  const quick=readQuick(r.id)
  if(quick&&quick.time>=r.time){
   independentQuick=!Number.isSafeInteger(quick._revision)
   r=await library.unpack(quick)
  }
 }
 const items=r.batch||[],next=copy(items[index]?.st||r.st)
 await loadState(next)
 if(!dialog.open||job)return
 bindDraft(r.kind==='draft'&&!independentQuick?r.id:'draft:'+uuid(),r.kind==='draft'&&!independentQuick?r._revision:0)
 checkpoint()
 s=next;batch=items;showSlots=!items.length;batchId=r.kind==='draft'?r.batchId:r.id;drafts=r.drafts||{}
 selected=index>=0?index:items[r.focus]?r.focus:items.findIndex(x=>x.src===r.src&&x.st.bg===s.bg)
 rememberBatch(index<0)
 if(s.role||r.manual)setMode('layout')
 else if(s.generated&&mode==='layout')setMode(preferred)
 dialog.close();sync();pane('center')
 toast(independentQuick?'旧本机快照已恢复为独立草稿，原稿保留':'已恢复到画布，可撤销。未发起生成')
 if(db){
  const storageKey=activeKey(),original=await browserStore('get',storageKey)
  if(original?.task&&storageKey===activeKey()&&!job)showRecovery({state:'此草稿有原操作，可继续核对'},original.task,{...original.ctx,storageKey})
 }
}
// Review uses its own decoded images so browsing never evicts the active canvas.
async function reviewImages(st){
 const images=new Map()
 await Promise.all([st.bg,st.role,st.logo].filter(Boolean).map(async src=>{
    const im=new Image();im.src=src;await im.decode();images.set(src,im)
 }))
 return images
}
function reviewSequence(rows,id,back){
 const pos=rows.findIndex(row=>row.id===id)
 const sequence=$('recordNav')
 if(rows.length<2||pos<0)return
 sequence.innerHTML='<button id="recentPrev">‹ 上一条</button><span>'+(pos+1)+' / '+rows.length+'</span><button id="recentNext">下一条 ›</button>'
 async function step(n){
   const row=rows[(pos+n+rows.length)%rows.length]
   const next=await store('get',row.id)
   if(!sequence.isConnected||!dialog.open)return
   if(!next)return back()
   showRecord(next,back,rows)
 }
 $('recentPrev').onclick=()=>step(-1)
 $('recentNext').onclick=()=>step(1)
}
function showRecord(r,back,rows){
 const items=r.batch||[]
 const same=x=>x.src===r.src&&x.st.bg===r.st.bg&&x.st.brief===r.st.brief&&ideaLabels(x.st)===ideaLabels(r.st)&&x.st.generation?.name===r.st.generation?.name
 const match=items[r.focus]&&same(items[r.focus])?r.focus:items.findIndex(same)
 const choices=items.map((x,index)=>({...x,index,name:'方案 '+(index+1)}))
 if(match<0)choices.unshift({st:r.st,src:r.src,index:-1,name:'保存稿'})
 else choices[match].st=r.st
 let pos=Math.max(0,match),ticket=0
 modal('回看作品','<div class="reviewBar"><button id="backRecords">‹　返回记录</button><div id="recordNav"></div><small>'+esc(new Date(r.time).toLocaleString())+'</small></div>'+
  '<div id="review"><section><div id="largeWork"></div><div id="variants"></div></section>'+
  '<section class="reviewAside"><div id="workFacts"></div><div class="reviewActions"><button id="workVersions">历史版本</button><button id="workRename">重命名</button><button id="workCopy">另存副本</button><button id="workLab" disabled>提取人物 / 三视图</button><button id="workRef">用作画风参考</button><button id="workDownload">下载 PNG</button><button id="workUse" class="primary">恢复到画布</button></div></section></div>',true)
 $('backRecords').onclick=back
 $('workVersions').onclick=()=>showVersions(r,back)
 $('workCopy').onclick=async()=>{
  const duplicate={...copy(r),id:r.kind+':'+uuid(),time:Date.now(),title:(r.title||'设计稿')+' 副本',_revision:0}
  await store('put',duplicate);toast('已保存副本');await back()
 }
 $('workRename').onclick=()=>{
  modal('重命名','<label>名称<input id="renameTitle" maxlength="120"></label><div class="foot"><button id="renameApply" class="primary">保存</button></div>')
  $('renameTitle').value=r.title||''
  $('renameApply').onclick=async()=>{const title=$('renameTitle').value.trim();if(!title)return toast('请输入名称');await store('put',{...r,title});await back()}
 }
 reviewSequence(rows,r.id,back)
 const stage=$('largeWork'),strip=$('variants'),facts=$('workFacts'),dl=$('workDownload'),use=$('workUse')
 choices.forEach((x,i)=>{
    const b=document.createElement('button')
    b.innerHTML='<img alt=""><span>'+x.name+'</span>';b.firstChild.src=x.src
    b.onclick=()=>select(i)
    strip.append(b)
 })
 strip.onkeydown=e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key))return
    e.preventDefault();strip.children[(pos+(e.key==='ArrowLeft'?-1:1)+choices.length)%choices.length].click()
    strip.children[pos].focus()
 }
 async function select(i){
   pos=i
   const stamp=++ticket,{st,index,name}=choices[i],gen=st.generated&&st.generation
   const [w,h]=dims(st),info=[compositionTitle(st),w+' × '+h,st.autoStyle?'智能匹配':styles[st.style]]
   for(const [n,b] of Array.from(strip.children).entries())b.setAttribute('aria-pressed',String(n===pos))
   const field=(label,value)=>value?'<div class="fact"><small>'+label+'</small><p>'+esc(value)+'</p></div>':''
   const pics=[...(st.heroes||[]).map((src,k)=>({src,type:'角色 '+(k+1)})),...(st.refs||[])]
   if(st.role)pics.push({src:st.role,type:'前景角色'})
   if(st.logo)pics.push({src:st.logo,type:'Logo'})
   if(gen?.background)pics.push({src:gen.background,type:'背景参考'})
   facts.innerHTML='<h3>'+esc(name)+' · '+esc(compositionTitle(st))+'</h3><small>'+esc(info.slice(1).join('　·　'))+'</small>'+
    field('构图方案',gen?.name)+field('画面主题',st.brief)+field('画风基准',gen?.medium)+field('灵感标签',ideaLabels(st))+field('修改要求',gen?.action)+field('画面文案',[st.title,st.sub,st.selling,st.date,st.cta].filter(Boolean).join(' / '))+
    field('生图引擎',[gen?.engine,gen?.model].filter(Boolean).join(' · '))+field('禁用元素',st.negative)+
    (pics.length?'<div class="fact"><small>角色与参考</small><div class="reviewPics"></div></div>':'')+
    (gen?.prompt?'<details><summary>查看提交的提示词</summary><p>'+esc(gen.prompt)+'</p></details>':'')
   const refButton=$('workRef')
   $('workLab').disabled=true;refButton.disabled=true
   stage.textContent='加载画面中…';dl.disabled=true;use.disabled=true
   $('error').textContent=''
   try{
     const images=await reviewImages(st)
     if(ticket!==stamp||!stage.isConnected||!dialog.open)return
     const view=preview(st,Math.min(1920,Math.max(w,h)),{images}).canvas
     view.setAttribute('aria-label',name+'大图')
     stage.replaceChildren(view)
     for(const pic of pics){
       const b=document.createElement('button');b.innerHTML='<img alt=""><span>'+esc(pic.type)+'</span>'
       b.firstChild.src=pic.src;b.title='查看'+pic.type
       b.onclick=()=>{
         const img=new Image();img.src=pic.src;img.alt=pic.type
         const close=document.createElement('button');close.textContent='返回成图'
         close.onclick=()=>stage.replaceChildren(view)
         stage.replaceChildren(img,close)
       }
       facts.querySelector('.reviewPics').append(b)
     }
     $('workLab').disabled=false
     $('workLab').onclick=()=>characterLab(st.generated&&st.bg?st.bg:view.toDataURL(),r.title)
     refButton.disabled=false
     refButton.onclick=()=>{
       if(s.refs.length>=8||s.refs.length+(s.heroes?.length||0)>=10)return toast('参考图已满，请先移除一张')
       const src=st.generated&&st.bg?st.bg:view.toDataURL()
       if(s.refs.some(ref=>ref.src===src))return toast('这张图片已在当前参考中')
       checkpoint()
       s.refs.unshift({src,type:'画风',name:r.title})
       if(!s.heroes?.length)s.medium='auto'
       dialog.close();sync();pane('right')
       toast(s.heroes?.length?'已加入画风参考，保留主角的原始画风':'已加入画风参考，未发起生成')
     }
     dl.disabled=false;use.disabled=false
     dl.onclick=async()=>{
       dl.disabled=true
       try{await output(st,[[w,h]],'png',{images})}finally{if(ticket===stamp)dl.disabled=false}
     }
     use.onclick=()=>restoreWork(r,match===pos?-1:index)
   }catch{
     stage.textContent='无法读取完整画面，当前仅显示缩略图'
     const img=new Image();img.src=choices[i].src;stage.append(img)
   }
 }
 select(pos)
}
function importWorks(back){
 modal('导入成图','<label>批次名称<input id="importTitle" placeholder="例如：格斗群像" maxlength="60"></label><p>多选图片可放入同一批，随时切换、对比或恢复到画布。只保存成图，不含原来的提示词和角色素材。</p><input id="importFiles" type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="选择成图"><p><small>可选 1–4 张 PNG、JPG 或 WebP，单张不超过 20 MB，最长边 4096 像素。仅保存在本机。</small></p><div class="foot"><button id="importBack">返回记录</button><button class="primary" id="importSave" disabled>存入历史记录</button></div>')
 const picker=$('importFiles'),submit=$('importSave'),name=$('importTitle'),error=$('error')
 $('importBack').onclick=back
 picker.onchange=()=>{
   const n=picker.files.length
   error.textContent=n>4?'同一批最多选择 4 张成图':''
   submit.disabled=!n||n>4
 }
 submit.onclick=async()=>{
   const files=Array.from(picker.files)
   const title=name.value.trim()||files[0].name.replace(/\.[^.]+$/,'')
   submit.disabled=picker.disabled=true
   error.textContent=''
   try{
     const items=[]
     for(const file of files){
       if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('请选择 20 MB 以内的 PNG、JPG 或 WebP')
       const bg=await new Promise((resolve,reject)=>{
         const reader=new FileReader()
         reader.onload=()=>resolve(reader.result)
         reader.onerror=()=>reject(Error('无法读取图片'))
         reader.readAsDataURL(file)
       })
       const images=await reviewImages({bg}),im=images.get(bg),w=im.naturalWidth,h=im.naturalHeight
       if(!w||!h||Math.max(w,h)>4096||w*h>12e6)throw Error('图片最长边不能超过 4096 像素，且总像素不能超过 1200 万')
       const idx=sizes.findIndex(([x,y])=>x===w&&y===h)
       const st={...aiStart(),generated:true,bg,size:Math.max(0,idx),custom:idx<0?[w,h]:null,count:String(files.length)}
       items.push({st,src:preview(st,360,{images}).canvas.toDataURL('image/jpeg',.86)})
     }
     if(!submit.isConnected||!dialog.open)return
     const r={...items[0],batch:items,focus:0,title,time:Date.now(),kind:'work',id:'work:'+uuid(),source:'导入成图'}
     await store('put',r)
     if(submit.isConnected&&dialog.open)showRecord(r,()=>recent(),[recordSummary(r)])
   }catch(e){error.textContent=e.message||'导入失败，请检查图片格式';submit.disabled=picker.disabled=false}
 }
}
async function openFolder(){await recent()}
$('openFolder').onclick=openFolder
async function recent({fav=false,query='',top=0,draftMode=false}={}){
 if(library&&dirty)await flushDraft()
 modal('历史记录','<div class="sheet recordFilters"><button id="every">全部作品</button><button id="showDrafts">草稿</button><button id="heart">仅收藏</button><button id="importWorks">'+icon('upload')+'导入成图</button><button id="historyFolder">我的作品</button><input id="workSearch" type="search" aria-label="搜索历史记录" placeholder="搜索主题、模板或模型"></div><small><span id="libraryInfo"></span></small><div id="deliveryWarnings" role="status"></div><div id="works">正在读取…</div>',true)
 const grid=$('works'),search=$('workSearch'),warningBox=$('deliveryWarnings')
 if(library)api('library',{op:'delivery-warnings'}).then(warnings=>{
  if(!warningBox.isConnected||!warnings.length)return
  const label=document.createElement('p');label.textContent=warnings.length+' 份原图已保留，设计历史待补存，可按原号核对';warningBox.append(label)
  for(const warning of warnings){
   const row=document.createElement('div');row.className='row'
   const text=document.createElement('span');text.textContent=(warning.title||'设计稿')+' · '+warning.id
   const copy=document.createElement('button');copy.textContent='复制原号';copy.onclick=async()=>{try{await navigator.clipboard.writeText(warning.id);copy.textContent='已复制'}catch{toast('请复制原号 '+warning.id)}}
   const check=document.createElement('button');check.textContent='核对原任务';check.onclick=async()=>{check.disabled=true;try{const result=await api('result',{id:warning.id});text.textContent=(warning.title||'设计稿')+' · '+warning.id+' · '+(result.saveError||result.state)}catch(error){text.textContent=error.message+' · '+warning.id}finally{check.disabled=false}}
   row.append(text,copy,check);warningBox.append(row)
  }
 }).catch(()=>{if(warningBox.isConnected)warningBox.textContent='部分原图交付状态未能读取，请稍后刷新历史记录核对'})
 $('historyFolder').hidden=$('showDrafts').hidden=!library
 $('historyFolder').onclick=openFolder
 $('showDrafts').onclick=()=>recent({draftMode:true})
 $('showDrafts').classList.toggle('active',draftMode)
 $('libraryInfo').textContent=library?(draftMode?'每个编辑页独立保存。点击封面查看，恢复后可继续修改。':'作品保存到本人账号。点击封面查看候选，恢复后继续编辑。'):trial?'仅显示当前试用浏览器的作品，请及时导出。':'仅显示当前浏览器记录，请重启造境以启用本机作品库。'
 $('importWorks').onclick=()=>{
   const previous={fav,query:search.value,top:dialog.scrollTop,draftMode}
   importWorks(()=>recent(previous))
 }
 search.value=query
 const rows=await all(draftMode?'draft':'work',recordSummary)
 if(!grid.isConnected||!dialog.open)return
 function drawRows(){
   grid.replaceChildren()
   const q=search.value.trim().toLowerCase()
   $('every').classList.toggle('active',!fav&&!draftMode);$('heart').classList.toggle('active',fav)
   const visible=rows.filter(row=>(!fav||row.fav)&&[row.title,row.brief,row.layout,row.model,row.type].join(' ').toLowerCase().includes(q))
   for(const row of visible){
     const d=document.createElement('article');d.className='historyItem'
     d.innerHTML='<button class="openWork"><img alt="" loading="lazy"><span>查看大图 · '+row.count+' 张</span><strong>'+esc(row.title)+'</strong></button>'+
       '<small>'+esc(new Date(row.time).toLocaleString())+' · '+esc(row.lastExport||row.type)+'</small><div class="row"><button>'+(row.fav?'取消收藏':'收藏')+'</button><button>删除</button><button class="active">复用</button></div>'
     d.querySelector('img').src=row.src
     const [open,like,del,reuse]=d.querySelectorAll('button')
     if(draftMode){like.hidden=true;reuse.textContent='继续编辑';del.hidden=row.id===draftId}
     const get=async()=>{
        const r=await store('get',row.id)
        if(!r)throw Error('记录已移除，请重新打开历史记录')
        return r
     }
     open.onclick=async()=>{
       const r=await get(),top=dialog.scrollTop
       if(grid.isConnected&&dialog.open)showRecord(r,()=>recent({fav,query:search.value,top,draftMode}),visible)
     }
     like.onclick=async()=>{
       const r=await get();r.fav=!r.fav;await store('put',r);row.fav=r.fav;drawRows()
     }
     del.onclick=async()=>{
       if(!confirm(draftMode?'删除这份草稿？已保存的作品会保留。':'从作品库移除这批候选及关联参考？我的作品中的原图和独立草稿会保留。'))return
       await store('delete',row.id);if(batchId===row.id){batchId='';rememberBatch()}rows.splice(rows.indexOf(row),1);drawRows()
     }
     reuse.onclick=async()=>{const r=await get();if(grid.isConnected)await restoreWork(r)}
     grid.append(d)
   }
   if(!grid.children.length)grid.innerHTML='<p>'+(q?'没有匹配的作品':fav?'暂无收藏':draftMode?'暂无草稿，修改画面后会自动保存。':'暂无记录。生成完成后会自动保存到这里。')+'</p>'
 }
 $('every').onclick=()=>{if(draftMode)return recent();fav=false;drawRows()};$('heart').onclick=()=>{if(draftMode)return recent({fav:true});fav=true;drawRows()}
 search.oninput=drawRows;drawRows();dialog.scrollTop=top
}
$('history').onclick=()=>recent()
dialog.addEventListener('close',()=>{if(!dialog.open&&dialog.querySelector('#works,#review'))dialog.replaceChildren()})
$('suite').onclick=()=>openExport(true)
$('export').onclick=()=>openExport(false)
async function openExport(suite){
 const original=s,background=s.bg?await image(s.bg):null
 if(original!==s)return
 const picks=suite?slots.map(([,w,h])=>[w,h]):[dims(s),...sizes.filter(a=>a.join()!==dims(s).join())]
 const name=i=>(suite?slots[i][0]+'　':'')+picks[i].join(' × ')+(!i&&!suite?'　当前尺寸':'')
 const rows=picks.map((dim,i)=>'<div class="proofRow"><input type="checkbox" aria-label="导出 '+name(i)+'" '+(suite||!i?'checked':'')+'><button type="button" aria-pressed="false">'+name(i)+'<small>预览</small></button></div>').join('')
 modal(suite?'导出套图 · 大厅背景隐藏叠加文字':s.hall?'导出大厅背景 · 保留渐变，无界面':'导出画面',
 '<div class="grid"><div><select aria-label="格式" id="format"><option value="png">PNG · 高清</option><option value="jpg">JPG · 轻量</option><option value="psd">PSD · 分层像素稿</option></select><p>点尺寸预览，勾选要导出的图片</p><div id="dimensions">'+rows+
 '</div></div><div id="proofSide"><div id="proof"></div><small id="proofText"></small>'+
 '<div id="cropTools" hidden><div class="row"><label for="cropRange" id="cropLabel"></label><output id="cropValue"></output><button id="autoCrop">恢复自动</button></div><input id="cropRange" type="range" min="0" max="100"><small>仅调整当前规格，取景随下载保存到作品。</small></div></div></div>'+
 '<div class="sheet"><label><input id="bare" type="checkbox">隐藏叠加文字</label><label><input id="mark" type="checkbox">加预览水印</label><label><input id="bleed" type="checkbox">预览安全区</label></div><p id="layers"></p><details><summary>导出说明</summary><p>导出尺寸是画布尺寸。隐藏文字只影响编辑器叠加的图文，原图内文字仍会保留。PSD 使用像素图层。</p></details><details><summary>商用授权检查清单</summary><p>请核对角色、字体、素材、Logo 与品牌授权，检查活动日期、广告表述、印刷出血及清晰度。安全辅助线不写入成图。</p></details><div class="foot"><small role="status" id="exportInfo"></small><button id="exportSaveAsset">当前画面存入素材</button><button id="dl" class="primary">下载</button></div>',true)
 dialog.classList.add('proofDialog')
 $('exportSaveAsset').onclick=async()=>{const button=$('exportSaveAsset');button.disabled=true;button.textContent='正在保存…';try{await $('siteSaveAsset').onclick()}finally{button.disabled=false;button.textContent='当前画面存入素材'}}
 if(s.hall&&!suite){$('bare').checked=true;$('bare').disabled=true}
 const checks=[...$('dimensions').querySelectorAll('input')],views=[...$('dimensions').querySelectorAll('button')]
 const crops={...s.crops},range=$('cropRange'),info=$('exportInfo')
 let active=0,crop=null,frame=0,changed=false
 function count(){
   const n=checks.filter(x=>x.checked).length
   $('dl').disabled=!n;$('dl').textContent=n>1?'下载 ZIP · '+n+' 张':'下载'
   info.textContent=n?'已选 '+n+' 张':'请至少选择一个尺寸'
 }
 function proof(i=active){
   if(!range.isConnected||!dialog.open)return
   active=i
   const dim=picks[i],st={...(suite?slotState(s,i):{...s,custom:dim}),crops}
   views.forEach((btn,j)=>{
     btn.setAttribute('aria-pressed',String(i===j));btn.parentElement.classList.toggle('selected',i===j)
     btn.lastChild.textContent=i===j?'预览中':'预览'
   })
   crop=background?cropPosition(st,background):null
   $('cropTools').hidden=!crop?.axis
   if(crop?.axis){
     $('cropLabel').textContent=crop.axis==='x'?'左右取景':'上下取景'
     range.value=crop.value
     $('cropValue').value=(Object.hasOwn(crops,crop.key)?'':'自动 ')+crop.value+'%'
   }
   const pr=preview(st,640,{safe:$('bleed').checked,watermark:$('mark').checked,bare:$('bare').checked,layers:true})
   $('proof').replaceChildren(pr.canvas)
   $('proofText').textContent=name(i)+'　'+pr.warning+(crop?.axis?' 请核对主体和文字位置。':'')
   $('layers').textContent='当前图层　'+pr.layers.map(l=>l.name).join('、')+(s.bg?'。背景图里的角色与特效保持合并。':'')
 }
 range.oninput=()=>{
   crops[crop.key]=+range.value;changed=true
   if(!frame)frame=requestAnimationFrame(()=>{frame=0;proof()})
 }
 $('autoCrop').onclick=()=>{delete crops[crop.key];changed=true;proof()}
 checks.forEach(b=>b.onchange=count)
 views.forEach((b,i)=>b.onclick=()=>proof(i))
 for(const id of ['format','bare','mark','bleed'])$(id).onchange=()=>proof()
 proof();count()
 $('dl').onclick=async()=>{
   const list=picks.filter((_,i)=>checks[i].checked),format=$('format').value,btn=$('dl')
   if(format==='psd'&&list.reduce((n,[w,h])=>n+w*h,0)>12500000)return toast('PSD 总像素较大，请分批导出')
   const body=$('modalBody'),close=$('close')
   btn.disabled=body.inert=close.disabled=true;btn.textContent='正在准备…'
   const keep=e=>e.preventDefault()
   dialog.addEventListener('cancel',keep)
   try{
     const exported={...s,crops}
     await output(exported,list,format,{suite,watermark:$('mark').checked,bare:$('bare').checked,progress:(i,n)=>{info.textContent='正在导出 '+i+' / '+n}})
     if(changed){checkpoint();s.crops=crops;draw();refreshStrip()}
     const row=await save(s,batch,'','导出');row.lastExport=format.toUpperCase()+' '+list.map(x=>x.join('×')).join(' / ');await store('put',row)
     dialog.close();toast('已生成下载文件')
   }finally{dialog.removeEventListener('cancel',keep);body.inert=close.disabled=false;count()}
 }
}
let routes=[],preferred='',hasLibrary=false
async function channels(applied){
 const status=await api('status')
 hasLibrary=status.library===1
 $('settings').hidden=true
 routes=[...(status.routes||[])]
 if(status.pool??status.ai)routes.push({id:'ai',label:'管理员账号池'})
 if(status.local)routes.push({id:'local',label:'仅本机工作流'})
 if(!routes.length)routes.push({id:'none',label:'暂无可用 AI 引擎'})
 $('mode').replaceChildren(...routes.map(a=>new Option(a.label,a.id)),new Option('手动排版','layout'))
 $('mode').lastChild.hidden=true
 const last=applied||localStore.getItem('kv-engine')
 const found=routes.find(a=>a.id===last)
 preferred=found?.id||routes[0].id
 if(applied)localStore.setItem('kv-engine',applied)
 if(!found&&last){routes.push({id:last,label:'原模型当前不可用'});preferred=last}
 setMode(mode==='layout'?'layout':preferred)
}
function setMode(id){
 const manual=id==='layout',engine=routes.find(a=>a.id===id)
 mode=id;$('mode').value=id
 modeTab(manual?1:0)
 const controls=$('controls')
 if(controls.dataset.manual!==String(manual)){
   controls.dataset.manual=String(manual)
   const order=manual?'sizeFields copyFields sourceFields styleFields hallControls themeFields compositionPick ideaPanel directionPanel advanced':'themeFields sourceFields ideaPanel compositionPick sizeFields directionPanel hallControls styleFields copyFields advanced'
   for(const name of order.split(' '))controls.append($(name))
   controls.scrollTop=0
 }
 document.body.classList.toggle('ai',!manual)
 $('manualTab').classList.toggle('active',manual)
 $('aiTab').classList.toggle('active',!manual)
 $('mode').disabled=manual
 const current=routes.find(r=>r.id===(manual?preferred:id))
 const blank=!current||current.id==='none'
 $('engineName').textContent=blank?'页面设置':current.label
 $('engineState').textContent=blank?'未连接':current.verified?'已连接':current.verified===false?'已保存':'已启用'
 $('mobileMode').textContent=manual?'手动排版':trial&&!trial.ai?'构图方案':'AI 生成'
 $('mobileEngine').textContent=manual?'本地':trial&&!trial.ai?'访客':blank?'未连接':$('engineState').textContent+' · '+current.label
 $('mobileEngine').title=$('mobileEngine').textContent
 $('engineState').className=current?.verified?'ready':''
 $('engine').title=blank?'页面设置':current.label+' · '+(current.model||'')
 $('enginePick').textContent=manual?'手动排版':blank?'选择生图引擎 ›':current.label+' ›'
 $('mode').hidden=manual||routes.length===1
 $('enginePick').hidden=!$('mode').hidden
 $('enginePick').disabled=manual
 $('network').classList.toggle('missing',id==='none')
 $('network').textContent=manual?'手动编辑、预览与导出免费':id==='none'?'请在页面设置中选择可用模型。':id==='local'?'主题和参考图仅发送到本机工作流':(engine?.model?engine.model+' · ':'')+'主题和所选图片将联网处理，可能计费'
 $('generate').innerHTML=icon('spark')+(manual?'生成排版方案':'AI 一键生成')
 if(!manual&&trial&&current?.model==='手动导入'){
   $('generate').textContent='准备 Codex 素材并导入成图'
   $('network').textContent='手动交接 · 不自动调用账号，需在 Codex 中生成'
   $('engineState').textContent='手动交接'
 }
 $('generate').disabled=false
 if(id==='none')$('generate').innerHTML=icon('spark')+'连接生图账号'
 $('refresh').innerHTML=icon('refresh')+(manual?'换一批':'AI 再生成')
 if(trial&&!trial.ai&&!manual){
   $('generate').textContent='查看构图方案'
   $('network').textContent='本次开放构图预览，可切到手动排版试用素材和导出'
 }
 $('refresh').disabled=id==='none'
 $('network').title=manual?'':engine?.label||''
}
$('mode').onchange=()=>{
 preferred=$('mode').value;localStore.setItem('kv-engine',preferred)
 setMode(preferred);sync()
}
$('manualTab').onclick=()=>{
 if(mode==='layout')return
 if(!past.length&&!s.generated&&!s.brief&&!s.ideas?.length&&!s.heroes.length&&!s.refs.length&&!s.temp&&!s.bg)s=init()
 else{if(s.heroes?.length&&!s.generated){s.role=s.heroes[0]}s.count=String(Math.max(2,+s.count))}
 setMode('layout');sync();markEdit()
}
$('aiTab').onclick=()=>{
 if(mode!=='layout')return
 if(!past.length&&!s.generated&&!s.temp&&!s.bg&&!s.role&&!s.brief&&!s.ideas?.length&&!s.refs.length)s=aiStart()
 else{s.count='1';if(s.title===samples[s.tpl])s.title='';if(s.sub===taglines[s.tpl])s.sub=''}
 $('copyFields').open=false
 $('hallSettings').open=true
 setMode(preferred);sync();markEdit()
}
$('settings').hidden=true
function lock(yes){
 for(const el of [$('left'),$('center'),document.querySelector('.scroll'),document.querySelector('header'),$('workMode'),$('mode')])el.inert=yes
 if(yes)$('generate').textContent='停止后续提交'
 else setMode(mode)
 $('count').disabled=yes
 if(yes)pane('right')
}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function clearPendingOriginal(id,ctx){
 if(!db)return
 const key=ctx.storageKey
 if(!key)return
 const original=await browserStore('get',key)
 if(original?.task===id)await browserStore('delete',key)
}
function appendItemFeedback(container,result){
     const states={prepared:'费用待确认',queued:'排队中',running:'生成中',succeeded:'已生成',failed:'生成失败',cancelled:'已取消',rejected:'未受理',closed:'已结束未生成',uncertain:'结果待核对',pending_reconciliation:'结果待核对',unknown:'提交结果待确认'}
     for(const item of result.items||[]){
      const row=document.createElement('p')
      const state=item.delivered?'已交付':item.deliveryError?'成图交付待核对':states[item.state]||'原任务状态待核对'
      const reason=item.deliveryError||item.error||(item.state==='failed'?'原因未知':'')
      row.textContent='第 '+(item.index+1)+' 张'+(item.name?' · '+item.name:'')+'：'+state+(reason?' · '+reason:'')
      container.append(row)
     }
}
function appendDeliveredOriginals(container,result){
 for(const [outputIndex,src] of (result.images||[]).entries()){
  // Delivered images are compacted; only the server mapping identifies the original child.
  const index=result.imageIndexes?.[outputIndex]
  const number=Number.isInteger(index)&&index>=0?index+1:null
  const label=number?'第 '+number+' 张原图':'原图'
  const box=document.createElement('div'),picture=document.createElement('img'),save=document.createElement('button')
  picture.src=src;picture.alt='已交付'+label;picture.style.cssText='width:100%;object-fit:contain'
  save.textContent='下载'+label
  save.onclick=()=>{
   // The authenticated result already contains the original bytes. CSP disallows fetch(data:).
   const link=document.createElement('a')
   const extension=src.startsWith('data:image/jpeg;')?'jpg':src.startsWith('data:image/webp;')?'webp':'png'
   link.download='造境原图'+(number?'-'+number:'')+'.'+extension
   link.href=src
   link.click()
  }
  box.append(picture,save);container.append(box)
 }
}
function showRecovery(resp,id,ctx){
 ctx.storageKey??=activeKey()
 $('status').textContent=resp.saveError||resp.error||resp.state||'原任务待核对'
 const ownsDraft=ctx.storageKey===activeKey()
 refreshPreparedQuote=null
 const recoverQuote=ownsDraft&&ctx.phase==='quoting'&&!!ctx.quoteInput
 const button=document.createElement('button');button.textContent=recoverQuote?'恢复原报价':resp.prepared&&ownsDraft?'继续确认本次费用':'核对原任务'
 button.onclick=()=>run({...ctx,resume:id,confirmPrepared:!!resp.prepared,recoverQuote});$('status').append(button)
 if(ownsDraft&&(resp.prepared||recoverQuote)){
  const note=document.createElement('span')
  button.before(note)
  const requote=resp.prepared?document.createElement('button'):null
  if(requote){
   requote.textContent='重报未受理项'
   requote.onclick=()=>run({...ctx,resume:id,requote:true})
   $('status').append(requote)
  }
  refreshPreparedQuote=()=>{
   const changed=!sameOriginal(ctx)
   button.disabled=changed
   if(requote)requote.disabled=changed
   note.textContent=changed?' · 当前稿已修改，请停止未受理项后按新稿报价。':''
  }
  refreshPreparedQuote()
 }
 if(resp.prepared||ctx.phase==='quoting'||resp.quotePreparing){
  const stop=document.createElement('button');stop.textContent=ctx.phase==='quoting'?'停止未受理报价':'停止未受理项'
  stop.onclick=async()=>{
   stop.disabled=true;stop.textContent='正在停止并核对…'
   try{
    await api('cancel',{id})
    const result=await api('result',{id})
    if(result.stopped&&result.done&&!result.unknown&&!result.prepared&&!result.saveError&&!result.deliveryPending){
     await clearPendingOriginal(id,ctx)
     if(activeKey()===ctx.storageKey&&stop.isConnected){
      refreshPreparedQuote=null
      $('status').textContent='已停止未受理报价，当前输入保留，可修改后继续生成'+(result.images?.length?'；原结果保留在历史记录':'')
     }else toast('原草稿的未受理报价已停止，当前草稿保持')
    }else if(stop.isConnected)showRecovery(result,id,ctx)
   }catch(error){stop.disabled=false;stop.textContent='停止未受理报价';toast(error.message)}
  }
  $('status').append(stop)
 }
 if(resp.items?.length)appendItemFeedback($('status'),resp)
 if(resp.images?.length){
  const view=document.createElement('button');view.textContent='查看已交付 '+resp.images.length+' 张'
  view.onclick=()=>{
   modal('已交付原图','<p>其余结果仍按原号核对。</p><div id="deliveredPictures" class="grid"></div>',true)
   appendDeliveredOriginals($('deliveredPictures'),resp)
  }
  $('status').append(view)
 }
}
function effectiveSettings(routeId,st){
 const settings=generationSettings(routeId)
 if(!st.comboEdited)return settings
 const [w,h]=dims(st),route=siteStatus.routes.find(r=>r.id===routeId)
 const ratio=route.aspectRatios.find(value=>{
  const [a,b]=value.split(':').map(Number)
  return a*h===b*w
 })
 if(ratio)settings.aspectRatio=ratio
 return settings
}
function sameOriginal(ctx){
 if(!ctx.st)return true
 if(ctx.mode!==mode||ctx.quoteInput&&ctx.quoteInput.projectId!==selectedProject())return false
 if(ctx.quoteInput?.settings){
  if(!siteStatus.routes.some(route=>route.id===mode))return false
  if(JSON.stringify(ctx.quoteInput.settings)!==JSON.stringify(effectiveSettings(mode,s)))return false
 }
 const old=ctx.inputState||ctx.st,current=stamp()
 const uiOnly=['comboLocks','comboTitles','comboRoles','comboRoleName','comboEdited']
 return [...new Set([...Object.keys(old),...Object.keys(current)])].every(k=>
  uiOnly.includes(k)||old[k]===current[k]||JSON.stringify(old[k])===JSON.stringify(current[k]))
}
async function watch(id,confirmPrepared=false){
 while(true){
   const r=await api('result',{id})
   $('status').textContent=r.state
   if(r.prepared&&confirmPrepared){
     const accepted=await confirmQuote({...r.quote,requiresRequote:r.requiresRequote})
     if(!accepted)return r
     confirmPrepared=false;continue
   }
   if(r.done||r.unknown||r.prepared||r.deliveryPending||r.saveError)return r
   await pause(2200)
 }
}
function hallPrompt(st,regions,roles){
 const theme=[st.brief,ideaLabels(st)].join(' ')
 const [x,y,w,h]=regions[0]
 const center=Math.round(x+w*.5)
 const focus=st.temp?.hallLayout?'以自定义主体区中心（距左约'+center+'%，距顶约'+Math.round(y+h*.5)+'%）引导视线，其他预留区域降低细节。':
   '视觉焦点在画面中上方、横向距左约'+center+'%，左上角以安静的环境色衬托后续信息。'
 return [
   '主机大厅纯背景，单一连续的全幅场景，统一镜头、空间透视、材质与光源。'+focus+'位置只约束视觉重心，物体轮廓可自然跨越画面中线。',
   roles||/人物|角色|英雄|战士|射击|小队|格斗|拳击|功夫|跆拳道|摔跤|乱斗/.test(theme)?'脸部和关键动作清晰突出，前后人物高低错落，躯干、服饰和动作沿透视自然向下延续，避免多人齐腰截断。':'主体的结构和投影完整，随景深自然融入周围环境。',
   '让中景沿斜向透视延伸至画面底边，前景与中景自然穿插。以场景自身的材质、空气透视、地面投影和反射光逐渐收弱细节，保留暗处色相与空间层次。底边低对比，避免抢眼高光。',
   /爆炸|烟火|烟雾|射击|战场|硝烟/.test(theme)?'烟尘沿纵深散开，让火光的暖色余晖穿过烟尘落在前景，碎屑越靠近镜头越虚，避免横向排成一线。':'',
   '不要绘制横贯画面的遮挡物、台沿、深色挡板、上下分栏、纯色底块、黑边、渐变蒙版、文字、卡片或界面。整体压暗由程序完成。'
 ].filter(Boolean).join('\n')
}
function makePrompt(st,refTypes,action,shot,plan){
 const [w,h]=dims(st),roles=st.heroes?.length||0,regions=layout(st)
 const fixed=st.temp||st.hall||!st.autoLayout||group(st.tpl)===3
 const copy=[...(st.titleLocal?[]:[st.title,st.sub]),st.selling,st.date,st.cta].filter(Boolean).join(' / ')
 const hints={'意向':'仅借鉴情绪、色彩和光线，按新主题独立设计','场景':'参考环境特征与空间氛围，按主题重新设计场景','画风':'在基准图的画风维度内借鉴笔触和质感','构图':'参考机位、景深、视觉节奏，人物位置以所选模板为准','细节':'补充设定和道具细节，不额外增加人物','角色':'按这张设定图保持造型与服装'}
 const restyle=transfer(st,refTypes)
 if(restyle)hints['画风']='仅借鉴配色，人物比例和媒介遵循美术风格标签'
 const notes=refTypes.map((type,i)=>'图'+(i+1)+'：'+type+(i===styleSource(refTypes)&&!restyle?'，作为画风基准':'')+(Object.hasOwn(hints,type)?'，'+hints[type]:'')).join('。')
 if(action)return [
  '编辑第一张原图，画幅 '+w+' × '+h+'。保留原画风、原有内容与构图，只处理明确指定的变化。不要新增文字、边框或水印。',
  mediumGuide(st,refTypes),notes,st.hall?'延续中上部视觉中心，左上标题和下方卡列区域保持低干扰，场景自然过渡。':'',
  st.negative?'禁用：'+st.negative:'',action
 ].filter(Boolean).join('\n')
 return [
  '从零创作一张完整的高品质游戏或商业主视觉，统一光源、透视和故事场景，禁止拼贴、分屏、参考图边框、水印。',
  '用途为'+(st.hall?'主机游戏大厅背景':uses[group(st.tpl)])+'，画幅 '+w+' × '+h+'，画面铺满画布。',
  st.brief?.trim()?'创意主题：'+st.brief.trim():st.ideas?.length?'根据下列灵感标签设计完整主题、主体与故事场景。':'根据输入素材自行设计契合的场景、故事与光影。',
  ideaPrompt(st,shot.ignore,styleSource(refTypes)>=0&&!transfer(st,refTypes)),
  plan.text,
  !st.hall&&copy?'主题文案只作语义参考，稍后由程序独立排字：'+copy:'',
  st.hall||group(st.tpl)===3||copy||!st.brief?'请输出无字美术底图。':'除非主题明确要求出现文案，否则输出无字美术底图。',
  artDirection(st,refTypes),
  notes,notes?'不照搬意向图中的人物、文字、商标或排版。':'',roles?'若单张角色素材包含同一人的正面、侧面、背面，将其视为一个人的不同角度，仅用于还原同一造型，禁止复制三视图排版。共 '+roles+' 位指定角色，同一画面每位各出现一次，主角最突出，其余依次在两侧与后景自然互动，不串脸、不混服饰、不遗漏。逐一'+st.strength+'。':'',
  st.hall?hallPrompt(st,regions,roles):'',
  fixed&&!st.temp&&!st.hall?compositionNotes[st.tpl]:'',
  st.hall?'':fixed?'遵从构图 '+composition(regions)+(roles?'，所有角色组成一个主体群，保留安全区。':'，保留安全区，主体根据主题决定，无需强加人物。'):'按上述镜头与构图方案组织层次，突出视觉中心。',
  !st.hall&&(fixed||copy||st.logo)?'区域百分比 [左,上,宽,高]，主体群按主体区取景，其他信息区保持简洁，勿绘制框线。'+JSON.stringify(Object.fromEntries(boxes.slice(0,4).map((b,i)=>[b,regions[i]]).filter((_,i)=>i?fixed||copy||st.logo:fixed))):'',
  st.temp?.description,st.negative?'禁用：'+st.negative:''
 ].filter(Boolean).join('\n')
}
async function prepareReferences(pics,ctx,route){
 const limit=Math.max(0,(route?.maxReferenceImages??10)-Number(!!ctx.base)-Number(!!ctx.mask))
 if(pics.length>limit)throw Error('当前模型最多支持 '+(route?.maxReferenceImages??10)+' 张参考图，请保留输入并调整素材或模型')
 return pics
}
async function normalizePic(src){
 const im=await image(src),k=Math.min(1,1280/Math.max(im.width,im.height)),a=canvas(Math.round(im.width*k),Math.round(im.height*k))
 a.getContext('2d').drawImage(im,0,0,a.width,a.height);return a.toDataURL()
}
function priorCandidates(ctx){
 if(!ctx.append)return []
 if(ctx.refine&&ctx.st.bg&&!batch.some(x=>x.st.bg===ctx.st.bg))return [...batch,{st:ctx.st,src:thumb(ctx.st)}]
 return [...batch]
}
async function finish(variants,ctx={},source='本地排版',id){
 if(!variants.length)return
 checkpoint()
 if(ctx.append&&selected>=0&&batch[selected]?.st.bg===s.bg)drafts={...drafts,[selected]:stamp()}
 batch=priorCandidates(ctx)
 if(!ctx.append)drafts={}
 selected=batch.length
 for(const st of variants){await loadState(st);batch.push({st,src:thumb(st)})}
 showSlots=false;s=copy(variants[0]);await loadState(s);sync();pane('center');await save(s,batch,'',source,id)
}
async function completeAI(resp,ctx){
 if(resp.images.length){
   const result=[]
   for(const [outputIndex,src] of resp.images.entries()){
    const im=await image(src)
    let bg=src
    if(ctx.base&&ctx.mask){
      const base=await image(ctx.base),mask=await image(ctx.mask),a=canvas(base.width,base.height),c=a.getContext('2d')
      drawFit(c,im,0,0,a.width,a.height,true)
      c.globalCompositeOperation='destination-out';c.drawImage(mask,0,0)
      c.globalCompositeOperation='destination-over';c.drawImage(base,0,0)
      bg=a.toDataURL()
    }
    result.push({...ctx.st,role:'',bg,crops:{},generated:!!ctx.mode||!!ctx.st.generated,engine:ctx.mode||'',generation:{...ctx.generation,...ctx.plans?.[resp.imageIndexes?.[outputIndex]??result.length]}})
   }
   if(ctx.st.hall)setLayout(false)
   await finish(result,ctx,ctx.refine?'针对性优化':ctx.mask?(ctx.action?.includes('重绘')?'局部重绘':'扩图'):'AI 成图',library&&job?.id?'work:'+job.id:undefined)
 }
 if(resp.error){
   toast(resp.state+'：'+resp.error)
   $('status').textContent=resp.error

 }else if(resp.images.length)toast('已生成并保存至历史记录')
 else{toast(resp.state||'本次未生成图片');$('status').textContent=resp.state||'本次未生成图片'}
}
let checkingDraftTasks=false
async function run(opts={}){
 if(checkingDraftTasks)return
 if(!opts.resume&&!job&&mode!=='layout'){
  const checkedDraft=draftId,checkedKey=activeKey()
  refreshPreparedQuote=null
  checkingDraftTasks=true;$('generate').disabled=true;$('status').textContent='正在核对本稿原任务…'
  try{
   if(db){
    const original=await browserStore('get',checkedKey)
    if(draftId!==checkedDraft)return
    if(original?.task){
     const ctx={...original.ctx,storageKey:checkedKey}
     let result
     try{result=await api('result',{id:original.task,readOnly:true});if(draftId!==checkedDraft)return}catch(error){showRecovery({error:error.message},original.task,ctx);return}
     if(result.done&&!result.unknown&&!result.prepared&&!result.deliveryPending&&!result.saveError)await clearPendingOriginal(original.task,ctx)
     else{showRecovery(result,original.task,ctx);return}
    }
   }
   const active=await api('result',{action:'active',draftId:checkedDraft})
   if(draftId!==checkedDraft)return
   if(active.some(task=>task.active)){$('status').textContent='本稿有未完成的原任务，请先核对，或新建独立草稿';await showDraftTasks(active);return}
  }catch(error){$('status').textContent=error.message;toast(error.message);return}
  finally{checkingDraftTasks=false;$('generate').disabled=false}
 }

 if(opts.resume&&(opts.confirmPrepared||opts.recoverQuote||opts.requote)&&!sameOriginal(opts)){
   showRecovery({prepared:true,state:'保留原报价，未提交'},opts.resume,opts)
   return
 }
 if(opts.resume&&job&&job.id!==opts.resume)return toast('正在处理当前任务，请稍后核对其他原号')
 if(job){job.cancelled=true;if(job.id)await api('cancel',{id:job.id});return}
 const ctx={st:stamp(),n:+s.count,mode,...opts},st=ctx.st
 if(!opts.resume&&(ctx.base||ctx.st.hall||opts.st))ctx.inputState=stamp()
 ctx.storageKey??=activeKey()
 if(opts.resume&&ctx.storageKey!==activeKey()){
  try{const original=await api('result',{id:opts.resume});showRecovery({...original,error:'原任务属于另一草稿，已按原稿保存结果，请从历史记录打开原稿后继续'},opts.resume,ctx)}catch(error){toast(error.message)}
  return
 }
 if(st.hall&&!st.hallBlend&&!ctx.base&&!ctx.resume)updateHallFinish(st,'scene')
 if(!opts.resume&&ctx.mode!==mode)return toast('出图方式已变化，请用当前引擎重新生成')
 if(!opts.resume&&ctx.mode==='none')return trial&&!trial.ai?$('planView').click():$('connect').click()
 if(ctx.mode!=='layout'&&!ctx.base&&!opts.resume&&!st.heroes?.length&&!st.refs.length&&!st.brief?.trim()&&!ideaItems(st).length&&(st.titleLocal||!st.title&&!st.sub)&&!st.selling&&(!st.bg||st.generated)){
   $('brief').focus();return toast('选择灵感标签、输入主题或上传素材即可生成')
 }
 if(!ctx.resume&&ctx.mode==='layout'&&st.refs.length&&!confirm('本地排版不会调用 AI 参考图。要直接排版吗？若需使用图片，请选择换背景、换角色或叠加。'))return

 refreshPreparedQuote=null
 job={};lock(true);$('status').textContent='正在准备画面…'
 try{
   if(ctx.mode==='layout'){
    await pause(350);if(job.cancelled)return
    const variants=Array.from({length:ctx.n},(_,i)=>({...st,seed:st.seed+1+i,theme:(st.theme+i)%8,...(st.edition&&i%2?{lettering:st.lettering==='clean'?'pop':'clean'}:{}),...(st.hall&&i?{hallFade:[40,31,48,36][i],hallDepth:[78,82,70,75][i],hallTint:['#111738','#100e29','#102841','#280f38'][i]}:{}),...(st.bg&&!st.hall&&!st.temp&&i?{temp:{name:'排版变体',boxes:layout({...st,tpl:[8,4,3][i-1]})}}:{})}))
    await finish(variants);toast('已完成本地排版，未调用 AI');return
   }
   let id=opts.resume
   if(!id){
     const route=routes.find(r=>r.id===ctx.mode)
     const pics=ctx.refine?[]:await prepareReferences(inputPictures(st,ctx.base),ctx,route)
     if(new Set(pics.map(pic=>pic.src)).size!==pics.length)throw Error('角色或参考图重复，请保留一份并检查参考用途')
     const images=[],referenceAssets=[]
     for(const p of pics){images.push(await normalizePic(p.src));const ref=library?.reference(p.src);referenceAssets.push({assetId:ref?.$pic,referenceImageId:ref?.$referenceImageId,label:p.type})}
     const types=pics.map(x=>x.type)
     if(ctx.base){images.unshift(ctx.base);referenceAssets.unshift(null);types.unshift(ctx.refine?'待修改的整幅原图，保持原角色身份':'待修改的原图，保持未指定区域不变')}
     const [w,h]=dims(st),k=1216/Math.max(w,h)
     if(job.cancelled)return
     let selection
     if(ctx.mask){
       const rev=await image(ctx.mask),area=canvas(rev.width,rev.height),pen=area.getContext('2d')
       pen.fillStyle='white';pen.fillRect(0,0,area.width,area.height);pen.drawImage(rev,0,0)
       selection=area.toDataURL()
     }
     const shot=shotDirection(st)
     const plans=ctx.retryPlans||Array.from({length:ctx.n},(_,i)=>{
       const plan=shot.plan(i,ctx.n)
       const name=ctx.refine?'针对性优化':ctx.action?(ctx.action.includes('重绘')?'局部重绘':'扩图'):plan.name
       return {name,prompt:makePrompt(st,types,ctx.action,shot,plan)}
     })
     if(plans.some(p=>p.prompt.length>6000))throw Error('描述过长，请精简主题或构图说明')
     ctx.plans=plans
     const prompt=plans[0].prompt
     const anchor=styleSource(types)
     ctx.generation={engine:route?.label,model:route?.model,prompt,action:ctx.action,
       medium:anchor<0?'':'图'+(anchor+1)+' · '+types[anchor]+' · '+({'3d':'锁定 3D','2d':'锁定 2D','preset':'按标签转绘'}[st.medium]||'跟随素材'),
       background:!ctx.base&&!st.generated&&st.bg&&!st.refs.some(x=>x.src===st.bg)?st.bg:undefined}
     if(library&&dirty&&!await flushDraft())throw Error('草稿保存失败，未提交生图。请重试保存。')
     const archive=library?await library.pack({st,mode:ctx.mode,generation:ctx.generation,title:ideaLabels(st)||compositionTitle(st),previous:priorCandidates(ctx)}):undefined
     if(job.cancelled)return
     if(!selectedProject())throw Error('请在页面设置选择项目后继续生成')
     if(!db)throw Error('浏览器存储不可用，请启用站点存储后生成，当前画面保留')
     id=ctx.requestId||uuid();ctx.requestId=id;job.id=id
     ctx.phase='quoting'
     ctx.quoteInput={requestId:id,draftId:ctx.storageKey.slice('task:'.length),projectId:selectedProject(),settings:effectiveSettings(ctx.mode,st),referenceAssets,archive,images,mask:ctx.mask,selection,count:ctx.n,w:w*k,h:h*k,prompt,plans,negative:st.negative}
     await browserStore('put',{id:ctx.storageKey,kind:'task',ctx,task:id})
     const quote=await api('quote',ctx.quoteInput)
     if(job.cancelled||!sameOriginal(ctx)){
      showRecovery({prepared:true,state:'输入已变化或已停止，原报价未确认'},id,ctx)
      return
     }
     ctx.phase='prepared'
     await browserStore('put',{id:ctx.storageKey,kind:'task',ctx,task:id})
     const result=await confirmQuote(quote)
     if(!result){showRecovery({state:'费用待确认',prepared:true},id,ctx);return}
     id=result.id
   }
   job.id=id
   if(opts.recoverQuote&&ctx.quoteInput){
     await browserStore('put',{id:ctx.storageKey,kind:'task',ctx,task:id})
     const quote=await api('quote',ctx.quoteInput);ctx.phase='prepared'
     await browserStore('put',{id:ctx.storageKey,kind:'task',ctx,task:id})
     const accepted=await confirmQuote(quote)
     if(!accepted){showRecovery({prepared:true,state:'费用待确认'},id,ctx);return}
   }
   if(opts.requote){const quote=await api('quote',{requestId:id,action:'requote'});if(!await confirmQuote(quote)){showRecovery({prepared:true,state:'费用待确认'},id,ctx);return}}
   if(job.cancelled)await api('cancel',{id})
   sessionStore.setItem(tabKey,draftId)
   if(db&&!trial)await browserStore('put',{id:ctx.storageKey,kind:'task',ctx,task:id}).catch(()=>toast('本机存储不足，请保留当前页面等待出图'))
   const resp=await watch(id,opts.confirmPrepared)
   if(resp.unknown||resp.prepared||resp.deliveryPending||resp.saveError){showRecovery(resp,id,ctx);return}
   if(!sameOriginal(ctx)){
     showRecovery({...resp,state:'原任务已更新，当前稿保留，请从历史查看'},id,ctx)
     await clearPendingOriginal(id,ctx)
     return
   }
   if(library&&resp.images.length&&!resp.saveError)await library.store('get','work:'+id)
   await completeAI(resp,ctx)
   appendItemFeedback($('status'),resp)
   await clearPendingOriginal(id,ctx)
   await api('release',{id}).catch(()=>{})
 }catch(e){$('status').textContent=e.message;toast(e.message);if(job?.id)showRecovery({error:e.message},job.id,ctx)}
 finally{
  job=null;lock(false)
  const status=$('status')
  if(!status.childElementCount&&(status.textContent.startsWith('正在')||['完成','已取消'].includes(status.textContent)))status.textContent=''
 }
}
$('generate').onclick=$('refresh').onclick=()=>run()
$('extend').onclick=()=>{
 const original=preview(s,Math.max(...dims(s)),{base:true}).canvas
 modal('扩图与适配','<label>目标画幅<select id="outSize">'+sizes.map(([w,h],i)=>'<option value="'+i+'">'+w+' × '+h+'</option>').join('')+'</select></label><div id="extendPreview"></div><p>保留中心原图和原始比例，文字重新排版。可用虚化背景补边，或通过已启用的 AI 通道生成缺失区域。</p><div class="foot"><button id="blurFill">本地虚化补边</button><button class="primary" id="aiFill">AI 扩图</button></div>')
 const [w,h]=dims(s);$('outSize').value=w>h?'1':'0'
 let state,base,mask,out
 function adapt(){
    const idx=+$('outSize').value,[W,H]=sizes[idx],ratio=Math.min(W/original.width,H/original.height)
    state={...stamp(),hall:false,custom:null,size:idx,role:''}
    base=canvas(W,H);drawFit(base.getContext('2d'),original,0,0,W,H)
    mask=canvas(W,H);const m=mask.getContext('2d'),bw=original.width*ratio,bh=original.height*ratio
    m.fillRect(Math.floor((W-bw)/2),Math.floor((H-bh)/2),Math.ceil(bw),Math.ceil(bh))
    out=canvas(W,H);const c=out.getContext('2d');c.filter='blur('+Math.round(Math.min(W,H)*.03)+'px)'
    drawFit(c,original,-200,-200,W+400,H+400,true);c.filter='none';c.drawImage(base,0,0)
    $('extendPreview').replaceChildren(out)
    $('aiFill').disabled=$('blurFill').disabled=Math.abs(W/H-w/h)<.001
 }
 $('outSize').onchange=adapt;adapt()
 $('blurFill').onclick=async()=>{dialog.close();await finish([{...state,bg:out.toDataURL(),crops:{}}],{},'本地扩图');toast('已适配画幅，可撤销')}
 $('aiFill').onclick=()=>{
   if(mode==='layout')return toast('先在主界面选择已启用的 AI 通道')
   dialog.close();run({st:state,n:1,base:base.toDataURL(),mask:mask.toDataURL(),action:'仅补齐透明边缘，延续画面风格，不改变原图主体。'})
 }
}
$('paint').onclick=async()=>{
 const st=stamp(),base=preview(st,Math.min(2560,Math.max(...dims(st))),{base:true}).canvas,a=canvas(base.width,base.height),c=a.getContext('2d'),mask=canvas(a.width,a.height),m=mask.getContext('2d')
 modal('局部重绘','<p>在底图上涂抹，红色为影响范围。文案和 Logo 始终独立保留。'+(mode==='layout'?'当前为本地模式，可用另一张图片替换选区。':'AI 会接收底图和画面要求。')+'</p><div id="maskSpot"></div><div class="sheet"><label>画笔<input type="range" id="brush" min="5" max="200" value="70"></label><button id="maskReset">清空</button><button id="maskRole">选主体区</button><button id="maskBg">选背景区</button>'+(st.hall?'<button id="maskHall">大厅过渡</button>':'<button id="maskText">选标题区</button>')+'</div><label>修改要求<input id="change" placeholder="例如：把远处山峰改为雪山"></label><div class="foot"><button id="patch">用图片填充选区</button><button id="aiEdit" class="primary">AI 重绘</button></div>',true)
 $('maskSpot').append(a);a.id='editCanvas'
 let painted=false,prev
 function redraw(){
   c.clearRect(0,0,a.width,a.height);c.fillStyle='#cf361b';c.fillRect(0,0,a.width,a.height)
   c.globalCompositeOperation='destination-in';c.drawImage(mask,0,0)
   c.globalCompositeOperation='destination-over';c.drawImage(base,0,0)
   c.globalCompositeOperation='source-over';c.globalAlpha=.56;c.drawImage(base,0,0);c.globalAlpha=1
 }
 const hallChange='保留上方主体、脸部和关键动作，消除横向挡板与截断线。顺着原画透视补全被截断的轮廓，让地面、环境光和前景自然延续至底边，逐渐降低细节与对比度。'
 let repair=false
 function region(i,invert=false){
   if(repair&&$('change').value===hallChange)$('change').value=''
   repair=false
   m.clearRect(0,0,a.width,a.height);painted=i!==-1
   if(painted){
    const b=layout(st)[i].map((z,n)=>z*(n%2?a.height:a.width)/100)
    if(invert){m.fillRect(0,0,a.width,a.height);m.clearRect(...b)}else m.fillRect(...b)
   }redraw()
 }
 region(-1)
 $('maskReset').onclick=()=>region(-1)
 $('maskRole').onclick=()=>region(0)
 $('maskBg').onclick=()=>region(0,true)
 if(!st.hall)$('maskText').onclick=()=>region(1)
 if(st.hall)$('maskHall').onclick=()=>{
   region(-1)
   const fade=m.createLinearGradient(0,a.height*.385,0,a.height*.50)
   for(let i=0;i<=24;i++){
     const t=i/24
     fade.addColorStop(t,'rgba(0,0,0,'+t*t*(3-2*t)+')')
   }
   m.fillStyle=fade;m.fillRect(0,0,a.width,a.height)
   if(!$('change').value.trim())$('change').value=hallChange
   repair=painted=true;redraw()
 }
 function brush(e){
   const r=a.getBoundingClientRect(),x=(e.clientX-r.left)*a.width/r.width,y=(e.clientY-r.top)*a.height/r.height
   m.lineWidth=+$('brush').value;m.lineCap='round';m.beginPath();m.moveTo(...(prev||[x-.1,y]));m.lineTo(x,y);m.stroke()
   prev=[x,y];painted=true;redraw()
 }
 a.onpointerdown=e=>{a.setPointerCapture(e.pointerId);brush(e)}
 a.onpointermove=e=>{if(prev)brush(e)};a.onpointerup=a.onpointercancel=()=>prev=null
 const inputs=()=>{
    const rev=canvas(a.width,a.height),q=rev.getContext('2d');q.fillRect(0,0,a.width,a.height);q.globalCompositeOperation='destination-out';q.drawImage(mask,0,0)
    return {base:base.toDataURL(),mask:rev.toDataURL(),st:repair?updateHallFinish({...st},'scene'):st,n:1,action:'在指定选区内重绘：'+$('change').value}
 }
 $('patch').onclick=()=>{if(!painted)return toast('请先选择区域');pick(async f=>{const src=await readPic(f);dialog.close();await completeAI({images:[src]},inputs())})}
 $('aiEdit').onclick=()=>{if(mode==='layout')return toast('请先在出图按钮上方选择已接通的 AI 通道');if(!painted||!$('change').value.trim())return toast('请涂抹选区并填写修改要求')
 const opts=inputs();dialog.close();run(opts)}
}
const openSettings=()=>pageSettings({modal,$,esc,onApplied:async chosen=>{await channels(chosen);sync();markEdit()}})
$('connect').onclick=$('engine').onclick=$('enginePick').onclick=openSettings

let pending=null,restored=false
async function reopen(){
 let old=null
 try{old=JSON.parse(localStore.getItem(resumeKey)||'null')}catch{}
 const candidates=[]
 if(library){
   const drafts=await library.rows('draft'),works=await library.rows('work')
   const tab=drafts.find(d=>d.id===draftId)
   const quick=readQuick(draftId)
   if(quick?.id===draftId&&quick.time>=(tab?.time||0))candidates.push({...quick,_localQuick:true})
   if(tab)candidates.push(tab)
   const last=old&&works.find(r=>r.id===old.id)
   if(!tab&&last&&last.time>=Math.max(works[0]?.time||0,drafts[0]?.time||0))candidates.push({...last,cursor:old})
   candidates.push(...[...drafts,...works].sort((a,b)=>b.time-a.time))
 }else if(db&&sessionStore.getItem(refreshKey)){
   const id=sessionStore.getItem(refreshKey)
   const draft=await browserStore('get',id)
   if(draft)candidates.push(draft)
 }else if(old?.id){
   const row=await store('get',old.id)
   if(row)candidates.push({...row,cursor:old})
 }
 let failed=false
 for(const packed of candidates){
   try{
     const r=library?await library.unpack(packed):packed
     const index=r.cursor?.index??r.focus
     const st=copy(r.cursor&&!r.cursor.saved?r.batch?.[index]?.st||r.st:r.st)
     await loadState(st)
     const independent=failed||r.kind!=='draft'||packed._localQuick&&!Number.isSafeInteger(r._revision)
     bindDraft(independent?'draft:'+uuid():r.id,independent?0:r._revision)
     restored=true;s=st;batch=r.batch||[];batchId=r.kind==='draft'?r.batchId:r.id
     drafts=r.drafts||{};selected=batch[index]?index:batch.length?0:-1
     showSlots=r.showSlots??!batch.length
     if(!library&&r.id===sessionStore.getItem(refreshKey)){
       sessionStore.removeItem(refreshKey)
       await browserStore('delete',r.id).catch(()=>{})
     }
     if(r.manual||s.role)setMode('layout')
     if(library){
       savedState(r.kind==='draft'?'已恢复草稿':'已恢复作品')
       if(packed._localQuick&&!independent)dirty=true
     }
     if(independent)toast('已打开独立草稿，原记录和本机临时快照保留')
     return
   }catch{failed=true}
 }
 if(failed)throw Error('无法恢复最近画面，请从历史记录中选择其他作品')
 if(library)savedState('账号自动保存')
}
try{
 await channels()
 if(hasLibrary){
   const {localLibrary}=await import('./library.js')
   library=localLibrary(api)
   $('openFolder').hidden=false;$('roleStore').textContent='保存在本人账号，可在其他设备继续使用'
   try{await migrateLegacy()}catch(e){toast('部分旧记录未同步，浏览器原稿仍保留。'+e.message)}
 }else{
   savedState('浏览器保存','busy')
   $('roleStore').textContent='仅保存在当前浏览器'
 }
 await reopen()
 if(db){pending=await browserStore('get',activeKey());if(pending?.task)pending.ctx={...pending.ctx,storageKey:activeKey()}}
}catch(e){
 bindDraft('draft:'+uuid(),0);dirty=false;pending=null
 savedState('恢复异常','error');toast(e.message)
 if(!routes.length)setMode('none')
}
sync()
ready=true
if(trial)trial.init({channels,use:async src=>{
 await image(src);checkpoint();s.bg=src;s.crops={};s.generated=false;sync();pane('center')
}})
document.querySelector("main").inert=false
document.querySelector('header').inert=false
composer=mountComposer({
 $,esc,api,modal,dialog,toast,uuid,library,preview,all,settings:openSettings,tasks:()=>showDraftTasks(),
 state:()=>s,draft:()=>draftId,jobActive:()=>!!job||checkingDraftTasks||switching,
 settingsForCanvas:()=>mode!=='layout'&&siteStatus.routes.some(r=>r.id===mode)?effectiveSettings(mode,s):null,
 manual:()=>mode==='layout',noModel:()=>!siteStatus.routes.some(r=>r.id===mode),
 empty:()=>!s.heroes.length&&!s.refs.length&&!s.brief?.trim()&&!ideaItems(s).length&&!(s.title&&!s.titleLocal)&&!(s.sub&&!s.titleLocal)&&!s.selling&&(!s.bg||s.generated),
 upload:pick,prepare:file=>prepareAsset(file,4096),undo:()=>walk(past,future),
 editor:()=>{sync();pane('center');$('composerEntry').focus()},
 assets:()=>{pane('left');$('assetTab').click()},resultPane:()=>pane('right'),
 apply:change=>{
  if(!Object.keys(change).some(k=>s[k]!==change[k]&&JSON.stringify(s[k])!==JSON.stringify(change[k])))return
  checkpoint();s={...s,...change,comboEdited:true}
  if('hall' in change)setLayout(!!s.hall)
  sync()
 },
 brief:(value,start)=>{
  if(start)checkpoint();else markEdit()
  s.brief=value;s.comboEdited=true;$('brief').value=value
 },
 generate:()=>{pane('right');run()}
})
if(!pending&&(!restored||s.comboEdited&&!batch.length)&&!s.generated)composer.show()
if(dirty)markEdit()
if(pending&&pending.ctx.storageKey===activeKey())run({...pending.ctx,resume:pending.task})

// Character sources and generated views share the existing role library.
$('characterLab').onclick=()=>characterLab()
document.addEventListener('dragover',e=>{
 if(e.dataTransfer.types.includes('Files'))e.preventDefault()
})
document.addEventListener('drop',e=>{
 if(e.defaultPrevented||!e.dataTransfer.files.length)return
 e.preventDefault()
 if(job||dialog.open)return
 const files=Array.from(e.dataTransfer.files)
 modal('把图片添加到…','<p id="dropName"></p><div class="labButtons"><button id="dropHero" class="primary">指定角色</button><button id="dropRef">意向参考</button><button id="dropStore">角色库</button><button id="dropLab">人物提取与三视图</button></div>')
 $('dropName').textContent=files.length+' 张图片 · '+files[0].name
 $('dropLab').disabled=files.length!==1
 for(const [id,fn] of Object.entries({dropHero:async f=>useHero(await prepareAsset(f)),dropRef:addRef,dropStore:importRole,dropLab:async f=>characterLab(await readPic(f),f.name)})){
   $(id).onclick=async()=>{
     dialog.close()
     if(id==='dropHero'&&mode==='layout')$('aiTab').click()
     for(const f of files)try{await fn(f)}catch(err){toast(err.message)}
     if(id==='dropStore'){assets(true);pane('left')}
   }
 }
})
async function characterLab(initial,title){
 if(job)return
 const engine=mode==='layout'?preferred:mode
 const route=routes.find(r=>r.id===engine)
 const canAI=engine!=='none'&&route&&(!trial||trial.ai)
 modal('人物提取与三视图',`
 <div id="lab">
 <div class="labGrid">
 <section>
 <div class="row"><b id="labName">选择原图</b><div class="grow"></div><button id="labReset">取消框选</button><button id="labUpload">上传图片</button></div>
 <div id="labDrop"><button id="labEmpty">点击或拖入图片<br><small>PNG、JPG、WebP · 最大 20 MB</small></button><canvas hidden id="labCanvas" aria-label="在原图上拖动框选角色"></canvas></div>
 <small>拖动框选一位角色，或直接处理整张图。双击图片取消框选。</small>
 </section>
 <section class="labPanel">
 <b>01　整理角色</b>
 <select id="labScope" aria-label="提取范围"><option value="one">单人全身正面</option><option value="group">全部人物正面表</option></select>
 <input id="labDesc" maxlength="180" placeholder="可选，例如左边的红衣拳手" aria-label="人物特征">
 <button id="labFront">提取正面图</button>
 <b>02　生成三视图</b>
 <small>选中一个人物，生成同一比例的正面、右侧和背面。已有单人素材可直接生成。</small>
 <button id="labViews">生成三视图</button>
 <small id="labCost"></small>
 <b>03　用于创作</b>
 <button id="labSend" class="primary">发送到 KV · 指定角色</button>
 <button id="labSave">存入角色库</button>
 </section></div>
 <div class="row"><small id="labStatus" role="status"></small><button hidden id="labCancel">取消任务</button></div>
 <h3>当前画面与素材</h3><div class="labRail" id="labCurrent"></div>
 <h3>角色库与生成记录</h3><div class="labRail" id="labPast"></div>
 </div>`,true)
 const root=$('lab'),board=$('labCanvas'),status=$('labStatus'),pending='kv-lab:'+location.pathname
 const guard=()=>dialog.open&&root.isConnected
 let src='',im,rect,start,serial=0,busy=false
 const items=new Map()
 let past=[]
 const label=()=>rect?'框选区域':$('labName').textContent
 function draw(){
   const c=board.getContext('2d'),w=board.width,h=board.height
   c.clearRect(0,0,w,h);c.drawImage(im,0,0,w,h)
   if(rect){
     const [x,y,r,b]=rect
     c.fillStyle='#090617a1';c.beginPath();c.rect(0,0,w,h);c.rect(x,y,r-x,b-y);c.fill('evenodd')
     c.strokeStyle='#d8baff';c.lineWidth=Math.max(2,w/350);c.strokeRect(x,y,r-x,b-y)
   }
   $('labReset').disabled=!rect
 }
 async function choose(url,name){
   const rev=++serial,pic=await image(url)
   if(!guard()||rev!==serial)return
   src=url;im=pic;rect=start=null
   const k=Math.min(1,1800/Math.max(im.width,im.height))
   board.width=Math.max(1,Math.round(im.width*k));board.height=Math.max(1,Math.round(im.height*k))
   board.hidden=false;$('labEmpty').hidden=true;$('labName').textContent=name||'角色素材'
   for(const [key,b] of items)b.classList.toggle('active',key===src)
   $('error').textContent='';draw()
 }
 function add(url,name,rail='labCurrent'){
   if(!url||items.has(url))return
   const b=document.createElement('button')
   b.innerHTML='<img alt=""><span></span>';b.firstChild.src=url;b.lastChild.textContent=b.title=name||'角色'
   b.onclick=()=>choose(url,name);items.set(url,b);$(rail).append(b)
   b.classList.toggle('active',url===src)
 }
 function selectedImage(){
   if(!src)throw Error('请先选择或拖入图片')
   if(!rect)return src
   const [x,y,r,b]=rect,k=im.width/board.width,l=im.height/board.height
   const result=canvas(Math.round((r-x)*k),Math.round((b-y)*l))
   result.getContext('2d').drawImage(im,x*k,y*l,(r-x)*k,(b-y)*l,0,0,result.width,result.height)
   return result.toDataURL()
 }
 const point=e=>{
   const box=board.getBoundingClientRect()
   return [Math.max(0,Math.min(board.width,(e.clientX-box.x)*board.width/box.width)),Math.max(0,Math.min(board.height,(e.clientY-box.y)*board.height/box.height))]
 }
 board.onpointerdown=e=>{board.setPointerCapture(e.pointerId);start=point(e);rect=null;draw()}
 board.onpointermove=e=>{
   if(!start)return
   const [x,y]=point(e),[a,b]=start
   rect=Math.abs(x-a)>5&&Math.abs(y-b)>5?[Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)]:null;draw()
 }
 board.onpointerup=board.onpointercancel=()=>start=null
 board.ondblclick=$('labReset').onclick=()=>{rect=null;if(im)draw()}
 const upload=async f=>{
   const url=await readPic(f)
   if(!guard()||busy)return
   if(!items.size)$('labCurrent').replaceChildren()
   add(url,f.name);await choose(url,f.name)
 }
 $('labUpload').onclick=$('labEmpty').onclick=()=>pick(upload,true)
 drop('labDrop',upload)
 root.ondrop=event=>{if(!event.defaultPrevented&&!busy)$('labDrop').ondrop(event)}
 $('labCost').textContent=canAI?route.label+' · 每次生成 1 张，可能计费。结果自动存入角色库。':'请先连接支持参考图的引擎。框选、保存和发送不消耗额度。'
 if(route?.model==='手动导入')$('labCost').textContent='手动交接 · 将描述与素材交给 Codex 后拖回成图。'
 $('labCost').title=route?.model||''
 $('labSend').onclick=async()=>{
   const url=selectedImage()
   if(!s.heroes.includes(url)&&s.heroes.length+s.refs.length>=10)return toast('角色和参考图合计最多 10 张，请先移除一张')
   await image(url)
   if(library)await library.pack({src:url})
   dialog.close()
   if(mode==='layout')$('aiTab').click()
   await useHero(url);pane('right');$('sourceFields').scrollIntoView({block:'nearest'})
   toast('已添加到指定角色，保留当前主题与构图')
 }
 async function saveRole(url,name,id=uuid()){
   await store('put',{kind:'role',src:url,name,id,time:Date.now()})
   if(!$('assets').hidden)roles()
   if(guard()){add(url,name,'labPast');$('labPast').prepend(items.get(url));$('labPast').scrollLeft=0}
 }
 $('labSave').onclick=async()=>{await saveRole(selectedImage(),label());status.textContent='已存入我的素材 → 角色库'}
 function freeze(on){
   busy=on
   for(const el of root.querySelectorAll('.labGrid,.labRail'))el.inert=on
   $('close').disabled=on;$('labCancel').hidden=!on
 }
 const prevent=e=>{if(busy){e.preventDefault();e.returnValue=true}}
 dialog.addEventListener('cancel',prevent)
 window.addEventListener('beforeunload',prevent)
 dialog.addEventListener('close',()=>{
   dialog.removeEventListener('cancel',prevent);window.removeEventListener('beforeunload',prevent)
   if(root.isConnected)root.remove()
 },{once:true})
 function roleRecovery(original,message){
  status.textContent=message||'原任务待核对，输入保留'
  const query=document.createElement('button');query.textContent=original.phase==='quoting'?'恢复原报价':'核对原任务'
  query.onclick=()=>generateRole(false,original);status.append(query)
  const stop=document.createElement('button');stop.textContent='停止未受理项'
  stop.onclick=async()=>{
   stop.disabled=true
   try{
    await api('cancel',{id:original.id})
    const result=await api('result',{id:original.id})
    if(result.stopped&&result.done&&!result.unknown&&!result.prepared&&!result.saveError&&!result.deliveryPending){
     for(const [index,url] of (result.images||[]).entries())await saveRole(url,original.name,'role:'+original.id+(index?'-'+index:''))
     const current=JSON.parse(sessionStore.getItem(pending)||'null')
     if(current?.id===original.id)sessionStore.removeItem(pending)
     status.textContent='已停止未受理项，当前图片和输入保留'
    }else roleRecovery(original,result.saveError||result.error||result.state)
   }catch(error){stop.disabled=false;toast(error.message)}
  }
  status.append(stop)
 }
 async function generateRole(views,resume){
   if(busy)return
   if(!resume){const original=JSON.parse(sessionStore.getItem(pending)||'null');if(original?.id){roleRecovery(original,'此处有原操作待核对，请先继续或停止未受理项');return}}
   if(!resume&&!canAI){
     if(src&&!s.heroes.includes(src)&&!s.refs.some(r=>r.src===src)&&!past.some(row=>row.src===src)){
       if(!confirm('连接账号前，将当前素材存入角色库以便稍后继续？取消可留在此处。'))return
       await saveRole(selectedImage(),label())
     }
     dialog.close();$('connect').click();return
   }
   const group=!views&&$('labScope').value==='group'
   const name=resume?.name||(views?'人物三视图':group?'多人正面表':'角色正面图')
   const prompt=[
     '以输入图为唯一人物设定依据。严格沿用原图二维或三维表现、笔触、线条粗细、材质、体型比例、五官、发型、肤色、服装纹样、配色和标志性装备。不要将二维改成立体或将三维扁平化。',
     views?'制作一位角色的标准三视图。横向从左到右严格为正面、右侧面（90度）、背面（180度），三栏等宽，正交镜头，头顶脚底对齐，保持相同身高比例和自然站姿，手臂略离开身体。准确延续不对称装备位置，不要镜像或混入其他角色。':
     group?'提取所有清晰可见的主要人物，每人仅出现一次，横向间隔排列，彼此不重叠，保持身高关系，统一为正面全身中立站姿。':
     '只提取一位目标角色，去掉其他人物，面向正前方全身自然站立，轮廓完整，居中放大。',
     $('labDesc').value.trim()?'目标人物特征：'+$('labDesc').value.trim():group?'保持各自形象差异，不合并人物。':'以选区中心人物为主。',
     '合理补全遮挡处和缺失部位。完整露出头发至鞋底，四周留白。纯浅灰背景，柔和均匀照明，不画场景、分隔线、阴影投影、标注、文字、水印或界面。'
   ].join('\n')
   let id=resume?.id,original=resume,stopRequested=false
   freeze(true);
   $('labCancel').textContent='停止未受理项';$('labCancel').onclick=async()=>{stopRequested=true;if(id)await api('cancel',{id})}
$('error').textContent='';status.textContent='准备素材…'
   try{
     if(!id){
       if(!src)throw Error('请先选择或拖入图片')
       if(!trial&&!confirm('将当前'+(rect?'选区':'图片')+'发送至「'+route.label+'」生成 1 张'+name+'，可能消耗额度。是否继续？'))return
       const url=await normalizePic(selectedImage())
       if(!selectedProject())throw Error('请先在页面设置选择项目')
       if(stopRequested)return
       id=uuid();const quoteInput={requestId:id,draftId,projectId:selectedProject(),settings:generationSettings(engine),referenceAssets:[null],count:1,w:views||group?1536:1024,h:views||group?1024:1536,images:[url],prompt,plans:[{name,prompt}]}
       original={id,name,quoteInput,phase:'quoting'};sessionStore.setItem(pending,JSON.stringify(original))
       const quote=await api('quote',quoteInput)
       original={id,name,phase:'prepared'};sessionStore.setItem(pending,JSON.stringify(original))
       const task=await confirmQuote(quote)
       if(!task){roleRecovery(original,'费用待确认，输入保留');return}
       id=task.id
     }
     if(resume?.phase==='quoting'&&resume.quoteInput){const quote=await api('quote',resume.quoteInput);original={id,name,phase:'prepared'};sessionStore.setItem(pending,JSON.stringify(original));if(!await confirmQuote(quote)){roleRecovery(original,'费用待确认，输入保留');return}}
     $('labCancel').onclick=()=>api('cancel',{id})
     let r
     do{
       r=await api('result',{id});status.textContent=name+' · '+r.state
       if(r.prepared){const confirmed=await confirmQuote({...r.quote,requiresRequote:r.requiresRequote});if(!confirmed){roleRecovery(original,'费用待确认，输入保留');return}continue}
       if(r.unknown||r.deliveryPending||r.saveError){roleRecovery(original,r.saveError||r.error||r.state);return}
       if(!r.done)await pause(1000)
     }while(!r.done)
     if(!r.images?.length){
       sessionStore.removeItem(pending)
       await api('release',{id}).catch(()=>{})
       throw Error(r.error||r.state||'未取得图片')
     }
     const url=r.images[0]
     await choose(url,name)
     await saveRole(url,name,'role:'+id)
     status.textContent=name+'已存入角色库。'+(name==='多人正面表'?'框选一位人物，再生成三视图。':'可继续处理或发送到 KV。')
     sessionStore.removeItem(pending)
     await api('release',{id}).catch(()=>{})
   }catch(err){
     if(original?.id)roleRecovery(original,err.message)
     else status.textContent=err.message
     toast(err.message)
   }finally{freeze(false);if(status.textContent==='准备素材…')status.textContent=''}
 }
 $('labFront').onclick=()=>generateRole(false)
 $('labViews').onclick=()=>generateRole(true)
 if(!canAI)$('labFront').textContent=$('labViews').textContent='连接生图账号'
 add(initial,title)
 if(s.bg)add(s.bg,'当前底图')
 if(s.role)add(s.role,'画布角色')
 s.heroes.forEach((url,i)=>add(url,'角色 '+(i+1)))
 s.refs.forEach((r,i)=>add(r.src,'参考 '+(i+1)))
 for(const [i,c] of batch.entries())if(c.st.bg)add(c.st.bg,'候选 '+(i+1))
 if(items.size)items.values().next().value.click()
 else $('labCurrent').textContent='可从历史记录打开作品提取人物，或直接拖入原图。'
 $('labReset').disabled=true
 past=await all('role')
 if(!guard())return
 for(const row of past)add(row.src,row.name,'labPast')
 const resume=!trial&&JSON.parse(sessionStore.getItem(pending)||'null')
 if(resume&&!busy)await generateRole(false,resume)
}

async function selectSiteImages(target){
 if(job)return
 const capacity=target==='hero'||target==='reference'?Math.max(0,10-s.heroes.length-s.refs.length):1
 if(!capacity)return toast('角色和参考图已达上限，请先移除不需要的素材')
 const references=await requestLibrary({target,capacity,draftId})
 for(const reference of references){
  const src=reference.dataUrl
  await library.register(src,reference);await image(src)
  if(target==='hero')await useHero(src)
  else if(target==='reference'){checkpoint();s.refs.push({src,type:'意向',name:reference.label||'站内素材'});sync()}
  else{checkpoint();s[target]=src;if(target==='bg'){s.crops={};s.generated=false}sync()}
 }
}
$('siteLibrary').onclick=()=>{
 modal('从素材库添加','<p>选择图片在本次设计中的用途</p><div class="sheet">'+[['hero','主角 / 配角'],['reference','构图 / 画风参考'],['bg','背景'],['role','独立角色层'],['logo','Logo']].map(([target,label])=>'<button data-site-target="'+target+'">'+label+'</button>').join('')+'</div>')
 for(const button of dialog.querySelectorAll('[data-site-target]'))button.onclick=()=>{dialog.close();selectSiteImages(button.dataset.siteTarget).catch(error=>toast(error.message))}
}
$('siteSaveAsset').onclick=async()=>{
 const button=$('siteSaveAsset');button.disabled=true;button.textContent='正在保存…'
 try{
  const [w,h]=dims(s),result=render(s,w,h)
  const src=result.canvas.toDataURL('image/png');result.canvas.width=result.canvas.height=1
  const saved=await api('library',{op:'export',src,name:(s.title||s.brief||'造境 KV').slice(0,60)+'.png'})
  if(!saved.assetId)throw Error('未取得保存回执，请核对素材库')
  toast('已保存到我的素材')
 }finally{button.disabled=false;button.textContent='存入我的素材'}
}

async function showVersions(row,back){
 modal('历史版本','<p>恢复会先保存当前服务器版本，当前画布的内容继续保留。</p><div id="siteVersions" class="sheet">正在读取…</div>')
 const box=$('siteVersions'),versions=await api('library',{op:'versions',kind:row.kind,id:row.id})
 if(!box.isConnected)return
 box.replaceChildren()
 for(const version of versions){
  const button=document.createElement('button')
  button.textContent='第 '+version._revision+' 版 · '+new Date(version.time).toLocaleString()+' · '+(version.title||'未命名')
  button.onclick=async()=>{
   button.disabled=true
   try{const restored=await library.restore(row,version._revision);showRecord(restored,back,[]);toast('历史版本已恢复，可继续查看或恢复到画布')}
   catch(error){button.disabled=false;toast(error.message)}
  }
  box.append(button)
 }
 if(!versions.length)box.textContent='尚无旧版本'
}

async function showDraftTasks(active){
 const ownerDraft=draftId
 modal('本稿任务','<p>仅查询原任务和已交付原图，当前画布保持。</p><div id="draftTaskList" class="sheet">正在读取…</div><div class="foot"><button id="draftTaskNew">新建独立草稿</button></div>',true)
 $('draftTaskNew').onclick=()=>{dialog.close();$('reset').click()}
 const list=$('draftTaskList')
 try{
  const tasks=active||await api('result',{action:'active',draftId:ownerDraft})
  if(!list.isConnected)return
  list.replaceChildren()
  for(const task of tasks){
   const box=document.createElement('section'),label=document.createElement('p'),copy=document.createElement('button'),check=document.createElement('button'),details=document.createElement('div')
   const created=new Date(task.createdAt)
   const date=task.createdAt&&Number.isFinite(created.getTime())?' · '+created.toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'}):''
   label.textContent=(task.title||'造境任务')+' · '+task.id+' · '+task.state+date
   copy.textContent='复制原号';copy.onclick=async()=>{try{await navigator.clipboard.writeText(task.id);copy.textContent='已复制'}catch{label.textContent='请复制原号 '+task.id}}
   check.textContent='核对原任务';check.onclick=async()=>{
    check.disabled=true;details.textContent='正在查询原号…'
    try{
     const result=await api('result',{id:task.id,readOnly:true})
     details.textContent=result.saveError||result.error||result.state
     appendItemFeedback(details,result)
     appendDeliveredOriginals(details,result)
    }catch(error){details.textContent=error.message}finally{check.disabled=false}
   }
   box.append(label,copy,check,details);list.append(box)
  }
  if(!tasks.length)list.textContent='本稿当前没有未完成的原任务'
 }catch(error){if(list.isConnected)list.textContent=error.message}
}
$('siteTasks').onclick=()=>showDraftTasks()
