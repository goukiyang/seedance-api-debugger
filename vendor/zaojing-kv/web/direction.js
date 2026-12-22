import {ideaItems,dims,group} from './art.js'

export const levels=['自动','自然舒展','适度动感','强烈冲击','极致破框']
export const axes={
 motion:['动势方向','迎面冲屏','斜向突进','横向扫击','向上爆发','向下俯冲','旋转环绕','静态展示'],
 near:['前景重点','拳头','脚部','手掌','武器','球体','载具','产品','技能','环境前景'],
 height:['机位高度','贴地','低机位','平视','高机位','垂直俯视'],
 distance:['取景距离','极近特写','近景','中近景','中景','全景','远景'],
 lens:['镜头类型','超广角','广角','标准镜头','长焦','鱼眼'],
 roll:['画面倾斜','水平稳定','轻微倾斜','强烈倾斜'],
 space:['空间层次','前大后小','纵深递进','交错遮挡','多层群像','环绕包围','平面展开'],
 trail:['动作惯性','衣摆后扬','发丝甩动','配件滞后','碎屑拖尾','水花飞溅','克制静止']
}
const families=[
 [/三视图|拆件图|局内素材|立绘设定|正交视图/,1,'比例优先','保持设定比例与各部件完整，不改变既定视角'],
 [/拳|搏击|格斗|对战|功夫|飞踢|跆拳|乱斗|武术|摔跤/,3,'格斗','主攻动作从支撑脚经髋肩传至出招端，防守侧后收，避免双侧等大'],
 [/射击|射手|弓箭|枪战|刀剑|斩击|机甲|战场|空战/,3,'战斗','沿主要装备或攻击方向拉开纵深，保留握持点与视线，远处目标回应发力方向'],
 [/卡丁车|车|竞速|漂移|快艇|飞行/,3,'竞速','突出领跑者的前缘，后方沿弯道或航迹递远，保留轮廓和行进空间'],
 [/篮[球筐]|足球|排球|网球|羽球|羽毛球|球拍|乒乓|棒球|扣篮|射门/,3,'球类','围绕球与手、脚或球拍的触点拉开纵深，运动方向可读，避免球体遮脸'],
 [/跑酷|闯关|运动|体感|滑雪|滑板|舞蹈|节奏|跳跃|冲刺/,2,'体感动作','保留动作起点、重心与落点，四肢轮廓可读，节奏沿运动轨迹传递'],
 [/产品|主机体验|新品发布|手柄|商品|开箱|宣传产品/,1,'产品展示','保住产品外形、按键比例与商标区域，前后层次由材质反光和道具建立'],
 [/益智|农场|养成|陪伴|亲子|启蒙|休闲|经营|合家欢|治愈|甜品|萌宠|烘焙|瑜伽|三消|拼图/,1,'轻松互动','用视线和交接点组织互动，保留亲切表情与完整轮廓'],
 [/./,2,'场景叙事','让近景引向主题焦点，远景交代故事背景，动静服从主题']
]
const cameras={
 '低机位仰拍':{height:'低机位'},'高位俯拍':{height:'高机位'},'垂直俯视':{height:'垂直俯视'},
 '超广角':{lens:'超广角'},'强透视近拍':{lens:'广角',distance:'近景'},'长焦压缩':{lens:'长焦'},
 '鱼眼镜头':{lens:'鱼眼'},'全身镜头':{distance:'全景'},'平视中景':{height:'平视',distance:'中景'},
 '电影远景':{distance:'远景'},'荷兰角':{roll:'强烈倾斜'},'贴地跟拍':{height:'贴地'},
 '面部特写':{distance:'极近特写'},'细节微距':{distance:'极近特写'}
}
const energy=[
 '',
 '比例自然，保留主体完整外轮廓，靠柔和叠景体现距离，不夸大近端',
 '自然比例，形成适度大小差，借前后错位表现节奏',
 '明确一个最近端，前后尺度明显分开，透视短缩沿运动轴渐变',
 '唯一最近端突破视觉边界，近端显著放大，向深处迅速收束。只允许非关键边缘出画'
]
const motions={
 '迎面冲屏':'由后向前沿视轴推进，近端偏离面部中心',
 '斜向突进':'由远处斜切入近景，沿对角方向预留前进空间',
 '横向扫击':'沿横向发力，留出挥动弧线，侧向剪影清楚',
 '向上爆发':'从下向上发力，上方保留上升余量',
 '向下俯冲':'从高处斜向下冲入焦点，在安全区内完成动作',
 '旋转环绕':'围绕主轴转向，外侧轨迹舒展，内侧轮廓收紧',
 '静态展示':'重心平稳，依靠视线与明暗建立方向'
}
const depths={
 '前大后小':'只放大最近的结构，向后依次收小',
 '纵深递进':'前景引入、中景聚焦、远景收束，层层拉开',
 '交错遮挡':'前缘仅遮住后方次要轮廓，露出关节与关键连接点',
 '多层群像':'主角靠前，配角分两层高低错开，动作各异且共同指向焦点',
 '环绕包围':'远近元素绕焦点展开开口弧形，保留呼吸空间',
 '平面展开':'减少叠压，以并列轮廓和轮廓间隙区分主体'
}
const variants=[
 ['主角近景','把视觉重量集中在最先接近观众的部位，主体轮廓由近向远收束'],
 ['英雄集结','用稳固的三角层次托起核心，左右两翼的尺度和高度不同'],
 ['斜向追击','沿斜线错开前后层，反向留出动势空间，用环境引导视线回到主角'],
 ['交锋瞬间','用相对的视线与动作向一个交锋点汇聚，避免平铺或分屏']
]
const calm=[
 ['轮廓展示','保留主体外形和周围留白，用干净明暗分离轮廓'],
 ['互动焦点','突出主体之间或主体与道具的联系，视觉重心落在交接处'],
 ['环境叙事','让环境沿弧线向内引导，沿途安排有意义的远近线索'],
 ['细节呼应','以近处细节呼应主体的标志性形状，远处简化']
]
const profileKey=(st,items)=>{
 const topic=items.find(t=>t.name==='题材')
 const text=(st.brief||'')+' '+items.map(i=>i.label).join(' ')
 if(families[0][0].test(text))return families[0]
 const select=t=>families.slice(1,-1).find(f=>f[0].test(t))
 // Do not turn an unrelated shot into a fighting scene because of a supporting effect.
 const f=select(topic?.label||'')||select(st.brief||'')
 if(f)return f
 const section=topic?.section
 if(section==='格斗与动作')return families[1]
 if(section==='射击与战术')return families[2]
 if(section==='球类与体育'||section==='体感与派对')return families[5]
 if(section==='模拟与养成'||section==='益智与启蒙')return families[7]
 return (!topic&&select(text))||families.at(-1)
}
export function direction(st){
 const all=ideaItems(st), d=st.direction||{},tags=all.map(i=>i.label)
 const [,suggested,kind,story]=profileKey(st,all)
 const cut=all.find(i=>i.name==='镜头')?.label,framing=all.find(i=>i.name==='构图')?.label
 const camera=cameras[cut]||{},opts={},notes=[],ignore=[]
 for(const k in axes)if(axes[k].slice(1).includes(d[k]))opts[k]=d[k]
 const locked=kind==='比例优先'||/固定机位|保持原机位|锁定机位/.test((st.brief||'')+' '+(st.temp?.description||''))
 const custom=Object.keys(camera).some(k=>opts[k]&&opts[k]!==camera[k])||
   cut==='强透视近拍'&&(opts.space==='平面展开'||d.level==='自然舒展')||
   cut==='等距视角'&&(opts.height||opts.lens)||
   cut==='侧面交锋'&&opts.motion==='迎面冲屏'
 if(locked){
   if(cut)ignore.push(cut)
   if(cut||Object.keys(opts).some(k=>['height','distance','lens','roll'].includes(k)))notes.push('已保留固定机位，略过其他镜头设置')
 }else if(custom){notes.push('张力设置优先，已略过「'+cut+'」');ignore.push(cut)}
 const active=locked?{}:{...(custom?{}:camera),...opts}
 if(!locked){
   const brief=st.brief||''
   if(!active.lens&&/长焦/.test(brief))active.lens='长焦'
   if(!active.distance&&/远景取景|远景镜头|全景镜头|全景取景/.test(brief))active.distance=brief.includes('远景')?'远景':'全景'
 }
 if(active.lens==='长焦'&&['前大后小','破框构图'].includes(framing)){
   ignore.push(framing);notes.push('长焦优先，略过「'+framing+'」')
 }
 if(active.lens==='长焦'&&opts.space==='前大后小'){
   opts.space='交错遮挡';notes.push('长焦下用交错遮挡表达层次')
 }
 const exact=kind==='比例优先'||cut==='等距视角'&&!custom
 if(exact){
   for(const i of all)if(['破框构图','前大后小','斜向俯冲'].includes(i.label))ignore.push(i.label)
   delete opts.motion;delete opts.near;delete opts.space;delete opts.trail
 }
 const force=active.lens==='长焦'?'长焦压缩':['远景','全景'].includes(active.distance)?active.distance:
   opts.space==='平面展开'?'平面展开':cut==='侧面交锋'&&!custom?'侧面交锋':''
 const wanted=levels.indexOf(d.level)>0?levels.indexOf(d.level):suggested
 const level=exact?1:force?Math.min(2,wanted):wanted
 if(level!==wanted)notes.push('保留'+(exact?'设定比例':force)+'，减弱近端夸张')
 const count=st.heroes?.length||0
 const alone=count?count===1:/单人|独自/.test(st.brief||'')
 const multi=!alone&&(count>1||opts.space==='多层群像'||/群像|小队|团队|多人|伙伴|合家欢|双人|对决|对峙|[二三四五六七八九2-9]人/.test([st.brief,...tags].join(' ')))
 if(alone){
   const teamTags=tags.filter(t=>['格斗群像','群像扇形','左右对峙','对拳碰撞','背靠背','击掌合作','主角C位','侧面交锋'].includes(t))
   if(teamTags.length||opts.space==='多层群像'){
     ignore.push(...teamTags);notes.push('仅一个角色，用环境衬托主角，略过多人配合')
     if(opts.space==='多层群像')opts.space='纵深递进'
   }
 }
 const chooseCamera=!st.temp?.description&&!st.refs?.some(r=>r.type==='构图')&&!locked&&(!cut||ignore.includes(cut))&&!/俯拍|仰拍|广角|长焦|机位|镜头|平视|俯视|鱼眼|特写|远景|全景/.test(st.brief||'')
 const fixed=!!(framing&&!ignore.includes(framing)||st.temp||!st.autoLayout||st.hall||group(st.tpl)===3)
 const mode=st.direction?.batch==='slight'?'slight':'explore'
 const automatic=level>=3?
  [['低机位','中近景','广角'],['低机位','中景','广角'],['高机位','中景','广角'],['平视','中近景','广角']]:
  [['平视','中景','标准镜头'],['平视','中近景','标准镜头'],['高机位','全景','标准镜头'],['低机位','中景','标准镜头']]
 function lens(i){
   if(locked)return '固定机位，保留原有视角与设计比例'
   const auto=chooseCamera?automatic[fixed||mode==='slight'?0:i]:[]
   return [active.height||auto[0],active.distance||auto[1],active.lens||auto[2],active.roll].filter(Boolean).join(' · ')||
     (cut&&!ignore.includes(cut)?cut:'遵循主题或参考图的机位')
 }
 const [w,h]=dims(st)
 const ratio=h>w?'竖幅沿纵向建立层次，左右收住主体轮廓':w>h*2?'横幅沿长边展开，避免上下截断关键部位':'按画幅保留主体与视线延伸空间'
 const choices=level===1||kind==='产品展示'||kind==='轻松互动'?calm:variants
 const size=st.hall?'关键脸部、最近端和动作接触点共同安排在中上部，避开左上标题与下方卡列。下半部只延伸非关键轮廓和环境，不以横线截断。':''
 const layered=multi?'仅主角占最近层，其余人物按原人数分层，避免脸部、手脚与他人轮廓粘连。':alone?'仅一个主角，不增加同伴或对手。':''
 const action=all.find(i=>i.name==='动作'&&!ignore.includes(i.label))?.label
 const first=opts.near||(/重拳|拳击|升龙拳/.test(action||'')?'拳头':/踢|凌空抽射/.test(action||'')?'脚部':kind==='球类'?'球体':kind==='竞速'?'载具':kind==='产品展示'?'产品':'')
 const trajectory=opts.motion||(!action&&!framing&&level>2&&kind==='竞速'?'斜向突进':'')
 const effects=opts.trail|| (trajectory==='静态展示'||level===1?'克制静止':'现有发丝、衣摆、配件或环境痕迹随运动反向滞后')
 const shared=[
  '画面张力 · '+levels[level]+'。'+energy[level]+'。',
  kind+'。'+story+'。'+(trajectory?trajectory+'，'+motions[trajectory]+'。':'力量方向跟随指定动作。'),
  exact?'完整展示各部件，轮廓分离，不增加透视短缩。':(first?'最近端为'+first:'根据主题和动作选择一个最近端')+'，中层保留视觉核心，后方结构自然退远。'+(opts.space?depths[opts.space]:'遮挡仅限非关键部位，避免关节断裂')+'。',
  '惯性表现为'+effects+'。'+layered+ratio+'。'+size,
  (st.medium==='preset'&&all.some(i=>i.name==='美术风格')?'保护角色身份、物种结构和关键动作，按选定画风重绘。':'保护面部、轮廓和关键动作，保持原有画风与物种结构。')+'仅使用素材和主题已有元素。若冲突，优先遵循明确主题、角色数量、固定构图和安全区，不额外堆特效。'
 ].join('\n')
 function plan(i,n){
   const camera=lens(i)
   const compose=(name,detail='')=>({name,camera,detail,text:['镜头 · '+camera+'。',shared,detail&&'本张构图 · '+name+'。'+detail].filter(Boolean).join('\n')})
   if(n===1)return compose(levels[level])
   if(mode==='slight'||locked)return compose('微调 · '+['轮廓','光影','景深','色温'][i],'保持同一机位、姿态和构图，只微调'+['主体边缘与背景明暗分离','主光方向与补光层次','远近虚实与空气感','环境冷暖与反射光'][i]+'。')
   let [name,note]=choices[i]
   if(choices===variants){
     if(i===0&&multi&&kind==='格斗'&&!opts.near&&!action&&!/踢|腿|摔|剑|刀|棍|闪避|防守|投技/.test(st.brief||'')&&(!opts.motion||opts.motion==='迎面冲屏')){name='迎面重拳';note='以主角来拳为最近端，前臂叠压躯干，后腿退向纵深，脸与拳相互错开'}
     if(i===1&&!multi){name='轮廓展开';note='完整展示关键动作，用稳定的三角轮廓组织支撑点与发力点'}
     if(i===3&&(!multi||kind!=='格斗'||alone)){name='弧线引导';note='环境轮廓沿弧线围绕动作核心，前后景相互呼应，主体仍清晰可见'}
   }
   if(fixed){
     note='保持已选构图和镜头，仅在主体区域内调整。'+['突出最近端与中景的距离','以高低错位强化主体轮廓','让次要元素随运动方向逐层递远','以环境或视线汇聚突出动作接触点'][i]
     name=['近端强调','高低错落','纵深递进','焦点汇聚'][i]
   }
   return compose(name,note+'。')
 }
 return {name:levels[level],kind,notes,ignore,plan,mode,locked,shared}
}

