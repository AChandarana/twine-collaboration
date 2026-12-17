import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync} from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {Y,materialize,edit,apply,encode,alignIds,sameContent,pack} from '../client/model.js'
import {start} from '../server/local.mjs'
import {Room} from '../server/room.js'
import {StoryRoom} from '../server/worker.js'
const uid=()=>crypto.randomUUID()
const pid=uid()
const sample={id:uid(),ifid:uid().toUpperCase(),name:'A Door',storyFormat:'Harlowe',storyFormatVersion:'3.3.9',tags:[],tagColors:{},script:'',stylesheet:'',snapToGrid:true,startPassage:pid,passages:[{id:pid,name:'Start',text:'A door.',tags:[],left:50,top:100,width:100,height:100}]}
const clone=doc=>{const next=new Y.Doc();apply(next,encode(doc));return next}
function seed(){const d=new Y.Doc();edit(d,sample,null,'seed');return d}
function change(doc,mutate){
 const before=materialize(doc),copy=structuredClone(before)
 mutate(copy.passages[0],copy);edit(doc,copy,before)
}
test('Concurrent edits, offline merge, CSS, script, movement, selective undo',()=>{
 const a=seed(),b=clone(a)
 const undo=new Y.UndoManager(a.getMap('story'),{trackedOrigins:new Set(['local'])})
 change(a,(p,s)=>{p.text='A red door.';s.script='// test';p.left=250})
 change(b,(p,s)=>{p.text+=' Open it?';s.stylesheet='p{color:tomato}';p.top=200})
 apply(a,encode(b));apply(b,encode(a))
 const result=materialize(a)
 assert.ok(sameContent(result,materialize(b)))
 assert.equal(result.passages[0].text,'A red door. Open it?')
 assert.equal(result.passages[0].top,200);assert.equal(result.passages[0].left,250)
 assert.equal(result.script,'// test');assert.match(result.stylesheet,/tomato/)
 undo.undo();assert.equal(materialize(a).passages[0].text,'A door. Open it?')
})
test('Reimported HTML IDs align without copying UI state',()=>{
 const s=materialize(seed()),local=structuredClone(s)
 local.startPassage=local.passages[0].id=uid();local.zoom=.25;local.passages[0].selected=true
 assert.ok(sameContent(alignIds(local,s),s))
})
test('A deleted passage stays deleted after simultaneous typing',()=>{
 const a=seed(),b=clone(a)
 change(a,p=>p.text='New words')
 change(b,(p,s)=>s.passages=[])
 apply(a,encode(b));apply(b,encode(a))
 assert.equal(materialize(a).passages.length,0);assert.equal(materialize(b).passages.length,0)
})
test('Workers reject room creation without a creator secret',async()=>{
 const r=new Room({get:()=>null},()=>[])
 let code
 await r.receive({info:()=>null,close:c=>code=c},{type:'login',create:encode(seed()),token:uid()})
 assert.equal(code,4003)
})
test('WebSocket clients edit one room, enforce roles, comment, revoke and reconnect',{timeout:12000},async t=>{
 const root=mkdtempSync(path.join(os.tmpdir(),'twine-room-')),server=start(0,root)
 await once(server,'listening')
 t.after(async()=>{for(const c of server.clients)c.terminate();await new Promise(ok=>server.close(ok));rmSync(root,{recursive:true,force:true})})
 const url='ws://127.0.0.1:'+server.address().port+'/rooms/'+uid()
 async function client(token,create){
  const ws=new WebSocket(url),q=[],wait=new Map()
  ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(wait.has(m.type)){wait.get(m.type)(m);wait.delete(m.type)}else q.push(m)})
  const take=type=>{const i=q.findIndex(m=>m.type===type);return i<0?new Promise(ok=>wait.set(type,ok)):Promise.resolve(q.splice(i,1)[0])}
  await once(ws,'open')
  const send=(type,extra={})=>ws.send(JSON.stringify({type,...extra}))
  send('login',{token,create,name:'Tester'})
  const ready=await take('ready'),doc=new Y.Doc();apply(doc,ready.data)
  return {send,take,doc,ws,ready}
 }
 const token=uid(),a=await client(token,encode(seed()))
 a.send('invite',{role:'editor',label:'B'})
 const b=await client((await a.take('invited')).token)
 change(a.doc,p=>p.text='A green door.');change(b.doc,p=>p.text+=' 🔑')
 for(const c of [a,b])c.send('update',{data:encode(c.doc),seq:1})
 for(const c of [a,b]){apply(c.doc,(await c.take('update')).data);assert.equal(materialize(c.doc).passages[0].text,'A green door. 🔑')}
 b.send('presence',{value:{x:45}});assert.equal((await a.take('presence')).value.x,45)
 b.send('note',{passage:pid,text:'Review'});assert.equal((await a.take('log')).log[0].text,'Review')
 a.send('save',{title:'Safe copy'});const ver=(await a.take('versions')).versions[0]
 a.send('read',{id:ver.id});assert.ok((await a.take('snapshot')).data)
 a.send('access',{id:b.ready.me.member,role:'viewer'});assert.equal((await b.take('role')).role,'viewer')
 b.send('update',{data:encode(seed())});assert.match((await b.take('error')).message,/denied/)
 b.send('note',{text:'bad'});assert.match((await b.take('error')).message,/denied/)
 a.send('access',{id:b.ready.me.member,role:'revoke'});assert.equal((await once(b.ws,'close'))[0].code,4003)
 a.ws.close();await once(a.ws,'close')
 const c=await client(token)
 assert.equal(materialize(c.doc).passages[0].text,'A green door. 🔑')
 assert.equal(c.ready.log.length,1);assert.equal(c.ready.versions[0].title,'Safe copy')
 c.ws.close()
})

