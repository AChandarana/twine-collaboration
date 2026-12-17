import wsLib from '../vendor/ws/index.js'
const {WebSocketServer}=wsLib
import {Room} from './room.js'
import fs from 'node:fs'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
export function start(port=8797,root='data'){
 const server=new WebSocketServer({host:'127.0.0.1',port,maxPayload:6200000})
 const rooms=new Map()
 server.on('connection',(ws,req)=>{
  if((req.headers.origin && !['null','file://'].includes(req.headers.origin))||!/^\/rooms\/[a-f0-9-]{36}$/.test(req.url))return ws.close(4003)
  const id=req.url.slice(7)
  if(!rooms.has(id)){
   const dir=path.join(root,id)
   fs.mkdirSync(dir,{recursive:true})
   const file=k=>path.join(dir,k+'.json')
   const store={
    get:k=>fs.existsSync(file(k))?JSON.parse(fs.readFileSync(file(k))):undefined,
    put:(k,v)=>{fs.writeFileSync(file(k)+'.tmp',JSON.stringify(v));fs.renameSync(file(k)+'.tmp',file(k))},
    remove:k=>fs.rmSync(file(k),{force:true})
   }
   const peers=new Set()
   rooms.set(id,{peers,room:new Room(store,()=>Array.from(peers))})
  }
  const {room,peers}=rooms.get(id)
  peers.add(ws)
  ws.attach=info=>ws.identity=info
  ws.info=()=>ws.identity
  ws.on('message',async raw=>{
   try{await room.receive(ws,JSON.parse(raw.toString()),true)}
   catch(e){ws.send(JSON.stringify({type:'error',message:e.message}))}
  })
  ws.on('error',()=>{})
  ws.on('close',()=>{peers.delete(ws);room.roster();if(!peers.size)rooms.delete(id)})
 })
 return server
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const server=start()
 server.on('listening',()=>console.log('Local test room server listening on 127.0.0.1:8797. Close this window to stop.'))
 server.on('error',e=>console.error(e.message))
}
