import {canvas,dims,layout,init,slotState,names,sizes,ideaGroups,ideaLabels,styles,image} from './art.js'
import {requestLibrary,localStore,selectedProject,siteStatus} from './sd2.js'

const groups=[
 ['tpl','temp','hall','size','custom','autoLayout','rx','edition'],
 ['heroes','refs','strength'],
 ['lettering','brand','titleLocal']
]
const labels=['构图','角色参考','标题']
const select=(obj,keys)=>Object.fromEntries(keys.filter(k=>obj[k]!==undefined).map(k=>[k,obj[k]]))
const locksOf=st=>st.comboLocks||[false,false,false]
const identity=st=>st.temp?'personal':st.hall?'hall':st.autoLayout?'auto':String(st.tpl)
const compositionName=st=>st.temp?.name||(st.hall?'大厅背景':st.autoLayout?'智能构图':names[st.tpl])
const roleImages=st=>st.role?[st.role,...st.heroes.filter(src=>src!==st.role)]:st.heroes
const palette=['#969da9','#787f8f','#535c70']
const icons={
 lock:'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4zM12 14v3',
 open:'M6 10V7a6 6 0 0 1 12 0M4 10h16v11H4zM12 14v3',
 shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c2 0 3-2 4-4m4-5c1-2 2-3 4-3h3m-3-3 3 3-3 3',
 undo:'M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6v2',
 person:'M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10M3 22a9 8 0 0 1 18 0',
 save:'M6 3h12v18l-6-4-6 4z',
 more:'M3 6h5m4 0h9M3 18h10m4 0h4M8 3v6m8 6v6'
}
const glyph=name=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[name]+'"/></svg>'

// Only used by the built-in picker. No generated thumbnail enters a draft or a render input.
export function greyModel(st){
 const [w,h]=dims(st),k=520/Math.max(w,h)
 const a=canvas(Math.round(w*k),Math.round(h*k)),c=a.getContext('2d')
 const [subject,title,sub]=layout(st).map(([x,y,b,d])=>[x*a.width/100,y*a.height/100,b*a.width/100,d*a.height/100])
 const [x,y,b,d]=subject
 const sky=c.createLinearGradient(0,0,0,a.height)
 sky.addColorStop(0,'#e3e6ec');sky.addColorStop(1,'#fafbfc')
 c.fillStyle=sky;c.fillRect(0,0,a.width,a.height)
 for(let i=0;i<3;i++){
  c.fillStyle=['#d9dde5','#cad0da','#bfc5cf'][i]
  c.beginPath();c.moveTo(0,a.height)
  for(let j=0;j<=12;j++)c.lineTo(a.width*j/12,a.height*(.49+.14*i+.1*Math.sin(j*1.3+st.tpl+i)))
  c.lineTo(a.width,a.height);c.fill()
 }
 function figure(cx,foot,height,depth,tilt){
  c.save();c.translate(cx,foot);c.scale(height,height);c.rotate(tilt)
  c.fillStyle=c.strokeStyle=palette[depth];c.lineCap='round'
  const limb=(x1,y1,x2,y2,x3,y3,r)=>{
   c.lineWidth=r;c.lineJoin='round';c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.lineTo(x3,y3);c.stroke()
  }
  limb(-.05,-.46,-.13,-.25,-.19,-.06,.116);limb(.05,-.46,.16,-.3,.12,-.06,.116)
  limb(-.1,-.64,-.21,-.53,-.26,-.4,.09);limb(.1,-.64,.24,-.58,.29,-.73,.09)
  c.beginPath();c.roundRect(-.138,-.72,.276,.34,.09);c.fill()
  c.beginPath();c.ellipse(0,-.853,.133,.146,0,0,Math.PI*2);c.fill();c.restore()
 }
 const multi=[1,4,5,8,9].includes(st.tpl)||st.hall
 const height=Math.min(d*.96,b*(multi?.79:1.28))
 if(st.tpl===7&&!st.hall){
  c.fillStyle=palette[2];c.beginPath();c.roundRect(x+b*.08,y+d*.18,b*.84,d*.66,18);c.fill()
  c.fillStyle=palette[0];c.fillRect(x+b*.19,y+d*.25,b*.62,d*.52)
 }else{
  if(multi){figure(x+b*.23,y+d*.93,height*.7,0,-.1);figure(x+b*.77,y+d*.92,height*.76,1,.11)}
  figure(x+b*.5,y+d,height,2,[.14,0,-.16,-.1,0,0,.17,0,0,.07,-.08,0][st.tpl])
 }
 for(const [i,[l,t,r,f]] of [title,sub].entries()){
  c.fillStyle=i?'#858d9e':'#fcfcfd'
  c.fillRect(l,t,r,f*.43);if(!i)c.fillRect(l,t+f*.55,r*.68,f*.28)
 }
 if(st.hall)for(let i=0;i<5;i++){c.fillStyle='#f5f6fa';c.beginPath();c.roundRect(a.width*(.035+i*.19),a.height*.6,a.width*.17,a.height*.34,7);c.fill()}
 return a
}

