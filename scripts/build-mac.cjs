// Reproducible overlay against the official Windows 2.12.1 release.
// Never writes to the installation. Stop on unexpected renderer or ambiguous anchors.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
process.chdir(path.resolve(__dirname,'..'))
const src=process.env.TWINE_HOME||'/Applications/Twine.app'
const out=process.env.TWINE_OUTPUT||path.join(require('node:os').homedir(),'Applications/Twine Collaboration.app')
if(process.platform!=='darwin'&&!process.env.TWINE_MAC_BUILD_TEST)throw Error('This builder must be run on macOS.')
if(path.resolve(src).toLowerCase()===out.toLowerCase())throw Error('Choose a separate installation')
if(fs.existsSync(out))throw Error('The destination already exists. Move or rename it before rebuilding: '+out)
const b=fs.readFileSync(path.join(src,'Contents/Resources/app.asar'))
const h=JSON.parse(b.subarray(16,16+b.readUInt32LE(12)))
const content=new Map()
function unpack(dir,p=''){
 for(const [name,entry] of Object.entries(dir.files)){
  if(entry.files)unpack(entry,p+name+'/')
  else{
   if(entry.unpacked||entry.link)throw Error('Unsupported package layout')
   const offset=8+b.readUInt32LE(4)+Number(entry.offset)
   content.set(p+name,b.subarray(offset,offset+entry.size))
  }
 }
}
unpack(h)
const pkg=JSON.parse(content.get('package.json'))
if(pkg.version!=='2.12.1')throw Error('Requires Twine 2.12.1 for macOS. Found '+pkg.version)
pkg.name='TwineCollaboration'
const main='electron-build/main/src/electron/main-process/',render='electron-build/renderer/'
const set=(k,v)=>content.set(k,Buffer.from(v))
const read=k=>content.get(k).toString()
const sub=(k,a,z)=>{
 const str=read(k)
 if(str.split(a).length!==2)throw Error('Unexpected Twine 2.12.1 layout: '+a)
 set(k,str.replace(a,()=>z))
}
set('package.json',JSON.stringify(pkg))
for(const dir of ['client','vendor/yjs']){
 for(const name of fs.readdirSync(dir,{recursive:true})){
  const file=path.join(dir,name)
  if(fs.statSync(file).isFile())set(render+file.replaceAll('\\','/'),fs.readFileSync(file))
 }
}
const local=path.join(out,'Contents/Resources/local')
set(main+'desktop.cjs',fs.readFileSync('desktop.cjs'))
set(main+'index.js',"require('./desktop.cjs');\n"+read(main+'index.js'))
set(main+'preload.js',read(main+'preload.js')+'\n'+fs.readFileSync('bridge.cjs','utf8'))
sub(main+'story-directory.js',"locales_1.i18n.t('common.appName'), locales_1.i18n.t('electron.storiesDirectoryName')","'Twine Collaboration', 'Stories'")
sub(main+'story-directory.js',"locales_1.i18n.t('common.appName'), locales_1.i18n.t('electron.backupsDirectoryName')","'Twine Collaboration', 'Backups'")
// Serialize native full-HTML writes so rapid collaborative edits cannot race for a temp file.
sub(main+'story-file.js','exports.saveStoryHtml = saveStoryHtml;', 'let queue=Promise.resolve(); exports.saveStoryHtml=(...args)=>queue=queue.catch(console.error).then(()=>saveStoryHtml(...args));')
sub(render+'index.html','<script type="module"','<link rel="stylesheet" href="./client/ui.css"><script type="module" src="./client/app.js"></script><script type="module"')
const assets=Array.from(content.keys()).filter(k=>k.startsWith(render+'assets/index-')&&k.endsWith('.js')&&read(k).includes('let a=cu(e,i);try{t.saveMiddleware(a,i,n)}'))
if(assets.length!==1)throw Error('Unexpected Twine renderer. Cannot safely apply collaboration changes.')
const js=assets[0]
sub(js,'let a=cu(e,i);try{t.saveMiddleware(a,i,n)}','let a=cu(e,i);if(window.collab?.prevent(e,a,i))return e;try{t.saveMiddleware(a,i,n)}')
sub(js,'return(0,q.jsx)(Iu.Provider','x.useLayoutEffect(()=>window.collab?.state(a,o,n,{parse:Wu,build:async story=>{let fmt=Eu(n,story.storyFormat,story.storyFormatVersion);return $u(story,fmt.loadState==="loaded"?fmt.properties.source:(await mu(fmt.url)).source,ed(),{startOptional:true})}}),[a,o,n]);return(0,q.jsx)(Iu.Provider')
set(js,"import '../client/app.js';\n"+read(js))
sub(js,'return jC(r),OC(r,s),','const tcDialog=uy();x.useLayoutEffect(()=>window.collab?.map(r,o.current,s,c,ids=>tcDialog.dispatch(Tv(ids))),[r,s,c,tcDialog]);return jC(r),OC(r,s),')
sub(js,'ref:f,style:m,"data-passage-tags"','ref:f,style:m,"data-pid":s.id,"data-passage-tags"')
sub(js,'className:'+'§passage-edit-contents§'.replaceAll('§',String.fromCharCode(96)), '"data-editing":n,className:"passage-edit-contents"')
// In shared stories feed edits into Twine's existing link parser immediately.
sub(js,'l(e),g.current&&window.clearTimeout(g.current),h.current=e,v()','l(e),g.current&&window.clearTimeout(g.current),h.current=e,window.collab?.shared(a.id)?_():v()')
sub(js,'onChange:({target:e})=>s(e.value),placeholder:l.options?.placeholder,style:d,children:l.value','onChange:({target:e})=>s(e.value),placeholder:l.options?.placeholder,style:d,value:l.value')
sub(js,'s=()=>{t(r.changes[r.currentChange+1].redo)','s=()=>{if(window.collab?.undo(true))return;t(r.changes[r.currentChange+1].redo)')
sub(js,'l=()=>{t(r.changes[r.currentChange].undo)','l=()=>{if(window.collab?.undo(false))return;t(r.changes[r.currentChange].undo)')
// Avoid using upstream auto-update downloads as an update channel for this build.
sub(main+'init-app.js','mainWindow.show();',"mainWindow.setTitle('Twine Collaboration'); mainWindow.show();")
const tree={files:{}},chunks=[]
let offset=0
for(const [name,buf] of content){
 const parts=name.split('/'),file=parts.pop()
 let node=tree
 for(const part of parts)node=node.files[part]??={files:{}}
 node.files[file]={offset:String(offset),size:buf.length}
 chunks.push(buf)
 offset+=buf.length
}
const json=Buffer.from(JSON.stringify(tree)),size=(json.length+7)&~3,header=Buffer.alloc(12+size)
;[4,size+4,size,json.length].forEach((n,i)=>header.writeUInt32LE(n,i*4))
json.copy(header,16)
// Validate all integration anchors before creating the new application bundle.
fs.mkdirSync(path.dirname(out),{recursive:true})
fs.cpSync(src,out,{recursive:true,errorOnExist:true,force:false})
fs.mkdirSync(path.join(local,'client'),{recursive:true})
fs.writeFileSync(path.join(local,'package.json'),'{"type":"module"}')
for(const name of ['server','vendor','client/model.js'])fs.cpSync(name,path.join(local,name),{recursive:true,force:true})
fs.writeFileSync(path.join(out,'Contents/Resources/app.asar'),Buffer.concat([header,...chunks]))
console.log('Built '+out+' from '+crypto.createHash('sha256').update(b).digest('hex').slice(0,12))

