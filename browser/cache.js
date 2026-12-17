// Some browsers restrict IndexedDB when files are opened directly from disk.
const db=new Promise(resolve=>{
 try{
  const open=indexedDB.open('TwinePortable',1)
  open.onupgradeneeded=()=>open.result.createObjectStore('stories')
  open.onsuccess=()=>resolve(open.result)
  open.onerror=()=>resolve(null)
  open.onblocked=()=>resolve(null)
 }catch{resolve(null)}
})
export async function cache(key,value){
 const handle=await db
 if(!handle){
  const k='cache:'+key
  if(value===undefined)return JSON.parse(window.tcStorage.getItem(k)||'null')
  if(value===null)window.tcStorage.removeItem(k)
  else window.tcStorage.setItem(k,JSON.stringify(value))
  return
 }
 const store=handle.transaction('stories',value===undefined?'readonly':'readwrite').objectStore('stories')
 const r=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key)
 return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
}

