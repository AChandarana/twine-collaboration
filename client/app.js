import {Session,cache,local,parseLink} from './session.js'
import {Y,edit,encode,apply,materialize,alignIds,sameContent,splice} from './model.js'
const $=s=>document.querySelector(s)
const all=s=>Array.from(document.querySelectorAll(s))
const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const uid=()=>crypto.randomUUID()
const fileName=n=>n.replace(/[^\w. -]/g,'_').toLowerCase()
const displayName=()=>localStorage.tcName||'Writer'
let config=await window.twineCollab.config()
let stories=[],dispatch,api,active,session,viewport,applying=false,following='',shown='',reply='',quote='',unread=0
let noticeTimer,followPause=0,pointer,bubble,loadingId,lastShared
const bar=document.createElement('div'),pane=document.createElement('aside'),toast=document.createElement('div'),overlay=document.createElement('div')
bar.id='tcbar';pane.id='tcpanel';toast.id='tctoast';overlay.id='tcoverlay'
pane.hidden=true;toast.hidden=true
document.body.append(pane,toast,overlay)
const color=id=>['#007868','#7356c9','#b34154','#106bba','#aa5a11','#9b3b91'][parseInt(id.slice(0,4),16)%6]
function notice(msg,action,label){
 toast.textContent=msg;toast.hidden=false
 if(action){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{toast.hidden=true;action()};toast.append(b)}
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>toast.hidden=true,action?12000:4500)
}
function send(type,params={}){session?.send({type,...params})}
function stop(){
 session?.stop();session=null;following='';lastShared=null;reply='';unread=0
 viewport=null;loadingId=null;clearMarkers();overlay.replaceChildren();close()
}
function remote(action){applying=true;try{dispatch(action)}finally{applying=false}}
function replace(next){
 const old=stories.find(s=>s.id===next.id)
 if(!old)return
 const props={...next};delete props.id
 if(props.name===old.name)delete props.name
 else if(stories.some(s=>s.id!==next.id&&fileName(s.name)===fileName(next.name))){
  notice('The shared name conflicts with another local file. Local name retained.');delete props.name
 }
 const removed=old.passages.filter(p=>!next.passages.some(n=>p.id===n.id)).map(p=>p.id)
 const cursors=[]
 for(const el of all('[data-editing] .CodeMirror')){
  const cm=el.CodeMirror,pid=el.closest('[data-editing]').dataset.editing
  const latest=next.passages.find(p=>p.id===pid)
  if(!latest||!cm||cm.getValue()===latest.text)continue
  const [at,count,str]=splice(cm.getValue(),latest.text)
  const adjust=pos=>{const i=cm.indexFromPos(pos);return i<=at?i:i>=at+count?i+str.length-count:at+str.length}
  cursors.push([cm,cm.listSelections().map(p=>[adjust(p.anchor),adjust(p.head)])])
 }
 if(removed.length&&all('[data-editing]').some(el=>removed.includes(el.dataset.editing)))viewport?.dismiss(removed)
 lastShared=next
 remote({type:'updateStory',storyId:next.id,props})
 requestAnimationFrame(()=>{
  for(const [cm,ranges] of cursors)if(cm.getWrapperElement().isConnected)cm.setSelections(ranges.map(([a,b])=>({anchor:cm.posFromIndex(a),head:cm.posFromIndex(b)})))
  draw()
 })
}
function project(){
 const mine=session
 if(!mine)return
 const old=stories.find(s=>s.id===mine.id)
 const next=materialize(mine.doc,old)
 if(!old){
  if(stories.some(s=>s.ifid===next.ifid||fileName(s.name)===fileName(next.name))){
   stop();notice('This story is already in the library. Open it and join there, or use a separate profile.');refresh();return
  }
  mine.id=next.id;mine.config.ifid=next.ifid;lastShared=next
  remote({type:'createStory',props:next})
  location.hash='/stories/'+next.id
 }else if(!sameContent(next,old)||old.snapToGrid!==next.snapToGrid)replace(next)
 else lastShared=old
}
const events={refresh,project,draw,error:notice,name:displayName,link:showLink,snapshot:showSnapshot}
function connect(options,story){
 session?.stop()
 session=new Session(options,events)
 session.id=story?.id
 if(story){session.config.ifid=story.ifid;lastShared=story}
 const currentSession=session
 const start=()=>{if(currentSession===session){session.connect();refresh()}}
 if(options.base===local)window.twineCollab.local().then(start).catch(e=>{
  if(currentSession!==session)return
  session.status='Local server failed';session.problem=e.message;refresh();notice(e.message)
 })
 else start()
}
async function resume(story){
 const id=loadingId=story.id
 const saved=await cache(story.ifid)
 if(!saved||active?.id!==id||session||loadingId!==id)return
 const doc=new Y.Doc();apply(doc,saved.data)
 const cached=materialize(doc,story),aligned=alignIds(active,cached)
 if(!sameContent(aligned,cached)){
  if(!confirm('The local HTML differs from the last synchronized copy. Merge these local changes into the room? Cancel keeps this file offline.'))return
  edit(doc,aligned,cached);saved.data=encode(doc);saved.dirty=true
 }
 const next=materialize(doc,story)
 replace(next);connect(saved,next)
}
function current(){return stories.find(s=>location.hash==='#/stories/'+s.id)}
function state(a,o,n,bridge){
 stories=a;dispatch=o;api=bridge
 const story=current()
 if(session?.id&&story?.id===session.id&&!applying&&lastShared&&session.writable){
  if(lastShared!==story){
   edit(session.doc,story,lastShared)
   lastShared=story
  }
 }
 active=story
 queueMicrotask(navigate)
}
function navigate(){
 active=current()
 if(session?.id&&active?.id!==session.id)stop()
 if(active&&!session&&loadingId!==active.id)resume(active).catch(e=>notice(e.message))
 renderBar()
}
function prevent(before,after,action){
 if(!session||applying||session.writable||!session.id)return false
 const a=before.find(s=>s.id===session.id),b=after.find(s=>s.id===session.id)
 if(a&&(!b||a!==b&&(!sameContent(a,b)||a.snapToGrid!==b.snapToGrid))){queueMicrotask(()=>notice('You have '+session.role+' access.'));return true}
 return false
}
function undo(redo){
 if(!session?.writable)return false
 const change=redo?session.undo.redo():session.undo.undo()
 if(change)project()
 return true
}
window.collab={state,prevent,undo,shared:id=>session?.id===id,map:(r,el,get,set,dismiss)=>{
 viewport={el,get,set,dismiss};queueMicrotask(navigate)
}}
window.addEventListener('hashchange',()=>{close();navigate()})
window.addEventListener('beforeunload',()=>session?.stop())
function close(){pane.hidden=true;shown='';pane.replaceChildren();reply='';quote=''}
function renderBar(){
 const host=$('.route-toolbar-pinned-controls')
 if(!host||!dispatch)return
 if(bar.parentNode!==host)host.prepend(bar)
 const s=session
 const faces=s?.online.slice(0,5).map(p=>'<button class="face" data-person="'+p.id+'" title="'+escape(p.name)+'" style="background:'+color(p.id)+'">'+escape(p.name[0].toUpperCase())+'</button>').join('')||''
 const html=(s?'<button data-tab="People" class="status" title="Collaborators"><i class="'+(s.connected?'live':'')+'"></i>'+escape(s.dirty&&s.connected?'Saving':s.status)+'</button>'+faces+
 '<button data-tab="Comments">Comments'+(unread?' ('+unread+')':'')+'</button>':'')+
 '<button data-tab="Server">Server</button><button data-tab="HTML" title="View the original file or published source">HTML</button>'+
 '<button class="primary" data-tab="Share">'+(active?'Share':'Join story')+'</button>'
 if(bar.innerHTML!==html&&bar.dataset.last!==html){bar.innerHTML=html;bar.dataset.last=html}
}
function refresh(type){
 renderBar()
 if(type==='log'&&!['Comments','Chat'].includes(shown)){unread++;renderBar();const entry=session?.log.at(-1);if(entry?.text.includes('@'+displayName())||entry?.task===session?.me?.member)notice(entry.author+' mentioned you',()=>panel('Comments'),'Open')}
 if(shown&&['People','Share','Comments','Chat','History'].includes(shown)&&(!pane.contains(document.activeElement)||!document.activeElement.matches('input,textarea,select')||type==='ready')&&type!=='ack'&&!(shown==='Share'&&$('#created')&&type==='people'))panel(shown)
 draw()
}
function panel(tab){
 const s=session
 shown=tab;pane.hidden=false;pane.classList.toggle('wide',['Source','Compare'].includes(tab))
 const tabs=s?['Share','People','Comments','Chat','History','HTML','Server']:['Share','HTML','Server']
 pane.innerHTML='<header><strong>'+escape(tab==='Share'&&!active?'Join story':tab)+'</strong><button id="tcclose" aria-label="Close">×</button></header><nav>'+tabs.map(t=>'<button class="'+(tab===t?'chosen':'')+'" data-tab="'+t+'">'+t+'</button>').join('')+'</nav><section></section>'
 $('#tcclose').onclick=close
 const body=$('#tcpanel section')
 if(tab==='Share')share(body)
 if(tab==='Server')serverSettings(body)
 if(tab==='HTML')htmlTools(body)
 if(tab==='People'&&s)people(body)
 if(['Comments','Chat'].includes(tab)&&s)discussion(body,tab==='Chat')
 if(tab==='History'&&s)historyPanel(body)
 return body
}
function handleTab(e){
 const b=e.target.closest('[data-tab],[data-person]')
 if(!b)return
 if(b.dataset.person){goTo(b.dataset.person);return}
 if(shown===b.dataset.tab&&bar.contains(b))close()
 else panel(b.dataset.tab)
}
bar.onclick=handleTab;pane.onclick=handleTab
pane.onkeydown=e=>e.stopPropagation()
const roles=(value,manager=true)=>['viewer','commenter','editor',...(manager?['manager']:[])].map(r=>'<option value="'+r+'" '+(value===r?'selected':'')+'>'+({viewer:'Can view',commenter:'Can comment',editor:'Can edit',manager:'Can edit and share'}[r])+'</option>').join('')
function serverSettings(body){
 body.innerHTML='<h3>Sync server</h3><p>Joining an invitation needs no server configuration. To create shared stories, save your deployment address and its room creation key.</p><label>Server address<input id="settingsBase" type="url" placeholder="https://your-worker.your-subdomain.workers.dev"></label><label>Room creation key<input id="settingsKey" type="password" autocomplete="off" placeholder="Leave blank to keep the current key"></label><button id="saveServer" class="primary">Save server</button><hr><button id="localServer">Use local testing</button><p>Local testing works on this computer only. Existing shares keep their current server until disconnected.</p>'
 $('#settingsBase').value=config.base||''
 $('#saveServer').onclick=async()=>{
  try{
   const base=new URL($('#settingsBase').value).origin
   const key=$('#settingsKey').value||(base===config.base?config.key:'')||''
   config=await window.twineCollab.configure({base,key})
   notice('Server saved. Open a local story and choose Share to start sharing.');close()
  }catch(e){notice(e.message)}
 }
 $('#localServer').onclick=async()=>{
  try{config=await window.twineCollab.configure({base:local,key:''});notice('Local testing selected. Links will work only on this computer.');close()}catch(e){notice(e.message)}
 }
}

