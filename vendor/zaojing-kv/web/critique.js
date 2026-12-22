import {canvas,cardRects,dims,layout} from './art.js'
import {coverage} from './analyze.js'

const labels={depth:'空间与透视',motion:'力量与惯性',identity:'角色识别',fidelity:'画风一致性',framing:'界面与裁切',fix:'优先修改'}
const fixes={
 '拉开纵深':'明确唯一最近端，调整它与躯干、后景的遮挡和尺度差，使前中后层分开。避免额外特效。',
 '强化动势':'保持原招式，统一视线、肩胯转动、发力方向，让现有衣摆和配件随动作滞后。',
 '理清群像':'主角最近，其余人物拉开高低和前后距离，保留每个人的脸和出招轮廓，不增减角色。',
 '保护主体':'调整过大的近端和不自然的遮挡，清晰露出面部和关键动作，修正肢体连接与比例。',
 '避让大厅':'保留连续场景，将面部、关键动作和接触点移到中上部，避开左上标题和下方卡列，底部自然延伸、逐渐收暗。'
}
function sample(im){
 const k=Math.min(1,1024/Math.max(im.width,im.height)),a=canvas(Math.round(im.width*k),Math.round(im.height*k))
 a.getContext('2d').drawImage(im,0,0,a.width,a.height)
 return a.toDataURL()
}
const unavailable='联网分析仅支持当前工作台已连接的本机 Codex。可在顶部切换引擎。'
export function referenceReview({button,im,route,api,description,feedback}){
 button.hidden=true;button.disabled=true
 if(button.disabled){button.title=unavailable;feedback.textContent='';return}
 feedback.textContent='可选。仅点击并确认后发送这张参考图的缩略图，可能消耗额度。'
 button.onclick=async()=>{
   if(!confirm('用造境的本机 Codex 联网分析这张参考图的缩略图？可能消耗额度，不会生成图片。'))return
   button.disabled=true;feedback.textContent='正在分析镜头与空间…'
   try{
     const r=await api('review',{type:'reference',route:route.id,images:[sample(im)]})
     if(!button.isConnected)return
     const text=[r.camera,r.depth,r.motion].join('。')
     feedback.textContent=text
     const use=document.createElement('button')
     use.textContent='采用为构图说明'
     use.onclick=()=>{
       if(description.value&& !confirm('用镜头分析结果替换当前构图说明？'))return
       description.value=text.slice(0,description.maxLength);use.textContent='已采用';use.disabled=true
     }
     feedback.append(use)
   }catch(e){feedback.textContent=e.message}
   finally{button.disabled=false}
 }
}
export function diagnose({st,route,api,preview,modal,$,image,source,improve}){
 const [w,h]=dims(st),wide=w/h>=1.5&&w/h<=1.9
 const art=preview(st,1200,{bare:true}).canvas
 modal('画面诊断','<div id="checkGrid"><div><div id="checkImage"></div><div class="sheet" id="checkPositions"></div><p id="checkText" role="status"></p><small>本机估算显著前景被占位区域覆盖的比例，无法区分脸、手或背景细节。请结合画面核对。</small></div>'+
  '<div><h3>美术检查</h3><p id="checkTips"></p><button id="inspectAI">AI 诊断</button><small id="reviewCost"></small><div id="report"></div>'+
  '<h3>针对性优化</h3><div id="fixes" class="sheet"></div><textarea id="adjustBrief" maxlength="360" rows="3" placeholder="选择上面的修改方向，或写下具体要求"></textarea><small id="improveInfo"></small></div></div>'+
  '<div class="foot"><button id="checkDone">返回画布</button><button class="primary" id="improve">优化为新方案 · 1 张</button></div>',true)
 const target=$('checkText'),box=$('checkImage'),output=$('report'),edit=$('adjustBrief'),action=$('improve')
 const picture=canvas(art.width,art.height),pen=picture.getContext('2d')
 box.append(picture)
 let measure,focus=wide&&st.hall ? .5 : null
 const rect=([x,y,w,h])=>({x:x/100,y:y/100,w:w/100,h:h/100})
 const areas=layout(st)
 const percent=r=>Math.round(100*r)+'%'
 function show(){
   pen.drawImage(art,0,0)
   const reserved=[]
   if(focus!==null){
     reserved.push({...rect([3,4,43,18]),name:'标题'})
     for(const r of cardRects(w,h,focus))reserved.push({x:r.x/w,y:r.y/h,w:r.w/w,h:r.h/h,name:r.i?'普通卡':'焦点卡'})
   }else if(!st.hall){
     if(st.title||st.sub)reserved.push({...rect(areas[1]),name:'标题'})
     if(st.cta)reserved.push({...rect(areas[2]),name:'按钮'})
     if(st.logo)reserved.push({...rect(areas[3]),name:'Logo'})
   }
   const totals=new Map()
   for(const r of reserved){
     const zone=[r.x*picture.width,r.y*picture.height,r.w*picture.width,r.h*picture.height]
     pen.fillStyle=r.name==='普通卡'?'#111627ab':'#7152bba8'
     pen.fillRect(...zone);pen.strokeStyle='#ffffffbd';pen.lineWidth=2;pen.strokeRect(...zone)
     if(measure)totals.set(r.name,(totals.get(r.name)||0)+measure(r))
   }
   target.textContent=!reserved.length?'当前为纯图。请检查主体轮廓和画幅边缘。':
    measure===undefined?'正在本机检查遮挡…':!measure?'主体不明确或模型不可用，请按色块位置手动核对。':
     '预计遮挡　'+[...totals].map(([name,value])=>name+' '+percent(value)).join('　')
   for(const b of $('checkPositions').children)b.setAttribute('aria-pressed',String(b.value===String(focus)))
 }
 if(wide)for(const [v,label] of [[null,'当前画幅'],[.32,'左卡'],[.5,'中卡'],[.69,'右卡']]){
   const b=document.createElement('button');b.textContent=label;b.value=String(v)
   b.onclick=()=>{focus=v;show()};$('checkPositions').append(b)
 }
 show()
 coverage(art).catch(()=>null).then(fn=>{if(box.isConnected){measure=fn;show()}})
 $('checkTips').textContent='看清最近端与后景的距离、发力方向、面部和肢体遮挡。'+(st.hall?'检查卡片上沿，确保场景自然延伸至底部。':'缩小画面后，确认第一眼仍能辨认主角。')
 const ai=$('inspectAI'),cost=$('reviewCost');ai.hidden=true;cost.hidden=true
 ai.disabled=!route?.review
 cost.textContent=!route?.review?unavailable:'确认后通过本机 Codex 联网发送成图预览'+(source?'和画风基准缩略图':'')+'，可能消耗额度。'
 ai.onclick=async()=>{
   if(!confirm(cost.textContent+' 只做诊断，继续吗？'))return
   ai.disabled=true;output.textContent='正在分析成图…'
   try{
     const images=[sample(art)]
     if(source)images.push(sample(await image(source)))
     const result=await api('review',{type:'art',route:route.id,images,hall:!!st.hall,roles:st.heroes?.length||0})
     if(!output.isConnected)return
     output.replaceChildren()
     for(const [key,label] of Object.entries(labels)){
       const paragraph=document.createElement('p'),title=document.createElement('b')
       title.textContent=label+'　';paragraph.append(title,result[key]);output.append(paragraph)
     }
     const use=document.createElement('button');use.textContent='采用修正建议'
     use.onclick=()=>{edit.value=result.fix.slice(0,360);edit.focus();update()}
     output.append(use)
   }catch(e){output.textContent=e.message}
   finally{ai.disabled=false}
 }
 const available=route&&!['none','layout'].includes(route.id)
 const channel=route?.id==='local'?'仅本机处理':'将发送当前画面和修改要求到所选引擎，可能计费'
 $('improveInfo').textContent=available?route.label+' · '+channel+'。保留原图。':'请先连接生图引擎。'
 function update(){action.disabled=!available||!edit.value.trim()}
 for(const [label,text] of Object.entries(fixes)){
   const b=document.createElement('button');b.textContent=label
   b.onclick=()=>{edit.value=text;update();edit.focus()};$('fixes').append(b)
 }
 edit.oninput=update;update()
 $('checkDone').onclick=()=>$('dlg').close()
 action.onclick=()=>{
   if(!edit.value.trim()||!confirm('使用'+route.label+'生成 1 张优化方案？'+channel+'。'))return
   $('dlg').close();improve(edit.value.trim())
 }
}