function fits(id,st){
 const [w,h]=dims(st)
 if(id==='hall')return w*9===h*16
 if(id==='10')return w>h
 if(id==='11')return h>w
 return true
}
function arrangement(id){
 if(id==='auto')return {hall:false,temp:null,autoLayout:true,tpl:0,rx:70}
 if(id==='hall')return {hall:true,temp:null,autoLayout:false,tpl:0,rx:70,edition:3}
 const tpl=Number(id)
 return {tpl,hall:false,temp:null,autoLayout:false,edition:3,rx:[70,50,31,76,50,50,33,50,72,50,65,50][tpl]}
}

export function mountComposer(env){
 const {$,esc,state,apply,modal,dialog,toast,library,api,uuid,preview,editor,upload,jobActive,undo,generate}=env
 const root=$('composer')
 const ids=names.map((_,i)=>String(i)).concat('hall')
 let epoch=0,pending=false,editingBrief=false
 const readList=key=>JSON.parse(localStore.getItem('combo-'+key)||'[]')
 const remember=(key,val)=>localStore.setItem('combo-'+key,JSON.stringify(val))
 const card=(label,i)=>'<article class="kc-card"><div><b>'+label+'</b><button id="kcLock'+i+'"></button></div>'+
  '<button class="kc-face" id="kcFace'+i+'"></button><div><span id="kcLabel'+i+'"></span><button id="kcEdit'+i+'">'+(i===2?'编辑':'替换')+'</button></div></article>'
 root.innerHTML='<div class="kc-top"><strong>造境 <em>KV</em></strong><button id="kcNew">新建</button><button id="kcWorks">我的作品</button><button id="kcTasks">本稿任务</button><button id="kcPro">专业编辑 ↗</button></div>'+
 '<div class="kc-stage"><div class="kc-kit"><h1>组合创作</h1><p>选好想保留的部分，锁住它，再试试不同的组合。</p>'+
 '<div class="kc-cards">'+labels.map(card).join('<i>+</i>')+'</div>'+
 '<div class="kc-compose"><textarea rows="2" maxlength="1200" id="kcBrief" aria-label="画面描述" placeholder="描述场景、动作和氛围，也可以直接从一句话开始…"></textarea>'+
 '<div><select id="kcRatio" aria-label="画面比例"></select><select id="kcCount" aria-label="生成张数"></select><button id="kcPreview">预览</button><button class="kc-primary" id="kcQuote">查看报价 →</button></div></div>'+
 '<div class="kc-actions"><button id="kcShuffle">'+glyph('shuffle')+'换个组合</button><button id="kcUndo">'+glyph('undo')+'撤销</button><span></span><button id="kcMine">'+glyph('save')+'我的组合</button><button id="kcSave">＋ 保存组合</button></div>'+
 '<p id="kcHint" role="status"></p><div class="kc-meta"><button id="kcModel"></button><details id="kcMore"><summary>'+glyph('more')+'<span id="kcSummary"></span></summary>'+
 '<div class="kc-extra"><label>风格<select id="kcStyle"></select></label><button id="kcTags">灵感标签</button><label>排除内容<input id="kcNegative" maxlength="600"></label><label><input type="checkbox" id="kcPin">固定展开</label></div></details></div>'+
 '<button id="kcResume" hidden></button><div id="kcFeedback" role="status"></div></div></div>'
 const click=(id,fn)=>$(id).onclick=fn
 const edit=change=>apply(change)
 const chooseLocks=(i,locked)=>locksOf(state()).map((v,j)=>i===j?locked:v)
 function history(id){
  const old=readList('recent')
  remember('recent',[id,...old.filter(v=>v!==id)].slice(0,8))
  const usage=readList('usage')
  remember('usage',[...usage,id].slice(-60))
 }
 function nextOptions(st){
  const [a,b,c]=locksOf(st)
  const layouts=a?[]:ids.filter(id=>fits(id,st)&&id!=='hall'&&Number(id)<10)
  const next=layouts.length?layouts[(layouts.indexOf(identity(st))+1)%layouts.length]:null
  const roles=b||st.role||env.manual()||st.heroes.length>1?[]:(st.comboRoles||[]).filter(src=>src!==st.heroes[0]&&!st.refs.some(r=>r.src===src))
  const titles=c?[]:(st.comboTitles||[]).filter(title=>title!==st.title)
  return {next,role:roles[0],title:titles[0]}
 }
 function refresh(){
  if(root.hidden)return
  const st=state(),locks=locksOf(st),roles=roleImages(st)
  const values=[compositionName(st),roles.length?(st.comboRoleName||'已选角色')+' · '+roles.length+' 位':st.refs.length?st.refs.length+' 张参考':'添加角色',st.title||'无标题']
  labels.forEach((label,i)=>{
   const button=$('kcLock'+i),face=$('kcFace'+i)
   button.innerHTML=glyph(locks[i]?'lock':'open')
   button.title=(locks[i]?'解锁':'锁定')+label
   button.setAttribute('aria-label',button.title);button.setAttribute('aria-pressed',String(locks[i]))
   face.setAttribute('aria-label','编辑'+label+'，'+values[i])
   $('kcLabel'+i).textContent=values[i]
   face.replaceChildren()
   if(i===0){
    if(st.autoLayout&&!st.temp&&!st.hall)face.innerHTML='<strong>智能构图</strong>'
    else if(st.temp)face.textContent=st.temp.name
    else face.append(greyModel(st))
   }else if(i===1){
    for(const src of roles.slice(0,3)){const img=new Image();img.src=src;img.alt='';face.append(img)}
    if(!roles.length)face.innerHTML=glyph('person')+'<span>选择角色或参考图</span>'
   }else{
    const text=document.createElement('strong');text.textContent=st.title||'添加标题'
    text.style.color=st.title?st.brand:'#807995';face.append(text)
   }
  })
  if(!editingBrief)$('kcBrief').value=st.brief||''
  $('kcCount').value=st.count
  $('kcRatio').value=st.custom?'custom':String(st.size)
  if(st.custom)$('kcRatio').selectedOptions[0].textContent=dims(st).join(' × ')
  $('kcStyle').value=st.autoStyle?'auto':String(st.style)
  $('kcNegative').value=st.negative||''
  $('kcSummary').textContent=[st.autoStyle?'自动风格':styles[st.style],ideaLabels(st),st.negative?'已设排除内容':'',st.lettering==='clean'?'简洁标题':'立体标题','更多设置'].filter(Boolean).join(' · ')
  const project=siteStatus.projects.find(p=>p.id===selectedProject())
  const settings=env.settingsForCanvas()
  $('kcModel').textContent=[project?.name||'选择项目',$('enginePick').textContent,settings?.resolution,settings?.aspectRatio].filter(Boolean).join(' · ')
  $('kcModel').title=$('kcModel').textContent
  $('kcUndo').hidden=$('undo').disabled
  const {next,role,title}=nextOptions(st)
  $('kcShuffle').disabled=!next&&!role&&!title
  $('kcHint').textContent=locks.every(Boolean)?'全部已锁定，解锁任意一项后可更换。':$('kcShuffle').disabled?'没有其他可用选项，请解锁构图或添加备选。':pending?'正在准备参考图…':''
  $('kcQuote').disabled=pending||jobActive()
  $('kcMine').disabled=pending||!library
  $('kcSave').disabled=pending||!library
  $('kcQuote').textContent=env.manual()?'本地排版 →':'查看报价 →'
  $('kcFeedback').textContent=$('persistence').textContent
  const status=$('status')
  const message=status.querySelector('span')?.textContent?'当前稿已修改，请先处理原报价':status.firstChild?.textContent.trim()
  $('kcResume').hidden=!message
  $('kcResume').textContent=message?message.slice(0,76)+' · 查看详情':''
 }
 function show(){
  if(jobActive())return toast('请等待本次操作完成')
  document.body.classList.add('composing');root.hidden=false;refresh()
 }
 function hide(){
  epoch++;pending=false;editingBrief=false;root.hidden=true;document.body.classList.remove('composing')
 }
 function professional(){hide();editor()}
 function openLayout(filter='all',color=false){
  const st=state(),recent=readList('recent'),usage=readList('usage')
  const list=filter==='recent'?recent:filter==='common'?[...new Set(usage)].sort((a,b)=>usage.filter(v=>v===b).length-usage.filter(v=>v===a).length).slice(0,6):ids
  modal('选择构图','<div class="kc-toolbar"><button id="kcAuto">智能构图</button><button id="kcColor">'+(color?'看灰模':'看彩色效果')+'</button><button id="kcPersonal">我的模板</button><button id="kcDetect">识别构图</button></div><div class="kc-toolbar" id="kcFilters"></div><div class="kc-grid" id="kcLayouts"></div>',true)
  click('kcAuto',()=>{dialog.close();edit(arrangement('auto'))})
  click('kcColor',()=>openLayout(filter,!color))
  click('kcDetect',()=>{dialog.close();professional();$('sketch').click()})
  click('kcPersonal',async()=>{
   const box=$('kcLayouts');box.textContent='正在读取…'
   const rows=await env.all('tpl')
   if(!box.isConnected||!dialog.open)return
   box.textContent=rows.length?'':'暂无个人模板'
   for(const row of rows){
    const btn=document.createElement('button'),img=new Image();img.src=row.src;img.alt=''
    btn.append(img,row.name);box.append(btn)
    btn.onclick=()=>{
     if(!sameRatio(st,row.st)&&!confirm('使用此模板的画面尺寸 '+dims(row.st).join(' × ')+'？'))return
     dialog.close();edit({...select(row.st,groups[0]),autoLayout:false,temp:structuredClone(row.st.temp)})
    }
   }
  })
  for(const [key,label] of [['all','全部'],['common','常用'],['recent','最近']]){
   const b=document.createElement('button');b.textContent=label;b.setAttribute('aria-pressed',String(filter===key))
   b.onclick=()=>openLayout(key,color);$('kcFilters').append(b)
  }
  if(!list.length)$('kcLayouts').textContent='暂无使用记录，先从全部构图中选择。'
  for(const id of list){
   const demo=templateDemo(id,st)
   const btn=document.createElement('button')
   btn.setAttribute('aria-pressed',String(id===identity(st)))
   btn.append(color?preview(demo,360).canvas:greyModel(demo),compositionName(demo))
   btn.onclick=()=>{
    const change=arrangement(id)
    if(!fits(id,st)){
     if(!confirm('此构图适合 '+dims(demo).join(' × ')+'，同时调整尺寸？'))return
     Object.assign(change,{size:demo.size,custom:demo.custom})
    }
    dialog.close();history(id);edit(change)
   }
   $('kcLayouts').append(btn)
  }
 }
 function sameRatio(a,b){
  const [w,h]=dims(a),[x,y]=dims(b)
  return w*y===h*x
 }
 function templateDemo(id,st){
  const size=id==='11'?1:0
  const base=id==='hall'?slotState(init(),3):init()
  return {...base,...(fits(id,st)?{size:st.size,custom:st.custom}:{size}),...arrangement(id)}
 }


 function cancelLoad(){epoch++;pending=false}
 function rolePatch(images,name){
  const st=state()
  if(images.length+st.refs.length>10)throw Error('角色和参考图合计最多 10 张，请先移除一张。')
  if(new Set([...images,...st.refs.map(ref=>ref.src)]).size!==images.length+st.refs.length)throw Error('同一张图只能选择一次，请检查角色和参考用途。')
  return {heroes:images,role:env.manual()?images[0]||'':'',comboRoleName:name,comboLocks:chooseLocks(1,images.length>0||locksOf(st)[1])}
 }
 async function chooseRole(load,how){
  const ticket=++epoch,owner=env.draft()
  pending=true;refresh()
  try{
   const sources=await load()
   if(!sources.length||ticket!==epoch||owner!==env.draft())return
   for(const r of sources){
    if(r.assetId)await library.register(r.src,{assetId:r.assetId,referenceImageId:r.referenceImageId})
    await image(r.src)
   }
   if(ticket!==epoch||owner!==env.draft())return
   const st=state(),incoming=sources.map(r=>r.src)
   if(how==='candidate'){
    edit({comboRoles:[...new Set([...(st.comboRoles||[]),...incoming])]})
    toast('已添加备选，解锁角色后可参与轮换')
   }else if(how==='reference'){
    const pics=[...st.refs,...sources.map(r=>({type:'画风',name:r.name,src:r.src}))]
    const all=[...roleImages(st),...pics.map(p=>p.src)]
    if(pics.length>8||all.length>10||new Set(all).size!==all.length)throw Error('请检查重复图片或参考图数量，当前选择已保留。')
    edit({refs:pics})
   }else{
    const old=roleImages(st)
    const list=how==='append'?[...old,...incoming]:[...incoming,...old.slice(1)]
    edit(rolePatch(list,how==='append'&&old.length?st.comboRoleName:sources[0].name))
   }
  }catch(error){if(ticket===epoch)toast(error.message)}
  finally{if(ticket===epoch){pending=false;refresh()}}
 }
 function openRoles(){
  cancelLoad();refresh()
  const st=state(),heroes=roleImages(st)
  modal('角色与参考','<div class="kc-toolbar"><button id="kcUpload">上传角色</button><button id="kcLibrary">站内素材</button><button id="kcAdd">添加配角</button><button id="kcRef">添加参考图</button></div><div id="kcRefs"></div><h3>我的角色</h3><div class="kc-grid" id="kcRoles">正在读取…</div><button id="kcLab">角色提取与三视图 ↗</button>',true)
  const pickSite=how=>{
   const capacity=how==='reference'?Math.min(8-st.refs.length,10-heroes.length-st.refs.length):how==='append'?10-heroes.length-st.refs.length:1
   if(capacity<1)return toast('参考已满，请先移除不需要的素材。')
   dialog.close()
   chooseRole(async()=> (await requestLibrary({target:how==='reference'?'reference':'hero',capacity,draftId:env.draft()})).map(item=>({...item,src:item.dataUrl,name:item.label})),how)
  }
  click('kcUpload',()=>{dialog.close();upload(file=>chooseRole(async()=>[{src:await env.prepare(file),name:file.name}],'replace'))})
  click('kcLibrary',()=>pickSite('replace'))
  click('kcAdd',()=>pickSite('append'))
  click('kcRef',()=>pickSite('reference'))
  click('kcLab',()=>{dialog.close();professional();env.assets()})
  function row(src,label,remove){
   const el=document.createElement('div'),img=new Image(),del=document.createElement('button')
   el.className='kc-toolbar';img.src=src;img.alt=label;del.textContent='移除'
   del.onclick=()=>{edit(remove());openRoles()}
   el.append(img,label,del);$('kcRefs').append(el);return el
  }
  heroes.forEach((src,i)=>{
   const el=row(src,i?'配角 '+i:'主角',()=>rolePatch(heroes.filter((_,index)=>index!==i),''))
   if(i){
    const first=document.createElement('button');first.textContent='设为主角'
    first.onclick=()=>{edit(rolePatch([src,...heroes.filter(v=>v!==src)],''));openRoles()};el.append(first)
   }
  })
  st.refs.forEach((ref,i)=>{
   const el=row(ref.src,'参考 '+(i+1),()=>({refs:st.refs.filter((_,j)=>j!==i)}))
   const use=document.createElement('select');use.setAttribute('aria-label','参考图用途')
   for(const type of ['意向','画风','角色','构图','场景','细节'])use.add(new Option(type,type,false,type===ref.type))
   use.onchange=()=>{edit({refs:state().refs.map((r,j)=>i===j?{...r,type:use.value}:r)});openRoles()}
   el.append(use)
   if(i){
    const up=document.createElement('button');up.textContent='上移'
    up.onclick=()=>{
     const refs=[...state().refs];refs.splice(i-1,0,...refs.splice(i,1));edit({refs});openRoles()
    }
    el.append(up)
   }
  })
  for(const src of st.comboRoles||[])row(src,'轮换备选',()=>({comboRoles:st.comboRoles.filter(v=>v!==src)}))
  const box=$('kcRoles')
  env.all('role').then(rows=>{
   if(!box.isConnected)return
   box.textContent=rows.length?'':'还没有角色，可上传或从站内素材选择。'
   for(const r of rows){
    const tile=document.createElement('div'),choose=document.createElement('button'),img=new Image(),add=document.createElement('button')
    img.src=r.src;img.alt='';choose.append(img,r.name||'选择此角色');add.textContent='加入备选'
    for(const [b,action] of [[choose,'replace'],[add,'candidate']])b.onclick=()=>{dialog.close();chooseRole(async()=>[r],action)}
    tile.append(choose,add);box.append(tile)
   }
  }).catch(error=>box.textContent=error.message)
 }
 function openTitle(){
  const st=state()
  modal('编辑标题','<label>主标题<input id="kcTitle" maxlength="80" placeholder="留空不显示"></label><label>副标题<input id="kcSub" maxlength="120"></label>'+
   '<details><summary>样式、品牌和备选标题</summary><label>标题样式<select id="kcType"><option value="pop">活力立体</option><option value="clean">简洁白字</option></select></label><label>品牌色<input type="color" id="kcBrand"></label><label>备选标题，每行一个<textarea id="kcAlternates" rows="3" maxlength="650"></textarea></label></details>'+
   '<label><input type="checkbox" id="kcLocal"> 仅本地排字，标题和副标题不作为生图描述</label><div class="foot"><button class="primary" id="kcApplyTitle">应用</button></div>')
  $('kcTitle').value=st.title||'';$('kcSub').value=st.sub||'';$('kcLocal').checked=!!st.titleLocal
  $('kcType').value=st.lettering||'clean';$('kcBrand').value=st.brand
  $('kcAlternates').value=(st.comboTitles||[]).join('\n')
  click('kcApplyTitle',()=>{
   const titles=[...new Set($('kcAlternates').value.split('\n').map(s=>s.trim()).filter(Boolean))]
   if(titles.some(t=>t.length>80))return toast('每个备选标题最多 80 字')
   edit({title:$('kcTitle').value,sub:$('kcSub').value,titleLocal:$('kcLocal').checked,brand:$('kcBrand').value,lettering:$('kcType').value,comboTitles:titles})
   dialog.close()
  })
 }
 function openTags(){
  const picked=new Set(state().ideas||[])
  modal('灵感标签','<div id="kcTagGroups"></div><div class="foot"><button class="primary" id="kcTagsDone">应用</button></div>')
  for(const group of ideaGroups){
   const el=document.createElement('details'),label=document.createElement('summary'),buttons=document.createElement('div')
   const update=()=>{
    const chosen=group.items.filter(i=>picked.has(i.label)).map(i=>i.label)
    label.textContent=[group.name,...chosen].join(' · ')
    for(const b of buttons.children)b.setAttribute('aria-pressed',String(picked.has(b.textContent)))
   }
   buttons.className='kc-toolbar'
   for(const item of group.items){
    const b=document.createElement('button');b.textContent=item.label
    b.onclick=()=>{
     if(picked.has(item.label))picked.delete(item.label)
     else{
      if(group.limit===1)for(const sibling of group.items)picked.delete(sibling.label)
      if(group.items.filter(i=>picked.has(i.label)).length>=group.limit)return toast('此组最多选择 '+group.limit+' 项')
      picked.add(item.label)
     }
     update()
    }
    buttons.append(b)
   }
   update();el.append(label,buttons);$('kcTagGroups').append(el)
  }
  click('kcTagsDone',()=>{edit({ideas:[...picked]});dialog.close()})
 }

 const service=(op,data)=>api('library',{op,kind:'combo',...data})
 const summary=(st)=>[compositionName(st),dims(st).join(' × '),roleImages(st).length+' 位角色',st.title||'无标题'].join(' · ')
 let saved=null
 function saveCombo(){
  const st=state(),owner=env.draft()
  const current=saved?.owner===owner?saved:null
  modal('保存个人组合','<label>组合名称<input id="kcName" maxlength="50" placeholder="例如，运动会横版"></label><p>'+esc(summary(st))+'</p><p>保留构图、角色与参考、标题及样式、风格和锁。不会保存场景描述、生成结果或任务。</p><div class="foot"><button id="kcCopy">另存为</button><button class="primary" id="kcWrite"></button></div>')
  $('kcName').value=current?.name||st.title||''
  $('kcCopy').hidden=!current
  $('kcWrite').textContent=current?'更新此组合':'保存'
  const newId='combo:'+uuid()
  async function write(previous){
   const name=$('kcName').value.trim()
   if(!name)return toast('请填写组合名称')
   const btn=$('kcWrite'),other=$('kcCopy'),id=previous?.id||newId
   const data={...select(st,[...groups.flat(),'title','sub','style','autoStyle','theme','ideas','medium']),heroes:roleImages(st),comboLocks:locksOf(st)}
   btn.disabled=other.disabled=true;btn.textContent='正在保存…'
   try{
    const row={id,kind:'combo',name,time:Date.now(),schema:1,fields:await library.pack(data),_revision:previous?._revision||0,operation:uuid()}
    let result
    try{result=await service('put',{row})}
    catch(error){
     const check=await service('get',{id})
     if(check?.operation!==row.operation)throw error
     result=check
    }
    if(owner!==env.draft())return
    saved={id,name,_revision:result._revision,owner}
    if(btn.isConnected&&dialog.open){dialog.close();toast('已保存「'+name+'」')}
   }catch(error){
    if(btn.isConnected){
     btn.disabled=other.disabled=false;btn.textContent=current?'重试更新':'重试保存'
     toast(error.message+'。请到「我的组合」核对，当前稿保留。')
    }
   }
  }
  click('kcCopy',()=>write(null));click('kcWrite',()=>write(current))
 }
 async function myCombos(){
  modal('我的组合','<div id="kcList">正在读取…</div>')
  const el=$('kcList'),rows=await service('list')
  if(!el.isConnected)return
  el.textContent=rows.length?'':'还没有组合，在创作页点「保存组合」即可复用。'
  for(const item of rows){
   const row=document.createElement('div'),name=document.createElement('b'),use=document.createElement('button'),del=document.createElement('button')
   row.className='kc-toolbar';name.textContent=item.name;use.textContent='查看并套用';del.textContent='移除'
   use.onclick=async()=>{
    use.disabled=true;use.textContent='读取中…'
    try{
     const record=await service('get',{id:item.id})
     if(!record)throw Error('组合已移除，请重新打开列表')
     if(use.isConnected&&dialog.open)review(record)
    }finally{use.disabled=false;use.textContent='查看并套用'}
   }
   del.onclick=async()=>{
    if(!confirm('移除组合「'+item.name+'」？已保存作品和原任务会保留。'))return
    await service('delete',{id:item.id,revision:item._revision})
    if(saved?.id===item.id)saved=null
    if(el.isConnected)myCombos()
   }
   row.append(name,use,del);el.append(row)
  }
 }
 function review(record){
  const st=state(),locks=locksOf(st),f=record.fields,owner=env.draft()
  const lines=[compositionName(f)+' · '+dims(f).join(' × '),f.heroes.length+' 位角色，'+f.refs.length+' 张参考图','标题样式与品牌色']
  modal('套用「'+record.name+'」',lines.map((line,i)=>'<p>'+labels[i]+' · '+(locks[i]?'已锁定，保留当前值':esc(line))+'</p>').join('')+
   '<p>风格 · '+esc(f.autoStyle?'自动':styles[f.style])+' '+esc(ideaLabels(f))+'</p><p>保留当前描述和锁定状态。</p>'+
   '<label><input type="checkbox" id="kcUseText"> 同时使用保存的文案 · '+esc([f.title,f.sub].filter(Boolean).join(' / ')||'空文案')+'</label><div class="foot"><button id="kcBack">返回</button><button id="kcUse" class="primary">套用</button></div>')
  const reviewRoot=$('kcUseText')
  reviewRoot.disabled=locks[2]
  click('kcBack',myCombos)
  click('kcUse',async()=>{
   const btn=$('kcUse'),useText=$('kcUseText').checked
   btn.disabled=true;btn.textContent='核对素材…';reviewRoot.disabled=true
   const patch=select(f,['style','autoStyle','theme','ideas'])
   if(!locks[0])Object.assign(patch,{temp:null,custom:null,hall:false},select(f,groups[0]))
   if(!locks[2])Object.assign(patch,select(f,groups[2]),useText?{title:f.title,sub:f.sub}:{})
   if(!locks[1]){
    const sources=[]
    for(const [i,ref] of [...f.heroes,...f.refs.map(r=>r.src)].entries()){
     const what=i<f.heroes.length?'角色 '+(i+1):'参考 '+(i-f.heroes.length+1)
     try{
      const src=await service('image',{hash:ref.$pic,referenceImageId:ref.$referenceImageId})
      await library.register(src,{assetId:ref.$pic,referenceImageId:ref.$referenceImageId})
      await image(src);sources.push(src)
     }catch(error){
      if(!btn.isConnected||!dialog.open)return
      toast(what+' 无法读取。保留当前角色与参考后继续，或返回重新选择。'+error.message)
      const keep=document.createElement('button');keep.textContent='保留当前素材，应用其余设置'
      keep.onclick=()=>commit(patch);btn.replaceWith(keep);return
     }
    }
    const heroes=sources.slice(0,f.heroes.length)
    Object.assign(patch,{heroes,role:env.manual()?heroes[0]||'':'',comboRoleName:'',strength:f.strength,medium:f.medium||'auto',refs:f.refs.map((r,i)=>({...r,src:sources[i+heroes.length]}))})
   }
   commit(patch)
   function commit(change){
    if(owner!==env.draft()||!dialog.open||!reviewRoot.isConnected||state()!==st)return
    saved={owner,id:record.id,name:record.name,_revision:record._revision}
    dialog.close();cancelLoad();edit(change);toast('已套用，可一步撤销')
   }
  })
 }
 function shuffle(){
  const st=state(),{next,role,title}=nextOptions(st)
  const patch={},changed=[]
  if(next){Object.assign(patch,arrangement(next));history(next);changed.push('构图')}
  if(role){
   cancelLoad()
   Object.assign(patch,{heroes:[role],comboRoleName:'',comboRoles:[...new Set([...(st.comboRoles||[]).filter(v=>v!==role),...st.heroes])]})
   changed.push('角色')
  }
  if(title){
   Object.assign(patch,{title,comboTitles:[...new Set([...(st.comboTitles||[]).filter(t=>t!==title),st.title].filter(Boolean))]})
   changed.push('标题')
  }
  if(changed.length){edit(patch);$('kcHint').textContent='已更换'+changed.join('、')}
 }
 labels.forEach((_,i)=>{
  click('kcLock'+i,()=>{if(i===1)cancelLoad();edit({comboLocks:chooseLocks(i,!locksOf(state())[i])})})
  const open=()=>[openLayout,openRoles,openTitle][i]()
  click('kcFace'+i,open);click('kcEdit'+i,open)
 })
 for(const [i,[w,h]] of sizes.entries())$('kcRatio').add(new Option(['16:9','9:16','1:1'][i]||w+' × '+h,i))
 $('kcRatio').add(new Option('自定义','custom',false,false));$('kcRatio').lastChild.disabled=true
 $('kcRatio').onchange=()=>{
  const size=Number($('kcRatio').value),st=state()
  if(!fits(identity(st),{size})||st.temp&&!sameRatio(st,{size})){
   refresh();return toast('当前特殊构图不适合此比例，请先选择普通构图。')
  }
  edit({size,custom:null})
 }
 $('kcCount').innerHTML=$('count').innerHTML
 $('kcCount').onchange=()=>edit({count:$('kcCount').value})
 $('kcStyle').add(new Option('自动风格','auto'))
 styles.forEach((name,index)=>$('kcStyle').add(new Option(name,index)))
 $('kcStyle').onchange=()=>{
  const val=$('kcStyle').value
  edit(val==='auto'?{autoStyle:true}:{autoStyle:false,style:Number(val)})
 }
 $('kcBrief').oninput=()=>{
  env.brief($('kcBrief').value,!editingBrief);editingBrief=true
  $('kcUndo').hidden=false
 }
 $('kcBrief').onblur=()=>editingBrief=false
 $('kcNegative').onchange=()=>edit({negative:$('kcNegative').value})
 $('kcMore').open=$('kcPin').checked=localStore.getItem('combo-pin')==='1'
 $('kcPin').onchange=()=>localStore.setItem('combo-pin',$('kcPin').checked?'1':'0')
 click('kcTags',openTags)
 click('kcPro',professional)
 click('kcMine',myCombos);click('kcSave',saveCombo)
 click('kcTasks',()=>env.tasks())
 click('kcResume',()=>{professional();env.resultPane()})
 click('kcWorks',()=>{professional();$('history').click()})
 click('kcNew',async()=>{cancelLoad();await $('reset').onclick();saved=null;refresh()})
 click('kcUndo',async()=>{cancelLoad();await undo();refresh()})
 click('kcShuffle',shuffle)
 click('kcModel',env.settings)
 click('kcPreview',()=>{
  const st=state()
  modal('排版预览','<div id="kcSample"></div><p>本地排版示意，未发起生成。参考图的合成效果以实际生成结果为准。</p>',true)
  $('kcSample').append(preview(st,1080).canvas)
 })
 click('kcQuote',()=>{
  if(pending||jobActive())return
  if(!env.manual()&&(!siteStatus.projects.some(p=>p.id===selectedProject())||env.noModel()))return env.settings()
  const settings=env.settingsForCanvas()
  if(settings&&settings.aspectRatio!=='auto'){
   const [w,h]=dims(state()),[a,b]=settings.aspectRatio.split(':').map(Number)
   if(a*h!==b*w&&!confirm('当前模型不支持画布比例，将以 '+settings.aspectRatio+' 生成，画布保留 '+w+' × '+h+'。继续查看报价？'))return
  }
  if(!env.manual()&&env.empty()){$('kcBrief').focus();return toast('先写一句场景描述，或添加角色、标题和灵感标签。')}
  professional();generate()
 })
 click('composerEntry',show)
 new MutationObserver(()=>{$('kcFeedback').textContent=$('persistence').textContent}).observe($('persistence'),{childList:true,subtree:true,characterData:true})
 return {show,hide,refresh}
}
