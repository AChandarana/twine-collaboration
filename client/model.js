import * as Y from '../vendor/yjs/src/index.js'
export {Y}
export function pack(bytes){
 let s=''
 for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384))
 return btoa(s)
}
export const unpack=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
export const encode=doc=>pack(Y.encodeStateAsUpdate(doc))
export const apply=(doc,data)=>Y.applyUpdate(doc,unpack(data),'remote')
export function splice(a,b){
 let i=0,j=0
 while(i<a.length&&a[i]===b[i])i++
 if(i&&i<a.length&&/[\uDC00-\uDFFF]/.test(a[i]))i--
 while(j<Math.min(a.length,b.length)-i&&a[a.length-j-1]===b[b.length-j-1])j++
 if(j&&/[\uDC00-\uDFFF]/.test(a[a.length-j]))j--
 return [i,a.length-i-j,b.slice(i,b.length-j)]
}
const storyKeys=['name','ifid','storyFormat','storyFormatVersion','startPassage','tagColors','tags','snapToGrid','script','stylesheet']
const cardKeys=['name','left','top','width','height','tags','text']
const textKeys=new Set(['text','script','stylesheet'])
const equal=(a,b)=>a===b||JSON.stringify(a)===JSON.stringify(b)
function write(map,keys,newValue,oldValue={}){
 for(const k of keys){
  const value=newValue[k]
  if(equal(value,oldValue[k]))continue
  if(textKeys.has(k)){
   if(!map.has(k))map.set(k,new Y.Text())
   const t=map.get(k),[at,count,insert]=splice(t.toString(),value||'')
   if(count)t.delete(at,count)
   if(insert)t.insert(at,insert)
  }else map.set(k,value)
 }
}
// Diff the last rendered state. Never write local UI fields or replace remote text wholesale.
export function edit(doc,next,prev,origin='local'){
 doc.transact(()=>{
  const root=doc.getMap('story')
  if(!root.has('passages'))root.set('passages',new Y.Map())
  write(root,storyKeys,next,prev||{})
  const cards=root.get('passages'),before=new Map(prev?.passages.map(p=>[p.id,p]))
  for(const p of next.passages){
   if(!cards.has(p.id))cards.set(p.id,new Y.Map())
   write(cards.get(p.id),cardKeys,p,before.get(p.id))
   before.delete(p.id)
  }
  for(const k of before.keys())cards.delete(k)
 },origin)
}
function pick(row,keys){
 const out={}
 for(const k of keys)if(row[k]!==undefined)out[k]=row[k]
 return out
}
export function materialize(doc,local={}){
 const raw=doc.getMap('story').toJSON()
 if(!raw.passages||!raw.ifid||!raw.name)throw Error('Missing story data')
 const fields=pick(raw,storyKeys),id=local.id||crypto.randomUUID()
 const old=new Map(local.passages?.map(p=>[p.id,p]))
 const names=new Set()
 const passages=Object.entries(raw.passages).sort(([a],[b])=>a.localeCompare(b)).map(([pid,p])=>{
  if(!/^[\da-f-]{36}$/i.test(pid)||!p.name||typeof p.text!=='string'||!Array.isArray(p.tags))throw Error('Invalid passage')
  let name=p.name,n=1
  while(names.has(name))name=p.name+' ('+(++n)+')'
  names.add(name)
  return {id:pid,story:id,selected:!!old.get(pid)?.selected,highlighted:false,...pick(p,cardKeys),name}
 })
 if(!passages.some(p=>p.id===fields.startPassage))fields.startPassage=passages[0]?.id||''
 return {...fields,id,passages,zoom:local.zoom||1,selected:!!local.selected}
}
// Native HTML numbers passages anew on every save. Recover their shared IDs by name on reopen.
export function alignIds(local,shared){
 const ids=new Map(shared.passages.map(p=>[p.name,p.id]))
 const passages=local.passages.map(p=>({...p,id:ids.get(p.name)||p.id}))
 return {...local,passages,startPassage:passages[local.passages.findIndex(p=>p.id===local.startPassage)]?.id||''}
}
export function sameContent(a,b){
 const canon=s=>[...storyKeys.filter(k=>k!=='snapToGrid').map(k=>s[k]),s.passages.map(p=>[p.id,...cardKeys.map(k=>p[k])]).sort()]
 return equal(canon(a),canon(b))
}
export const roleCanEdit=r=>['owner','manager','editor'].includes(r)

