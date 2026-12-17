import {Room} from './room.js'
export default {
 async fetch(request,env){
  const path=new URL(request.url).pathname
  if(path==='/')return new Response('Twine Collaboration • sync online')
  if(!/^\/rooms\/[a-f0-9-]{36}$/.test(path)||request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return new Response('Not found',{status:404})
  const id=env.ROOMS.idFromName(path)
  return env.ROOMS.get(id).fetch(request)
 }
}
function channel(ws){
 return {
  info:()=>ws.deserializeAttachment(),attach:v=>ws.serializeAttachment(v),
  send:s=>ws.send(s),close:(code,msg)=>ws.close(code,msg)
 }
}
export class StoryRoom{
 constructor(ctx,env){
  this.ctx=ctx;this.env=env
  const sql=ctx.storage.sql
  sql.exec('CREATE TABLE IF NOT EXISTS records (k TEXT PRIMARY KEY, v TEXT NOT NULL)')
  const store={
   get:k=>{const row=sql.exec('SELECT v FROM records WHERE k=?',k).toArray()[0];return row&&JSON.parse(row.v)},
   put:(k,v)=>sql.exec('INSERT OR REPLACE INTO records(k,v) VALUES (?,?)',k,JSON.stringify(v)),
   remove:k=>sql.exec('DELETE FROM records WHERE k=?',k)
  }
  this.cache=new WeakMap()
  this.room=new Room(store,()=>ctx.getWebSockets().filter(s=>s.readyState===1).map(s=>this.wrap(s)))
 }
 wrap(ws){if(!this.cache.has(ws))this.cache.set(ws,channel(ws));return this.cache.get(ws)}
 fetch(){
  const [client,server]=Object.values(new WebSocketPair())
  this.ctx.acceptWebSocket(server)
  return new Response(null,{status:101,webSocket:client})
 }
 async webSocketMessage(ws,data){
  try{
   if(typeof data!=='string'||data.length>6200000)throw Error('Message too large')
   const m=JSON.parse(data)
   await this.room.receive(this.wrap(ws),m,!!this.env.CREATE_KEY&&this.env.CREATE_KEY===m.key)
  }catch(e){ws.send(JSON.stringify({type:'error',message:e.message}))}
 }
 webSocketClose(ws,code,reason){try{ws.close(code,reason)}catch{}this.room.roster()}
 webSocketError(ws){try{ws.close(1011,'Disconnected')}catch{}this.room.roster()}
}