function share(body){
 const s=session
 if(s){
  body.innerHTML='<h3>'+escape(active?.name||'Joining…')+'</h3><p>'+escape(s.status)+' · '+escape(s.role)+' · '+escape(new URL(s.config.base).host)+'</p>'
  if(s.problem){const p=document.createElement('p');p.textContent=s.problem;body.append(p)}
  if(s.connected&&['owner','manager'].includes(s.role)){
   body.insertAdjacentHTML('beforeend','<label>Invitation name<input id="label" placeholder="Writer or group" maxlength="60"></label><label>Permission<select id="role">'+roles('editor',s.role==='owner')+'</select></label><button class="primary" id="invite">Create invite link</button><p>Anyone with the link has the selected access. Use a separate link per person to revoke access individually.</p><div id="linkbox"></div>')
   $('#invite').onclick=()=>send('invite',{role:$('#role').value,label:$('#label').value})
  }
  body.insertAdjacentHTML('beforeend','<button data-tab="People">Manage people</button> <button id="leave">Disconnect</button>')
  $('#leave').onclick=async()=>{
   if(!confirm('Keep a local copy and forget this connection? Save an owner link first. Unsynced changes will remain local.'))return
   const key=s.config.ifid;stop();if(key)await cache(key,null);renderBar()
  }
  if(s.config.base===local&&s.role==='owner'){
   body.insertAdjacentHTML('beforeend','<p><button id="guest">Open local guest window</button></p>')
   $('#guest').onclick=()=>window.twineCollab.guest()
  }
  if(s.role==='owner'){
   body.insertAdjacentHTML('beforeend','<p><button id="recover">Copy private owner link</button></p>')
   $('#recover').onclick=()=>showLink(s.config.base+'/#'+s.config.room+'.'+s.config.token)
  }
  return
 }
 body.innerHTML='<label>Your display name<input id="nickname" maxlength="32" value="'+escape(displayName())+'"></label>'+
 (active?'<h3>Share '+escape(active.name)+'</h3><label>Sync server<input id="server" value="'+escape(config.base||'')+'"></label><p>'+(config.base?'Your shared story will be stored on Cloudflare.':'Configure a sync server under Server before creating a share.')+'</p><button id="host" class="primary">Start sharing</button><hr>':'')+
 '<label>Invitation link<input id="invitation" placeholder="Paste the full link here" autocomplete="off"></label><button id="join" class="primary">Join shared story</button><p>Join only stories you trust. Playing a story runs the authors’ JavaScript in your browser.</p>'
 const name=()=>localStorage.tcName=$('#nickname').value.trim()||'Writer'
 if(active)$('#host').onclick=()=>{
  try{
   name()
   if(!$('#server').value.trim())throw Error('Choose Server to configure a sync service first.');const base=new URL($('#server').value).origin
   if(base!==local&&base!==config.base)throw Error('Save this server under Server before creating a share.')
   const doc=new Y.Doc();edit(doc,active,null,'seed')
   const data=encode(doc)
   connect({base,room:uid(),token:uid(),key:base===local?undefined:config.key,create:data,data,role:'owner'},active)
  }catch(e){notice(e.message)}
 }
 $('#join').onclick=()=>{
  try{
   name();const opts=parseLink($('#invitation').value)
   if(active){notice('Join from the story library to avoid overwriting an open story.');return}
   connect(opts)
  }catch(e){notice(e.message)}
 }
}
async function showLink(link){
 if(shown!=='Share')panel('Share')
 const box=$('#linkbox')||$('#tcpanel section')
 box.innerHTML='<label>Private link<input id="created" readonly></label><button id="copy">Copy link</button><p>Paste this link into Join story in Twine Collaboration.</p>'
 $('#created').value=link
 $('#copy').onclick=async()=>{try{await navigator.clipboard.writeText(link);notice('Link copied')}catch{$('#created').select()}}
 $('#created').select();await $('#copy').onclick()
}
function people(body){
 const s=session,owner=s.role==='owner'
 body.innerHTML='<h3>In this story</h3>'+s.online.map(p=>'<div class="line"><b style="color:'+color(p.id)+'">'+escape(p.name)+'</b>'+(p.id===s.me?.id?'You':'<button data-person="'+p.id+'">Locate</button><button data-follow="'+p.id+'">'+(following===p.id?'Stop':'Follow')+'</button>')+'</div>').join('')+
 '<button id="present">Invite everyone to follow</button><label class="check"><input type="checkbox" id="hide" '+(localStorage.tcHide==='yes'?'checked':'')+'> Hide cursors</label><h3>Access links</h3>'+
 s.members.map(m=>'<div class="line"><span>'+escape(m.label)+'</span>'+(owner&&m.role!=='owner'?'<select data-access="'+m.id+'">'+roles(m.role)+'<option value="owner">Transfer ownership</option><option value="revoke">Revoke</option></select>':escape(m.role))+'</div>').join('')
 for(const el of all('[data-follow]'))el.onclick=()=>{following=following===el.dataset.follow?'':el.dataset.follow;followPause=0;goTo(following);panel('People')}
 for(const el of all('[data-access]'))el.onchange=()=>{
  if(confirm('Apply this permission to everyone using this link?'))send('access',{id:el.dataset.access,role:el.value})
  else panel('People')
 }
 $('#present').onclick=()=>{presence({invite:uid()});notice('Follow invitation sent')}
 $('#hide').onchange=e=>{localStorage.tcHide=e.target.checked?'yes':'no';draw()}
}
function discussion(body,chat){
 const s=session
 unread=0;renderBar()
 const entries=s.log.filter(n=>n.chat===chat)
 const selected=active?.passages.find(p=>p.selected||p.id===$('[data-editing]')?.dataset.editing)
 const cm=$('[data-editing] .CodeMirror')?.CodeMirror
 quote=cm?.getSelection().slice(0,300)||''
 function render(n){
  const passage=active?.passages.find(p=>p.id===n.passage)
  const task=s.members.find(m=>m.id===n.task)
  return '<article class="'+(n.done?'done ':'')+(n.parent?'reply':'')+'"><div class="line"><b>'+escape(n.author)+'</b><small>'+new Date(n.at).toLocaleString()+'</small></div>'+
   (passage?'<button data-jump="'+passage.id+'">'+escape(passage.name)+'</button>':'')+(n.quote?'<blockquote>'+escape(n.quote)+'</blockquote>':'')+
   '<div class="message">'+escape(n.text)+'</div>'+(task?'<p>Assigned to '+escape(task.label)+'</p>':'')+
   (!chat&&!n.parent&&s.role!=='viewer'?'<button data-reply="'+n.id+'">Reply</button> <button data-done="'+n.id+'">'+(n.done?'Reopen':'Resolve')+'</button>':'')+
   (!n.parent?entries.filter(e=>e.parent===n.id).map(render).join(''):'')+'</article>'
 }
 body.innerHTML='<div class="thread">'+(entries.length?entries.filter(n=>!n.parent||!entries.some(p=>p.id===n.parent)).map(render).join(''):'<p>'+(chat?'No messages yet.':'Select a passage or highlight text to attach a comment.')+'</p>')+'</div>'+
 (s.role==='viewer'?'<p>You have view-only access.</p>':
  (chat?'':reply?'<button id="cancelReply">Replying · Cancel</button>':'<select id="target"><option value="">Entire story</option>'+ (selected?'<option selected value="'+selected.id+'">'+escape(selected.name)+'</option>':'')+'</select><select id="task"><option value="">No assignment</option>'+s.members.map(m=>'<option value="'+m.id+'">'+escape(m.label)+'</option>').join('')+'</select>')+
  '<textarea id="note" rows="3" maxlength="3000" placeholder="Write a message or @mention"></textarea><button class="primary" id="post">'+(chat?'Send':'Post comment')+'</button>')
 const list=$('#tcpanel .thread');list.scrollTop=list.scrollHeight
 for(const el of all('[data-jump]'))el.onclick=()=>viewport?.set(active.passages.find(p=>p.id===el.dataset.jump))
 for(const el of all('[data-reply]'))el.onclick=()=>{reply=el.dataset.reply;panel('Comments');$('#note').focus()}
 for(const el of all('[data-done]'))el.onclick=()=>{el.blur();send('resolve',{id:el.dataset.done})}
 if($('#cancelReply'))$('#cancelReply').onclick=()=>{reply='';panel('Comments')}
 if($('#post')){
  $('#post').onclick=()=>{
   if(!s.connected)return notice('Reconnect before posting.')
   send('note',{chat,text:$('#note').value,passage:$('#target')?.value,task:$('#task')?.value,quote:chat||reply?'':quote,parent:chat?'':reply})
   reply='';$('#note').value='';document.activeElement.blur()
  }
  $('#note').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();$('#post').click()}}
 }
}
function historyPanel(body){
 body.innerHTML=(session.writable?'<input id="version" placeholder="Version name" maxlength="60"><button class="primary" id="checkpoint">Save version</button>':'')+
 '<p>Last 30 snapshots. Includes a checkpoint on the first change after five minutes.</p>'+session.versions.map(v=>'<article><b>'+escape(v.title)+'</b><p>'+escape(v.by)+' · '+new Date(v.time).toLocaleString()+'</p><button data-version="'+v.id+'">Compare and restore</button></article>').join('')
 if($('#checkpoint'))$('#checkpoint').onclick=()=>{session.flush();send('save',{title:$('#version').value});document.activeElement.blur()}
 for(const el of all('[data-version]'))el.onclick=()=>send('read',{id:el.dataset.version})
}
function showSnapshot(m){
 const d=new Y.Doc();apply(d,m.data)
 const old=materialize(d,active)
 const body=panel('Compare')
 const ids=new Set([...old.passages,...active.passages].map(p=>p.id))
 const rows=[['JavaScript',old.script,active.script],['Stylesheet',old.stylesheet,active.stylesheet]]
 for(const id of ids){
  const a=old.passages.find(p=>p.id===id),b=active.passages.find(p=>p.id===id)
  const desc=p=>p?p.name+' ('+p.left+', '+p.top+') '+p.tags.join(' ')+'\n'+p.text:'[Absent]'
  rows.push([a?.name||b.name,desc(a),desc(b)])
 }
 body.innerHTML='<button id="fork">Make a copy</button> '+(session.writable?'<button id="restore" class="primary">Restore this version</button>':'')+
 '<div class="compare"><h3>Saved version</h3><h3>Current</h3></div>'+rows.filter(([,a,b])=>a!==b).map(([,a,b])=>'<div class="compare"><pre>'+escape(a)+'</pre><pre>'+escape(b)+'</pre></div>').join('')+
 '<details><summary>All saved passages</summary><pre>'+escape(old.passages.map(p=>p.name+'\n'+p.text).join('\n\n'))+'</pre></details>'
 $('#fork').onclick=()=>{
  let name=old.name+' (restored)',i=1
  while(stories.some(s=>fileName(s.name)===fileName(name)))name=old.name+' (restored '+(++i)+')'
  const id=uid(),pids=new Map(old.passages.map(p=>[p.id,uid()]))
  remote({type:'createStory',props:{...old,name,id,ifid:uid().toUpperCase(),startPassage:pids.get(old.startPassage),passages:old.passages.map(p=>({...p,story:id,id:pids.get(p.id)}))}})
  notice('Saved '+name+' in the library.')
 }
 if($('#restore'))$('#restore').onclick=()=>{
  if(!confirm('Replace the shared story for all editors? A checkpoint will be saved first.'))return
  session.flush();send('save',{title:'Before restore'});edit(session.doc,old,active);project();session.flush();panel('History')
 }
}
function htmlTools(body){
 body.innerHTML=(active?'<h3>'+escape(active.name)+'</h3><button id="saved">View saved HTML</button> <button id="playSaved">Open saved file in browser</button><p>Reads the actual library file, including the story format.</p><button id="built">View current build</button><hr>':'')+
 '<h3>Original file</h3><button id="original">View HTML file…</button> <button id="openFile">Open in browser…</button><p>Choose any local HTML file. Its contents and relative asset paths are left unchanged.</p>'
 for(const [id,name,open] of [['saved',active?.name,false],['playSaved',active?.name,true],['original',null,false],['openFile',null,true]]){
  const el=$('#'+id);if(el)el.onclick=async()=>{try{const file=await window.twineCollab.html(name,open);if(file)source(file.path,file.html)}catch(e){notice(e.message)}}
 }
 if($('#built'))$('#built').onclick=async()=>{try{source('Current build · '+active.name,await api.build(active))}catch(e){notice(e.message)}}
}
function source(path,html){
 const body=panel('Source')
 body.innerHTML='<p>'+escape(path)+'</p><div class="line"><input id="find" placeholder="Find in source"><button id="search">Find next</button><button id="copySource">Copy</button></div><textarea readonly spellcheck="false" id="source"></textarea>'
 const el=$('#source');el.value=html
 $('#copySource').onclick=async()=>{await navigator.clipboard.writeText(html);notice('Copied')}
 $('#search').onclick=()=>{
  const q=$('#find').value.toLowerCase(),v=el.value.toLowerCase()
  let at=v.indexOf(q,el.selectionEnd)
  if(at<0)at=v.indexOf(q)
  if(at<0)return notice('No matches')
  el.focus();el.setSelectionRange(at,at+q.length);el.scrollTop=(el.value.slice(0,at).split('\n').length-2)*19
 }
}
const markers=[]
function clearMarkers(){for(const mark of markers)mark.clear();markers.length=0}
function goTo(id){
 const p=session?.presence.get(id)
 if(!p||!viewport||!active)return
 if(p.zoom!==active.zoom&&Number.isFinite(p.zoom)&&p.zoom>=0.1&&p.zoom<=3)
  remote({type:'updateStory',storyId:active.id,props:{zoom:p.zoom}})
 if(Number.isFinite(p.center?.left)&&Number.isFinite(p.center.top))viewport?.set(p.center)
}
let drawFrame,inviteSeen='',prevPresence='',lastSent=0
function draw(id){
 if(!session)return
 const person=session.presence.get(id)
 if(person?.invite&&person.invite!==inviteSeen){
  inviteSeen=person.invite;notice(person.name+' invited you to follow',()=>{following=id;followPause=0;goTo(id)},'Join')
 }
 if(id&&id===following&&Date.now()>followPause)goTo(id)
 drawFrame??=requestAnimationFrame(()=>{
  drawFrame=null;overlay.replaceChildren();clearMarkers()
  if(!session||!viewport||!active||localStorage.tcHide==='yes')return
  const rect=viewport.el.getBoundingClientRect(),z=active.zoom
  overlay.style.clipPath='inset('+Math.round(rect.top)+'px 0 0 0)'
  const left=x=>rect.left-viewport.el.scrollLeft+x*z,top=y=>rect.top-viewport.el.scrollTop+y*z
  for(const p of session.presence.values()){
   if(Date.now()-p.received>25000)continue
   const tint=color(p.id)
   const block=(klass,x,y)=>{
    const el=document.createElement('div')
    el.className=klass;el.style.cssText='left:'+left(x)+'px;top:'+top(y)+'px;color:'+tint
    overlay.append(el);return el
   }
   if(Number.isFinite(p.x)&&Number.isFinite(p.y)){
    const el=block('tcPointer',p.x,p.y)
    const tag=document.createElement('span');tag.style.background=tint
    tag.textContent=p.name+(p.bubble?' · '+String(p.bubble).slice(0,120):'');el.append(tag)
   }
   for(const pid of Array.isArray(p.selected)?p.selected.slice(0,32):[]){
    const card=active.passages.find(x=>x.id===pid);if(!card)continue
    const box=block('tcSelect',card.left+(Number(p.dx)||0),card.top+(Number(p.dy)||0))
    box.style.width=card.width*z+'px';box.style.height=card.height*z+'px'
   }
   if(p.caret&&Number.isInteger(p.caret.a)&&Number.isInteger(p.caret.b)){
    const el=all('[data-editing]').find(el=>el.dataset.editing===p.caret.pid)
    const cm=el?.querySelector('.CodeMirror')?.CodeMirror
    if(cm){
     const a=cm.posFromIndex(p.caret.a),b=cm.posFromIndex(p.caret.b)
     const line=document.createElement('span');line.className='tcCaret';line.style.borderColor=tint;line.title=p.name
     markers.push(cm.setBookmark(b,{widget:line}))
     if(p.caret.a!==p.caret.b)markers.push(cm.markText(p.caret.a<p.caret.b?a:b,p.caret.a<p.caret.b?b:a,{css:'background:'+tint+'38'}))
    }
   }
  }
 })
}
function presence(extra={}){
 if(!session?.connected||!viewport?.el?.isConnected||!active)return
 const ed=$('[data-editing]'),cm=ed?.querySelector('.CodeMirror')?.CodeMirror
 const caret=cm?{pid:ed.dataset.editing,a:cm.indexFromPos(cm.getCursor('anchor')),b:cm.indexFromPos(cm.getCursor('head'))}:null
 const selected=active.passages.filter(p=>p.selected||p.id===caret?.pid).slice(0,32).map(p=>p.id)
 const obj={...pointer,selected,caret,zoom:active.zoom,center:viewport.get(),bubble:bubble?.until>Date.now()?bubble.text:'',...extra}
 const value=JSON.stringify(obj)
 if(value===prevPresence&&Date.now()-lastSent<10000)return
 prevPresence=value;lastSent=Date.now();send('presence',{value:obj})
}
let dragging
addEventListener('pointerdown',e=>{if(e.target.closest('.passage-card'))dragging={x:e.clientX,y:e.clientY};followPause=Date.now()+5000},true)
addEventListener('pointerup',()=>{dragging=null;if(pointer)pointer.dx=pointer.dy=0},true)
addEventListener('pointermove',e=>{
 if(!session||!viewport||!active)return
 const rect=viewport.el.getBoundingClientRect(),z=active.zoom
 if(e.clientY<rect.top)return
 pointer={x:Math.round((e.clientX-rect.left+viewport.el.scrollLeft)/z),y:Math.round((e.clientY-rect.top+viewport.el.scrollTop)/z)}
 if(dragging){pointer.dx=(e.clientX-dragging.x)/z;pointer.dy=(e.clientY-dragging.y)/z}
},true)
addEventListener('scroll',()=>{if(session)draw()},true)
addEventListener('keydown',e=>{
 if(e.key==='Escape'&&shown){e.stopPropagation();close();return}
 if(pane.contains(e.target)||bar.contains(e.target))return
 if(!session)return
 if((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase())&&!e.target.closest('input')&&(!e.target.closest('textarea')||e.target.closest('.code-area'))){
  e.preventDefault();e.stopPropagation();undo(e.shiftKey||e.key.toLowerCase()==='y');return
 }
 if(e.key==='.'&&!e.target.closest('input,textarea,[contenteditable=true]')){
  e.preventDefault();e.stopPropagation()
  const body=panel('Cursor chat')
  body.innerHTML='<input id="say" maxlength="120" placeholder="Type a message and press Enter">'
  const input=$('#say');input.focus()
  input.onkeydown=e=>{if(e.key==='Enter'){bubble={text:input.value,until:Date.now()+20000};presence();close()}}
 }
},true)
setInterval(()=>{presence();if(!bar.isConnected&&$('.route-toolbar-pinned-controls'))navigate()},125)