export function setupDirection({$,state,patch,modal,esc}){
 const box=$('directionPanel')
 box.innerHTML='<div class="ideaHead"><h3>画面张力</h3><button id="autoForce" aria-pressed="true">自动</button><button id="planView">查看方案 ›</button></div>'+
  '<div id="power"></div><div id="shotStatus"></div><div id="shotWarning" role="status"></div>'+
  '<div id="shotModes" class="switcher"><button data-batch="explore">多构图探索</button><button data-batch="slight">同构图微调</button></div>'+
  '<details id="manualShot"><summary>专业镜头设置</summary><div id="shotOptions"></div><button id="clearShot">恢复自动镜头</button></details>'
 const buttons=levels.slice(1).map((level,i)=>{
   const b=document.createElement('button');b.title=level+' · '+energy[i+1];b.textContent=level
   b.onclick=()=>patch({level});$('power').append(b);return b
 })
 $('autoForce').onclick=()=>patch({level:'自动'})
 for(const [key,[title,...values]] of Object.entries(axes)){
   const field=document.createElement('label'),sel=document.createElement('select')
   sel.setAttribute('aria-label',title);sel.id='shot-'+key
   sel.add(new Option('自动',''))
   for(const name of values)sel.add(new Option(name,name))
   field.append(title,sel);$('shotOptions').append(field)
   sel.onchange=()=>patch({[key]:sel.value})
 }
 $('clearShot').onclick=()=>patch(Object.fromEntries(Object.keys(axes).map(k=>[k,''])))
 for(const b of $('shotModes').children)b.onclick=()=>patch({batch:b.dataset.batch})
 $('planView').onclick=()=>{
   const s=state(),shot=direction(s),n=+s.count||1
   const entries=Array.from({length:n},(_,i)=>shot.plan(i,n))
   const label=n===1?'单张':shot.mode==='slight'||shot.locked?'同构图微调':'多构图探索'
   modal('构图方案','<div class="shotPlan"><b>'+esc(shot.kind)+' · '+shot.name+' · '+label+'</b>'+
     '<section>'+entries.map((p,i)=>'<article><b>0'+(i+1)+'　'+esc(p.name)+'</b><small>'+esc(p.camera)+'</small><p>'+esc(p.detail)+'</p></article>').join('')+'</section>'+
     '<b>共同要求</b><p>'+esc(shot.shared)+'</p><small>人物、素材画风、模板和安全区优先。'+esc(shot.notes.join('。'))+'</small></div><div class="foot"><button id="backToStudio" class="primary">返回创作</button></div>',n>1)
   $('backToStudio').onclick=()=>$('close').click()
 }
 return function update(){
   const s=state(),d=s.direction||{},shot=direction(s)
   const auto=!d.level||d.level==='自动'
   $('autoForce').setAttribute('aria-pressed',String(auto))
   buttons.forEach((b,i)=>{
     b.setAttribute('aria-pressed',String(!auto&&levels[i+1]===d.level))
     b.classList.toggle('suggest',auto&&levels[i+1]===shot.name)
   })
   for(const key in axes)$('shot-'+key).value=d[key]||''
   $('shotModes').hidden=!(+s.count>1)
   for(const b of $('shotModes').children){
     b.disabled=shot.locked&&b.dataset.batch==='explore'
     const current=(shot.locked?'slight':shot.mode)===b.dataset.batch
     b.classList.toggle('active',current)
     b.setAttribute('aria-pressed',String(current))
   }
   $('shotStatus').textContent=shot.kind+' · '+(auto?'自动匹配':'实际采用')+shot.name+(shot.locked?' · 固定机位':'')
   $('shotWarning').textContent=shot.notes.join('。')
   $('planView').textContent=+s.count>1?'预览 '+s.count+' 个方案 ›':'查看方案 ›'
 }
}
