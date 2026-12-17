import {Y,pack,unpack,encode,apply,materialize,roleCanEdit} from '../client/model.js'
const uid=()=>crypto.randomUUID()
const clean=(s,n=60)=>typeof s==='string'?s.trim().slice(0,n):''
const roles=['viewer','commenter','editor','manager']
const send=(ws,obj)=>{try{ws.send(JSON.stringify(obj))}catch{}}
const digest=async token=>pack(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))))
// One room per story. Store is synchronous (SQLite on Workers, disk in local tests).
export class Room {
 constructor(store,sockets){
  this.store=store;this.sockets=sockets;this.doc=new Y.Doc()
  this.meta=store.get('meta')||{members:[],log:[],versions:[],rev:0}
  const snapshot=store.get('doc')
  if(snapshot)apply(this.doc,snapshot)
 }
 persist(){this.store.put('meta',this.meta)}
 role(ws){return this.meta.members.find(u=>u.id===ws.info()?.member)?.role}
 peers(){return this.sockets().filter(s=>this.role(s))}
 broadcast(msg,skip){for(const s of this.peers())if(s!==skip)send(s,msg)}
 roster(){
  const members=this.meta.members.map(({hash,...u})=>u)
  this.broadcast({type:'people',members,online:this.peers().map(s=>s.info())})
 }
 async login(ws,m,allowCreate){
  if(!/^[a-f0-9-]{36,80}$/.test(m.token))throw Error('Invalid invitation')
  const hash=await digest(m.token)
  const {members}=this.meta
  if(!members.length&&allowCreate&&m.create){
   const seed=new Y.Doc()
   apply(seed,m.create);materialize(seed)
   this.doc=seed
   members.push({id:uid(),hash,role:'owner',label:clean(m.name)||'Owner'})
   this.saveDoc()
   this.version('Initial story',members[0].label)
  }
  const user=members.find(u=>u.hash===hash)
  if(!user){ws.close(4003,'Invitation unavailable or invalid creation key');return}
  ws.attach({member:user.id,id:uid(),name:clean(m.name,32)||user.label})
  send(ws,{type:'ready',me:ws.info(),role:user.role,data:encode(this.doc),log:this.meta.log,versions:this.meta.versions})
  this.roster()
 }
 saveDoc(){
  const bytes=encode(this.doc)
  if(bytes.length>6000000)throw Error('Story exceeds the sync limit. Your local copy is retained.')
  this.store.put('doc',bytes)
 }
 version(title,by){
  const v={id:uid(),title,time:Date.now(),by}
  this.store.put(v.id,encode(this.doc))
  this.meta.versions.unshift(v)
  if(this.meta.versions.length>30)this.store.remove(this.meta.versions.pop().id)
  this.persist()
  this.broadcast({type:'versions',versions:this.meta.versions})
 }
 async receive(ws,m,allowCreate=false){
  if(!ws.info()){
   if(m.type!=='login')return ws.close(4003,'Sign in first')
   return this.login(ws,m,allowCreate)
  }
  const who=ws.info(),r=this.role(ws)
  if(!r)return ws.close(4003,'Revoked')
  const owner=r==='owner',edit=roleCanEdit(r),manager=owner||r==='manager'
  const meta=this.meta
  if(m.type==='presence'){
   if(JSON.stringify(m.value).length<2600)this.broadcast({type:'presence',who,value:m.value},ws)
   return
  }
  if(m.type==='update'&&edit){
   // Reject malformed edits without poisoning the stored document.
   const before=Y.encodeStateAsUpdate(this.doc)
   try{
    apply(this.doc,m.data)
    materialize(this.doc)
    this.saveDoc()
   }catch(e){this.doc=new Y.Doc();Y.applyUpdate(this.doc,before);throw e}
   this.broadcast({type:'update',data:m.data,by:who.name},ws)
   send(ws,{type:'ack',seq:m.seq})
   if(Date.now()-(meta.versions[0]?.time||0)>300000)this.version('Autosave',who.name)
   return
  }
  if(m.type==='note'&&r!=='viewer'){
   const text=clean(m.text,3000)
   if(!text)return
   const entry={id:uid(),author:who.name,member:who.member,at:Date.now(),text,chat:!!m.chat,
    passage:clean(m.passage),quote:clean(m.quote,300),parent:clean(m.parent),task:clean(m.task)}
   meta.log.push(entry)
   meta.log=meta.log.slice(-400)
   this.persist();this.broadcast({type:'log',log:meta.log});return
  }
  if(m.type==='resolve'&&r!=='viewer'){
   const entry=meta.log.find(e=>e.id===m.id)
   if(entry){entry.done=!entry.done;this.persist();this.broadcast({type:'log',log:meta.log})}
   return
  }
  if(m.type==='save'&&edit){this.version(clean(m.title)||'Checkpoint',who.name);return}
  if(m.type==='read'&&meta.versions.some(v=>v.id===m.id)){
   send(ws,{type:'snapshot',data:this.store.get(m.id),id:m.id});return
  }
  if(m.type==='invite'&&manager&&roles.includes(m.role)&&(owner||m.role!=='manager')){
   if(meta.members.length>=100)throw Error('Too many active invitations')
   const token=uid(),hash=await digest(token)
   if(!['manager','owner'].includes(this.role(ws)))throw Error('Sharing disabled')
   meta.members.push({id:uid(),label:clean(m.label)||'Guest',hash,role:m.role})
   this.persist();send(ws,{type:'invited',token});this.roster();return
  }
  if(m.type==='access'&&owner){
   const user=meta.members.find(u=>u.id===m.id&&u.role!=='owner')
   if(!user)throw Error('Unknown invitation')
   if(m.role==='revoke')meta.members=meta.members.filter(u=>u!==user)
   else if(m.role==='owner'){meta.members.find(u=>u.role==='owner').role='manager';user.role='owner'}
   else if(roles.includes(m.role))user.role=m.role
   else throw Error('Unknown role')
   this.persist()
   for(const s of this.sockets()){
    if(s.info()?.member===m.id&&m.role==='revoke')s.close(4003,'Access revoked')
    else if(this.role(s))send(s,{type:'role',role:this.role(s)})
   }
   this.roster();return
  }
  throw Error('Permission denied')
 }
}

