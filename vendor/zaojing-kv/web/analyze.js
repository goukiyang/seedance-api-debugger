// No input images leave the browser. The model is fetched from this app on first use.
const N=320, length=N*N
let engine
// Surface actual model bytes, keeping inference local and retryable.
async function openModel(ort,file,label,progress){
 const res=await fetch('./vision/'+file)
 if(!res.ok)throw Error(label+'加载失败')
 const total=Number(res.headers.get('content-length'))
 let bytes
 if(!res.body)bytes=new Uint8Array(await res.arrayBuffer())
 else{
   const chunks=[],reader=res.body.getReader()
   let n=0
   while(true){
     const part=await reader.read()
     if(part.done)break
     chunks.push(part.value);n+=part.value.length
     progress?.(label+' · '+(total?Math.min(100,Math.round(n*100/total))+'%':(n/1048576).toFixed(1)+' MB'))
   }
   bytes=new Uint8Array(await new Blob(chunks).arrayBuffer())
 }
 progress?.(label+' · 正在初始化')
 return ort.InferenceSession.create(bytes,{executionProviders:['wasm']})
}
async function start(progress){
 progress?.('正在加载本机识别组件')
 const ort=await import('./vision/ort.wasm.min.mjs')
 ort.env.wasm.numThreads=1
 ort.env.wasm.wasmPaths=new URL('./vision/',import.meta.url).href
 const model=await openModel(ort,'u2netp.onnx','前景识别',progress)
 return {ort,model}
}
function surface(w,h){
 const a=document.createElement('canvas');a.width=w;a.height=h
 return a.getContext('2d')
}
function pixels(im){
 const c=surface(N,N)
 c.fillStyle='#fff';c.fillRect(0,0,N,N);c.drawImage(im,0,0,N,N)
 return c.getImageData(0,0,N,N).data
}
const clamp=(x,l=0,h=1)=>Math.max(l,Math.min(x,h))
async function segment(p){
 const {ort,model}=await(engine??=start().catch(e=>{engine=null;throw e}))
 const t=new Float32Array(length*3)
 let peak=1
 for(let i=0;i<length;i++)peak=Math.max(peak,p[i*4],p[i*4+1],p[i*4+2])
 for(let k=0;k<3;k++)for(let i=0;i<length;i++)t[k*length+i]=(p[i*4+k]/peak-[.485,.456,.406][k])/[.229,.224,.225][k]
 const result=await model.run({[model.inputNames[0]]:new ort.Tensor('float32',t,[1,3,N,N])},[model.outputNames[0]])
 const m=result[model.outputNames[0]].data
 let lo=1,hi=0
 for(const x of m){lo=Math.min(lo,x);hi=Math.max(hi,x)}
 if(hi-lo<.12)throw Error('主体不明显')
 return m.map(x=>(x-lo)/(hi-lo))
}
let textModel
// Estimate how much of the salient foreground falls under a UI reservation.
// Keep these masks transient. They are never saved in the picture library.
export async function coverage(im){
 const mask=await segment(pixels(im))
 let sum=0
 const integral=new Float64Array((N+1)**2),stride=N+1
 for(let y=0;y<N;y++){
   let row=0
   for(let x=0;x<N;x++){
     const weight=mask[y*N+x]**2
     row+=weight;sum+=weight
     integral[(y+1)*stride+x+1]=integral[y*stride+x+1]+row
   }
 }
 if(sum<5)throw Error('主体不明显')
 const value=(x,y)=>integral[Math.round(clamp(y)*N)*stride+Math.round(clamp(x)*N)]
 return ({x,y,w,h})=>(value(x+w,y+h)-value(x,y+h)-value(x+w,y)+value(x,y))/sum
}
// DB text probability map. We need the positions of type, never its content.
async function lettering(im,progress){
 const {ort}=await(engine??=start(progress).catch(e=>{engine=null;throw e}))
 textModel??=await openModel(ort,'text.onnx','文字定位',progress)
 const k=640/Math.max(im.width,im.height)
 const rounded=n=>Math.max(64,Math.round(n*k/32)*32)
 const w=rounded(im.width),h=rounded(im.height),c=surface(w,h),size=w*h
 c.fillStyle='white';c.fillRect(0,0,w,h);c.drawImage(im,0,0,w,h)
 const pix=c.getImageData(0,0,w,h).data,t=new Float32Array(size*3)
 for(let b=0;b<3;b++)for(let i=0;i<size;i++)t[b*size+i]=(pix[i*4+2-b]/255-[.485,.456,.406][b])/[.229,.224,.225][b]
 const out=await textModel.run({[textModel.inputNames[0]]:new ort.Tensor('float32',t,[1,3,h,w])})
 const prob=out[textModel.outputNames[0]].data,seen=new Uint8Array(size),regions=[]
 for(let i=0;i<size;i++){
   if(seen[i]||prob[i]<.38)continue
   const stack=[i];seen[i]=1
   let x=w,y=h,r=0,d=0,n=0,p=0
   while(stack.length){
     const j=stack.pop(),u=j%w,v=Math.floor(j/w)
     x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);d=Math.max(d,v);n++;p+=prob[j]
     for(const b of [j-w,j+w,j-1,j+1])if(!seen[b]&&prob[b]>.38&&Math.abs(b%w-u)<2){stack.push(b);seen[b]=1}
   }
   if(n>22&&p/n>.6&&r-x>4&&d-y>3&&d-y<h*.38)regions.push({x,y,r,d})
 }
 // Merge disconnected glyphs on one baseline, retaining subtitles separately.
 const lines=[]
 for(const box of regions.sort((a,b)=>a.x-b.x)){
   const line=lines.find(a=>{
     const height=Math.min(a.d-a.y,box.d-box.y)
     return Math.abs(a.y+a.d-box.y-box.d)<height*.85&&box.x-a.r<height*1.65&&Math.abs(a.d-a.y-box.d+box.y)<height*.8
   })
   if(!line)lines.push(box)
   else{line.r=Math.max(line.r,box.r);line.d=Math.max(line.d,box.d);line.y=Math.min(line.y,box.y)}
 }
 return lines.map(({x,y,r,d})=>{
   const margin=Math.min(r-x,d-y)*.58
   const l=clamp(Math.floor(100*(x-margin)/w),1,95),top=clamp(Math.floor(100*(y-margin)/h),1,95)
   return [l,top,clamp(Math.ceil(100*(r+margin)/w)-l,2,99-l),clamp(Math.ceil(100*(d+margin)/h)-top,2,99-top)]
 }).sort((a,b)=>b[2]*b[3]-a[2]*a[3])
}
async function foreground(im,p,progress){
 let lines=[]
 try{lines=await lettering(im,progress)}catch(e){console.warn('文字定位不可用',e.message)}
 // Suppress high-contrast lettering in the saliency input. Leave source pixels intact.
 if(lines.length){
  const c=surface(N,N)
  c.filter='blur(11px)';c.drawImage(im,0,0,N,N)
  const blur=c.getImageData(0,0,N,N).data
  for(const [x,y,w,h] of lines){
    for(let j=Math.floor(N*y/100);j<N*(y+h)/100;j++){
      const i=4*(j*N+Math.floor(N*x/100))
      p.set(blur.subarray(i,4*(j*N+Math.ceil(N*(x+w)/100))),i)
    }
  }
 }
 progress?.("正在提取前景与计算构图")
 const mask=await segment(p)
 for(const [x,y,w,h] of lines)for(let j=Math.floor(N*y/100);j<N*(y+h)/100;j++)mask.fill(0,j*N+Math.floor(N*x/100),j*N+Math.ceil(N*(x+w)/100))
 return {mask,lines}
}
export async function cutout(im,progress){
 const {mask}=await foreground(im,pixels(im),progress)
 const c=surface(N,N),rgba=c.createImageData(N,N)
 for(let i=0;i<length;i++)rgba.data[4*i+3]=255*clamp((mask[i]-.09)/.83)
 c.putImageData(rgba,0,0)
 const out=surface(im.width,im.height)
 out.drawImage(im,0,0)
 out.globalCompositeOperation='destination-in'
 out.drawImage(c.canvas,0,0,im.width,im.height)
 let x=N,y=N,r=0,b=0
 for(let i=0;i<length;i++)if(mask[i]>.24){
   x=Math.min(x,i%N);y=Math.min(y,Math.floor(i/N));r=Math.max(r,i%N);b=Math.max(b,Math.floor(i/N))
 }
 if(r-x<3||b-y<3)throw Error('未检测到有效前景')
 const dx=Math.max(0,x-2)*im.width/N,dy=Math.max(0,y-2)*im.height/N
 const crop=surface(Math.ceil(Math.min(N,r+3)*im.width/N-dx),Math.ceil(Math.min(N,b+3)*im.height/N-dy))
 crop.drawImage(out.canvas,-dx,-dy)
 return crop.canvas.toDataURL()
}
function interval(weights,total,minWidth){
 let a=0,b=N-1,low=total*.018,high=low
 while(a<b&&low>weights[a])low-=weights[a++]
 while(b>a&&high>weights[b])high-=weights[b--]
 const size=clamp(Math.round((b-a+1)*100/N+5),minWidth,98)
 return [clamp(Math.round((a+b)*50/N-size/2),1,99-size),size]
}
export async function analyze(im,progress){
 const p=pixels(im),portrait=im.height>im.width
 const edges=new Float32Array(length)
 let total=0
 for(let i=N+1;i<length;i++){
   if(i%N===0)continue
   const j=i*4
   let v=0
   for(let b=j;b<j+3;b++)v+=Math.abs(p[b]-p[b-4])+Math.abs(p[b]-p[b-4*N])
   edges[i]=Math.min(1,v/300);total+=edges[i]
 }
 let mask,lines=[],method='本机模型识别主体'
 if(total>10)try{({mask,lines}=await foreground(im,p,progress))}catch(e){console.warn('本地前景识别不可用',e.message)}
 if(!mask){mask=edges;method=total>10?'使用边缘密度估算主体':'画面细节不足，已使用默认区域'}
 const xs=new Float32Array(N),ys=new Float32Array(N)
 let sum=0
 for(let i=0;i<length;i++){
   const weight=mask[i]**2
   xs[i%N]+=weight;ys[Math.floor(i/N)]+=weight;sum+=weight
 }
 let [x,w]=interval(xs,sum,portrait?38:19),[y,h]=interval(ys,sum,28)
 if(sum<5)[x,y,w,h]=portrait?[12,22,76,60]:[50,5,46,91]
 const cx=x+w/2
 // Score usable copy space, keeping the upper portion of the foreground clear.
 const options=portrait?[[8,69,84,10],[8,10,84,11],[8,56,84,12],[6,26,54,10],[40,26,54,10]]:
 [[6,33,40,20],[54,33,40,20],[6,15,40,18],[54,15,40,18],[6,54,40,18],[54,54,40,18],[20,66,60,14],[20,13,60,16]]
 function cost([l,t,b,d]){
   let a=0,n=0
   for(let yy=Math.round(t*N/100);yy<(t+d+5)*N/100;yy+=2)for(let xx=Math.round(l*N/100);xx<(l+b)*N/100;xx+=2){
     const i=yy*N+xx
     a+=mask[i]*1.9+edges[i]*.85;n++
   }
   const over=l<cx+w*.2&&l+b>cx-w*.2&&t<y+h*.44&&t+d>y
   return a/n+(over?1.25:0)+Math.abs(t-(portrait?68:33))*.003
 }
 const detected=lines.find(([l,t,b,d])=>b>=15&&d>=4&&b*d>=160&&t<88)
 // Join nearby lines of large display type. A short second line can be
 // missed by the text model, so also check continuity of high-contrast strokes.
 if(detected&&!portrait){
   const [a,b,width,height]=detected
   for(const [l,t,w,h] of lines){
     if(h<height*.59||Math.abs(l+w/2-a-width/2)>width*.24)continue
     const near=Math.max(b,t)-Math.min(b+height,t+h)
     if(near>3||Math.max(t+h,b+height)-Math.min(b,t)>50)continue
     detected[0]=Math.min(a,l);detected[1]=Math.min(b,t)
     detected[2]=Math.max(a+width,l+w)-detected[0]
     detected[3]=Math.max(b+height,t+h)-detected[1]
   }
   if(height>15&&width<36&&b<45&&detected[3]===height){
     const left=Math.floor(a*N/100),right=Math.floor((a+width)*N/100)
     let last=b+height
     for(let r=last-3;r<Math.min(78,b+height*1.7);r++){
       let n=0,k=0
       for(let j=Math.floor(r*N/100);j<(r+1)*N/100;j++)
         for(let i=left;i<right;i++){if(edges[j*N+i]>.5)n++;k++}
       if(n/k>.074)last=Math.max(last,r+1)
       if(r-last>1)break
     }
     if(last-b>height*1.23)detected[3]=last-b
   }
 }
 const title=detected||options.sort((a,b)=>cost(a)-cost(b))[0]
 method+=detected?' · 已定位文字区':' · 标题为推荐位置'
 const [l,t,b,d]=title,bw=portrait?42:26
 const button=[clamp(Math.round(l+(b-bw)/2),2,98-bw),t+d>81?Math.max(2,t-11):Math.min(89,t+d+(portrait?8:14)),bw,portrait?6:7]
 const logo=[l<30&&t<20?79:5,4,16,portrait?5:8]
 return {boxes:[[x,y,w,h],title,button,logo,[4,4,92,92]],method}
}
export function composition(rects){
 const [[x,y,w,h],[l,t,b,d]]=rects
 const side=m=>m<40?'偏左':m>60?'偏右':'居中'
 const place=t+d/2<32?'上方':t+d/2>62?'下方':side(l+b/2)
 return '主体'+side(x+w/2)+' · 标题'+place+(place.endsWith('方')?side(l+b/2):'')
}
