const {app,ipcMain,dialog,shell}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const root=process.platform==='darwin'?path.join(app.getPath('appData'),'Twine Collaboration'):path.dirname(path.dirname(app.getPath('exe')))
const profile=process.argv.includes('--second-profile')?'Guest':'Main'
const data=process.env.TWINE_TEST_DATA||path.join(app.getPath('appData'),'Twine Collaboration',profile)
fs.mkdirSync(data,{recursive:true})
app.setPath('userData',data)
if(process.env.TWINE_TEST_DATA||profile==='Guest'){
 app.setPath('documents',data)
 app.setPath('temp',data)
}
if(!app.requestSingleInstanceLock())app.quit()
let server
ipcMain.handle('collab-local',async()=>{
 if(server)return
 const dir=path.join(app.getPath('appData'),'Twine Collaboration','Local rooms')
 const filename=path.join(process.resourcesPath,'local','server','local.mjs')
 const {start}=await import(require('node:url').pathToFileURL(filename).href)
 const s=start(8797,dir)
 await new Promise((resolve,reject)=>{
  s.once('listening',()=>{server=s;resolve()})
  s.once('error',err=>err.code==='EADDRINUSE'?resolve():reject(err))
 })
})
ipcMain.handle('collab-guest',()=>{
 if(profile==='Main')require('node:child_process').spawn(app.getPath('exe'),['--second-profile'],{detached:true,stdio:'ignore'}).unref()
})
const settingsFile=path.join(app.getPath('appData'),'Twine Collaboration','connection.json')
ipcMain.handle('collab-config',()=>{
 for(const file of [settingsFile,path.join(root,'connection.json')]){
  try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{}
 }
 return {}
})
ipcMain.handle('collab-configure',(event,value)=>{
 const base=new URL(value.base).origin
 if(!((new URL(base).protocol==='https:')||base==='http://127.0.0.1:8797'))throw Error('Use an HTTPS sync server or the local test server.')
 if(typeof value.key!=='string'||value.key.length>512)throw Error('Invalid creation key')
 fs.mkdirSync(path.dirname(settingsFile),{recursive:true})
 fs.writeFileSync(settingsFile,JSON.stringify({base,key:value.key}),{mode:0o600})
 return {base,key:value.key}
})
ipcMain.handle('collab-html',async(e,name,open)=>{
 let file
 if(name===null){
  const result=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Twine HTML',extensions:['htm','html']}]})
  if(result.canceled)return null
  file=result.filePaths[0]
 }else{
  const dir=require('./story-directory').getStoryDirectoryPath()
  file=path.join(dir,require('../shared/story-filename').storyFileName({name}))
 }
 if(!/\.html?$/i.test(file)||!fs.statSync(file).isFile())throw Error('Choose an HTML file')
 if(open){const error=await shell.openPath(file);if(error)throw Error(error);return null}
 return {path:file,html:await fs.promises.readFile(file,'utf8')}
})

