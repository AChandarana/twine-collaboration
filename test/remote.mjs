import {Y,edit,encode,apply,materialize} from '../client/model.js'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {pathToFileURL} from 'node:url'
export async function smoke(base,key){
 const uid=()=>crypto.randomUUID()
 const room=uid(),pid=uid(),d=new Y.Doc()
 edit(d,{ifid:uid(),name:'Connectivity test',startPassage:pid,passages:[{id:pid,tags:[],name:'Start',text:'OK'}]},null,'seed')
 const a=new WebSocket(base.replace(/^http/,'ws')+'/rooms/'+room)
 let b
 async function exchange(ws,data,expect){
  const p=new Promise((ok,no)=>{
   const timer=setTimeout(()=>no(Error('No '+expect+' from sync service')),8000)
   function listen(e){
    const m=JSON.parse(e.data)
    if(m.type!==expect&&m.type!=='error')return
    clearTimeout(timer);ws.removeEventListener('message',listen)
    if(m.type==='error')no(Error(m.message));else ok(m)
   }
   ws.addEventListener('message',listen)
  })
  if(data)ws.send(JSON.stringify(data))
  return p
 }
 try{
  await once(a,'open',{signal:AbortSignal.timeout(10000)})
  await exchange(a,{type:'login',create:encode(d),key,token:uid(),name:'Check'},'ready')
  const {token}=await exchange(a,{type:'invite',role:'editor',label:'Test'},'invited')
  b=new WebSocket(a.url)
  await once(b,'open',{signal:AbortSignal.timeout(10000)})
  const ready=await exchange(b,{type:'login',token,name:'Second'},'ready')
  const remote=new Y.Doc();apply(remote,ready.data)
  const next=materialize(remote);next.passages[0].text='Verified'
  edit(remote,next,materialize(remote))
  const result=exchange(a,null,'update')
  await exchange(b,{type:'update',data:encode(remote)},'ack')
  apply(d,(await result).data)
  assert.equal(materialize(d).passages[0].text,'Verified')
  console.log('Two clients exchanged the test edit.')
 }finally{a.close();b?.close()}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const {base,key}=JSON.parse(readFileSync('connection.json'))
 await smoke(base,key)
}
