import {Y,edit,encode,apply,pack,roleCanEdit} from './model.js'
export const local='http://127.0.0.1:8797'
export function parseLink(url){
 const link=new URL(url.trim())
 const [room,token]=link.hash.slice(1).split('.')
 if((link.protocol!=='https:'&&link.origin!==local)||![room,token].every(v=>/^[a-f0-9-]{36}$/.test(v)))throw Error('Paste a complete invitation from Share.')
 return {base:link.origin,room,token}
}
const db=new Promise((resolve,reject)=>{
 const open=indexedDB.open('TwineCollab',1)
 open.onupgradeneeded=()=>open.result.createObjectStore('stories')
 open.onsuccess=()=>resolve(open.result)
 open.onerror=()=>reject(open.error)
})
export async function cache(key,value){
 const store=(await db).transaction('stories',value===undefined?'readonly':'readwrite').objectStore('stories')
 const r=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key)
 return new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})
}
export class Session {
 constructor(config,events){
  this.config=config;this.events=events;this.doc=new Y.Doc()
  this.role=config.role||'viewer';this.status='Connecting'
  this.online=[];this.members=[];this.log=[];this.versions=[];this.presence=new Map()
  this.seq=0;this.queued=[];this.dirty=config.dirty||false
  if(config.data)apply(this.doc,config.data)
  this.undo=new Y.UndoManager(this.doc.getMap('story'),{trackedOrigins:new Set(['local'])})
  this.doc.on('update',(data,origin)=>{
   if(origin!=='remote'){
    this.dirty=true;this.queued.push(data)
    this.scheduleSave()
    this.sendTimer??=setTimeout(()=>this.flush(),200)
   }
  })
 }
 get writable(){return roleCanEdit(this.role)}
 get connected(){return this.status==='Live'&&this.socket?.readyState===1}
 save(){
  if(!this.config.ifid||this.stopped)return
  const {base,room,token,ifid,create,key}=this.config
  cache(ifid,{base,room,token,ifid,create,key,role:this.role,dirty:this.dirty,data:encode(this.doc)}).catch(e=>this.events.error('Local cache failed: '+e.message))
 }
 scheduleSave(){this.saveTimer??=setTimeout(()=>{this.saveTimer=null;this.save()},170)}
 flush(){
  clearTimeout(this.sendTimer);this.sendTimer=null
  if(!this.connected||!this.writable||!this.queued.length)return
  this.send({type:'update',data:pack(Y.mergeUpdates(this.queued)),seq:++this.seq})
  this.queued=[]
 }
 send(m){
  if(!this.connected)return this.events.error('Reconnect to use this feature.')
  this.socket.send(JSON.stringify(m))
 }
 connect(){
  if(this.stopped)return
  const {base,room,token,create,key}=this.config
  const socket=this.socket=new WebSocket(base.replace(/^http/,'ws')+'/rooms/'+room)
  const timeout=setTimeout(()=>{if(socket.readyState===0)socket.close()},8000)
  socket.onopen=()=>{clearTimeout(timeout);socket.send(JSON.stringify({type:'login',name:this.events.name(),token,create,key}))}
  socket.onmessage=e=>{if(!this.stopped)try{this.receive(JSON.parse(e.data))}catch(error){this.events.error(error.message)}}
  socket.onclose=e=>{
   if(this.stopped)return
   clearTimeout(timeout);this.online=[];this.presence.clear()
   this.status=e.code===4003?'Access denied':'Offline'
   if(e.code===4003){this.role='viewer';this.events.error(e.reason||'Access denied')}
   else this.retry=setTimeout(()=>this.connect(),4000)
   this.events.refresh('connection')
  }
 }
 receive(m){
  switch(m.type){
   case 'ready':{
    this.me=m.me;this.role=m.role;this.status='Live';this.log=m.log;this.versions=m.versions
    this.config.create=undefined;this.config.key=undefined
    const remote=new Y.Doc()
    apply(remote,m.data)
    if(!this.writable&&this.dirty){
     this.events.error('Permissions changed. Keep your local copy and rejoin in another profile.')
     this.stop();return
    }
    apply(this.doc,m.data)
    this.queued=[]
    if(this.dirty&&this.writable){
     this.queued.push(Y.encodeStateAsUpdate(this.doc,Y.encodeStateVector(remote)))
     this.flush()
    }
    this.events.project();this.save();break
   }
   case 'ack':if(m.seq===this.seq&&!this.queued.length){this.dirty=false;this.scheduleSave()}break
   case 'people':
    this.online=m.online;this.members=m.members
    for(const k of this.presence.keys())if(!m.online.some(p=>p.id===k))this.presence.delete(k)
    break
   case 'presence':this.presence.set(m.who.id,{...m.value,...m.who,received:Date.now()});this.events.draw(m.who.id);return
   case 'role':this.role=m.role;this.save();break
   case 'update':apply(this.doc,m.data);this.scheduleSave();this.events.project();return
   case 'versions':this.versions=m.versions;break
   case 'log':this.log=m.log;break
   case 'snapshot':this.events.snapshot(m);return
   case 'invited':this.events.link(this.config.base+'/#'+this.config.room+'.'+m.token);return
   case 'error':this.events.error(m.message);return
  }
  this.events.refresh(m.type)
 }
 stop(){
  this.flush();this.save();this.stopped=true;this.status='Disconnected'
  clearTimeout(this.retry);clearTimeout(this.saveTimer);clearTimeout(this.sendTimer)
  this.socket?.close()
 }
}

