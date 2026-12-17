electron_1.contextBridge.exposeInMainWorld('twineCollab',{
  config:()=>electron_1.ipcRenderer.invoke('collab-config'),
  configure:value=>electron_1.ipcRenderer.invoke('collab-configure',value),
  local:()=>electron_1.ipcRenderer.invoke('collab-local'),
  guest:()=>electron_1.ipcRenderer.invoke('collab-guest'),
  html:(name,open=false)=>electron_1.ipcRenderer.invoke('collab-html',name,open)
})
