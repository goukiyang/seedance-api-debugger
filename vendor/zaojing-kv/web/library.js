// Keep images out of draft JSON. The local service stores identical bytes only once.
export function localLibrary(api){
 const call=(op,fields)=>api('library',{op,...fields})
 const hashes=new Map(),images=new Map(),writing=new Map(),revisions=new Map()
 function remember(src,key){
   hashes.set(src,key);images.set(key.$pic,src)
   if(images.size>32){
     const id=images.keys().next().value
     images.delete(id)
   }
 }
 const isImage=x=>typeof x==='string'&&/^data:image\/(png|webp|jpeg);base64,/.test(x)
 function replace(value,fn){
   if(!value||typeof value!=='object'||value.$pic)return fn(value)
   if(Array.isArray(value))return value.map(x=>replace(x,fn))
   return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,replace(v,fn)]))
 }
 function packNow(value){
   return replace(value,v=>{
     if(!isImage(v))return v
     if(!hashes.has(v))throw Error('正在写入原图')
     return hashes.get(v)
   })
 }
 async function pack(value){
   const refs=new Map()
   replace(value,v=>{if(isImage(v))refs.set(v,hashes.get(v))})
   for(const [src,id] of refs){
     if(id)continue
     if(!writing.has(src))writing.set(src,call('media',{src}).then(key=>{
       remember(src,key);return key
     }).finally(()=>writing.delete(src)))
     refs.set(src,await writing.get(src))
   }
   return replace(value,v=>refs.get(v)||v)
 }
 async function unpack(value){
   const refs=new Map(),keys=new Map()
   replace(value,v=>{if(v?.$pic){refs.set(v.$pic,images.get(v.$pic));keys.set(v.$pic,v)}})
   for(const [hash,src] of refs){
     if(src)continue
     const key=keys.get(hash),data=await call('image',{hash,referenceImageId:key.$referenceImageId})
     remember(data,key);refs.set(hash,data)
   }
   return replace(value,v=>v?.$pic?refs.get(v.$pic):v)
 }
 async function store(method,arg){
   if(method==='get'){const row=await call('get',{id:arg});if(row)revisions.set(row.id,row._revision||0);return unpack(row)}
   if(method==='delete')return call('delete',{id:arg})
   const packed=await pack(arg);packed._revision=revisions.get(arg.id)??arg._revision??0
   const result=await call(method,{row:packed})
   if(result?._revision){revisions.set(arg.id,result._revision);arg._revision=result._revision}
   if(method==='put'&&result.skipped&&arg.kind!=='draft')throw Error('此记录已移除，请另存一份')
   return arg.id
 }
 const rows=async kind=>{const result=await call('list',{kind});for(const row of result)if(!revisions.has(row.id))revisions.set(row.id,row._revision||0);return result}
 async function all(kind,project=x=>x){
   // Project summaries before fetching media so history never loads every original.
   const result=[]
   for(const row of await rows(kind))result.push(await unpack(project(row)))
   return result
 }
 async function register(src,reference){const key=await call('attach',{src,...reference});remember(src,key);return key}
 async function restore(row,version){const saved=await call('restore',{id:row.id,kind:row.kind,version,revision:row._revision});revisions.set(saved.id,saved._revision);return unpack(saved)}
 return {store,rows,all,pack,packNow,unpack,register,restore,reference:src=>hashes.get(src),revision:id=>revisions.get(id),expectRevision:(id,revision)=>revisions.set(id,revision)}
}
