// Embed a locally built, patched Twine 2.12.1 renderer into a standalone file.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm')
const esbuild=require('esbuild')
process.chdir(path.resolve(__dirname,'..'))
const archive=fs.readFileSync(process.env.TWINE_ASAR||'runtime/resources/app.asar')
const header=JSON.parse(archive.subarray(16,16+archive.readUInt32LE(12)))
const root=header.files['electron-build'].files.renderer
function read(name,binary=false){
 const file=name.split('/').reduce((node,k)=>node.files[k],root)
 const from=8+archive.readUInt32LE(4)+Number(file.offset)
 const data=archive.subarray(from,from+file.size)
 return binary?data:data.toString('utf8')
}
function patch(text,start,end,replacement){
 const a=text.indexOf(start),b=text.indexOf(end,a+start.length)
 if(a<0||b<0)throw Error('Unsupported Twine renderer near '+start)
 return text.slice(0,a)+replacement+text.slice(b)
}
const entry=Object.keys(root.files.assets.files).find(name=>name.startsWith('index-')&&name.endsWith('.js'))
let core=read('assets/'+entry).replace("import '../client/app.js';",'')
if(!core.includes('window.collab?.state'))throw Error('Build the desktop collaboration overlay before building the browser edition.')
core=core.replace('welcomeSeen:!1','welcomeSeen:!0')
core=patch(core,'ia.use(ra).use(fn).init({','var aa=()=>','ia.use(fn).init({resources:window.tcLocales,lng:"en-US",fallbackLng:"en-US",interpolation:{escapeValue:false},load:"currentOnly"});')
core=core.replace('function mu(e,t=2e3){','function mu(e,t=2e3){const key=e.replace(/^.*?story-formats\\//,"story-formats/");if(window.tcFormats[key])return Promise.resolve(window.tcFormats[key]);')
core=core.replaceAll('window.localStorage','window.tcStorage')
let css=read('assets/'+Object.keys(root.files.assets.files).find(n=>n.startsWith('index-')&&n.endsWith('.css')))+'\n'+fs.readFileSync('client/ui.css','utf8')
css=css.replace(/url\(\.\/([a-zA-Z0-9_-]+\.woff2?)\)/g,(_,name)=>'url(data:font/'+name.split('.')[1]+';base64,'+read('assets/'+name,true).toString('base64')+')')
css+='\n'+fs.readFileSync('browser/style.css','utf8')
const locales={}
for(const name of Object.keys(root.files.locales.files))if(name.endsWith('.json'))locales[name.slice(0,-5)]={translation:JSON.parse(read('locales/'+name))}
let formats='window.tcFormats=Object.create(null);\n'
for(const name of Object.keys(root.files['story-formats'].files)){
 const file='story-formats/'+name+'/format.js'
 formats+='window.storyFormat=(f)=>{window.tcFormats['+JSON.stringify(file)+']=f};\n'+read(file)+';\n'
}
formats+='delete window.storyFormat;\n'
formats=formats.replaceAll('<!--','\\x3c!--')
let client=fs.readFileSync('client/app.js','utf8')
client=client.replace('let config=await window.twineCollab.config()', "let config=JSON.parse(window.tcStorage.getItem('server-settings')||'{}')")
client=patch(client,'function htmlTools(body){','function source(path,html){',fs.readFileSync('browser/html-tools.js','utf8'))
client=client.replaceAll('localStorage.','window.tcStorage.')
let session=fs.readFileSync('client/session.js','utf8')
session=patch(session,'const db=new Promise','export class Session',fs.readFileSync('browser/cache.js','utf8'))
const staging=path.resolve('.build/browser')
fs.mkdirSync(staging+'/client',{recursive:true})
fs.writeFileSync(staging+'/package.json','{"type":"module"}')
fs.writeFileSync(staging+'/client/app.js',client)
fs.writeFileSync(staging+'/client/session.js',session)
fs.copyFileSync('client/model.js',staging+'/client/model.js')
fs.cpSync('vendor/yjs',staging+'/vendor/yjs',{recursive:true})
const bundle=esbuild.buildSync({entryPoints:[staging+'/client/app.js'],write:false,bundle:true,format:'iife',platform:'browser',target:['safari16','chrome110'],legalComments:'inline'}).outputFiles[0].text
const run=esbuild.transformSync(core,{format:'iife',target:['safari16','chrome110'],minify:true,legalComments:'inline'}).code
const scripts=[fs.readFileSync('browser/storage.js','utf8'),fs.readFileSync('browser/adapter.js','utf8'),'window.tcLocales='+JSON.stringify(locales),formats,bundle,run]
for(const source of scripts)new vm.Script(source)
const notices=['Based on Twine 2.12.1 by Chris Klimas and contributors. https://github.com/klembot/twinejs/tree/2.12.1',...['LICENSE','vendor/yjs/LICENSE','vendor/yjs/lib0/LICENSE'].map(f=>fs.readFileSync(f,'utf8'))].join('\n\n')
const html='<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>Twine Collaboration</title><style>'+css+'</style></head><body><div id="root"></div><noscript>Enable JavaScript to use Twine Collaboration.</noscript>'+scripts.map(s=>'<script>'+s.replace(/<\/script/gi,m=>'<\\/'+m.slice(2))+'</script>').join('\n')+'<script type="text/plain" id="licenses">'+notices+'</script></body></html>'
fs.mkdirSync('dist',{recursive:true})
fs.writeFileSync('dist/Twine-Collaboration.html',html)
console.log('Built dist/Twine-Collaboration.html with bundled locales and story formats. No server settings or stories are embedded.')
