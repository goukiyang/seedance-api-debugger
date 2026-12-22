import {render,slots,slotState} from './art.js'
export function download(blob,name){
 const a=document.createElement('a');a.download=name;a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
const be16=n=>new Uint8Array([n>>8,n]),be32=n=>new Uint8Array([n>>>24,n>>>16,n>>>8,n])
function pixels(c){return c.getContext('2d').getImageData(0,0,c.width,c.height).data}
function plane(data,n){
 const bytes=new Uint8Array(data.length/4)
 for(let k=0;k<bytes.length;k++)bytes[k]=data[k*4+n]
 return bytes
}
// PSD version 1, uncompressed 8-bit RGB, per-layer alpha, Unicode layer names.
async function psd({canvas,layers}){
 const {width:w,height:h}=canvas,records=[],channels=[]
 for(const [i,l] of layers.entries()){
    const str='Layer '+(i+1),name=new Blob([new Uint8Array([str.length]),str,new Uint8Array((4-(str.length+1)%4)%4)])
    const uni=new Blob([be32(l.name.length),...l.name.split('').map(ch=>be16(ch.charCodeAt(0)))])
    const extra=new Blob([be32(0),be32(0),name,'8BIMluni',be32(uni.size),uni,new Uint8Array(uni.size%2)])
    const data=pixels(l.canvas)
    l.canvas.width=l.canvas.height=1
    records.push(be32(0),be32(0),be32(h),be32(w),be16(4))
    for(const id of [0,1,2,-1]){
      records.push(be16(id),be32(w*h+2))
      channels.push(be16(0),new Blob([plane(data,id<0?3:id)]))
    }
    await new Promise(resolve=>setTimeout(resolve,0))
    records.push('8BIMnorm',new Uint8Array([255,0,8,0]),be32(extra.size),extra)
 }
 const info=new Blob([be16(layers.length),...records,...channels])
 const block=new Blob([be32(info.size),info,be32(0)])
 const data=pixels(canvas)
 canvas.width=canvas.height=1
 return new Blob(['8BPS',be16(1),new Uint8Array(6),be16(3),be32(h),be32(w),be16(8),be16(3),be32(0),be32(0),be32(block.size),block,be16(0),...[0,1,2].map(i=>new Blob([plane(data,i)]))],{type:'image/vnd.adobe.photoshop'})
}
const le=n=>be32(n).reverse(),short=n=>be16(n).reverse()
const crcTable=Uint32Array.from({length:256},(_,v)=>{
 for(let i=0;i<8;i++)v=(v>>>1)^((v&1)?0xedb88320:0)
 return v
})
export async function zip(files){
 let offset=0;const data=[],directory=[]
 for(const [name,blob] of files){
   const file=new TextEncoder().encode(name)
   let crc=-1
   // Bound the checksum working set even for very large layered documents.
   for(let start=0;start<blob.size;start+=1048576){
     const bytes=new Uint8Array(await blob.slice(start,start+1048576).arrayBuffer())
     for(let i=0;i<bytes.length;i++)crc=(crc>>>8)^crcTable[(crc^bytes[i])&255]
   }
   const header=[short(20),short(2048),short(0),short(0),short(33),le(~crc),le(blob.size),le(blob.size),short(file.length),short(0)]
   data.push(le(0x04034b50),...header,file,blob)
   directory.push(le(0x02014b50),short(20),...header,new Uint8Array(10),le(offset),file)
   offset+=30+file.length+blob.size
 }
 const cd=new Blob(directory)
 return new Blob([...data,cd,le(0x06054b50),le(0),short(files.length),short(files.length),le(cd.size),le(offset),short(0)],{type:'application/zip'})
}
export async function output(s,sizes,format,options){
 const files=[],name=(s.title||'KV').replace(/[\\/:*?"<>|]/g,'_').slice(0,40)
 for(const [w,h] of sizes){
   const idx=options.suite?slots.findIndex(([,x,y])=>x===w&&y===h):-1
   options.progress?.(files.length+1,sizes.length)
   await new Promise(resolve=>setTimeout(resolve,0))
   const result=render(idx>=0?slotState(s,idx):{...s,custom:[w,h]},w,h,{...options,layers:format==='psd'})
   const blob=format==='psd'?await psd(result):await new Promise(r=>result.canvas.toBlob(r,format==='jpg'?'image/jpeg':'image/png',.96))
   result.canvas.width=result.canvas.height=1
   if(!blob)throw Error('无法生成文件，请尝试较小尺寸')
   files.push([name+'-'+(idx>=0?slots[idx][0]+'-':s.hall?'大厅背景-':'')+w+'x'+h+'.'+format,blob])
 }
 if(files.length===1)download(files[0][1],files[0][0]);else download(await zip(files),name+'-多尺寸.zip')
}
