// Private namespace for the portable edition. Fall back to a session if the browser denies storage.
;(()=>{
 let storage
 try{localStorage.setItem('twineCollab:probe','1');localStorage.removeItem('twineCollab:probe');storage=localStorage}catch{}
 const tmp=new Map(),prefix='twineCollab:'
 const api={getItem(k){return tmp.has(k)?tmp.get(k):storage?.getItem(prefix+k)??null},
  setItem(k,v){if(storage)try{storage.setItem(prefix+k,String(v));tmp.delete(k);return}catch{}tmp.set(k,String(v))},
  removeItem(k){tmp.delete(k);storage?.removeItem(prefix+k)}}
 window.tcStorage=new Proxy(api,{get:(o,k)=>k in o?o[k]:o.getItem(k),set:(o,k,v)=>{o.setItem(k,v);return true}})
})()
