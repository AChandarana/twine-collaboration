window.twineCollab={
 config:async()=>JSON.parse(window.tcStorage.getItem('server-settings')||'{}'),
 configure:async value=>{
  const base=new URL(value.base).origin
  if(new URL(base).protocol!=='https:')throw Error('The browser edition requires an HTTPS sync server. Use the desktop edition for local testing.')
  if(typeof value.key!=='string'||value.key.length>512)throw Error('Invalid creation key')
  const config={base,key:value.key}
  window.tcStorage.setItem('server-settings',JSON.stringify(config))
  return config
 },
 local:async()=>{throw Error('Use the desktop edition for local server testing.')},
 guest:()=>{throw Error('Open this file in a different browser profile to test another collaborator.')}
}
