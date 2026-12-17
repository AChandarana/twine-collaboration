const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
process.chdir(__dirname)
const wrangler=path.join(__dirname,'node_modules/wrangler/bin/wrangler.js')
if(!fs.existsSync(wrangler))throw Error('Run npm install before deploying.')
function run(args,input){
 return new Promise((resolve,reject)=>{
  const child=spawn(process.execPath,[wrangler,...args],{env:{...process.env,WRANGLER_SEND_METRICS:'false'},stdio:[input?'pipe':'inherit','pipe','pipe']})
  let log=''
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{log+=b;process.stdout.write(b)})
  if(input){child.stdin.on('error',()=>{});child.stdin.end(input+'\n')}
  child.on('error',reject)
  child.on('close',code=>code?reject(Error('Wrangler '+args[0]+' failed with exit code '+code)):resolve(log))
 })
}
async function main(){
 const old=fs.existsSync('connection.json')?JSON.parse(fs.readFileSync('connection.json','utf8')):{}
 const name=old.name||'twine-collab-'+crypto.randomBytes(4).toString('hex')
 if(!/^twine-collab-[0-9a-f]{8}$/.test(name))throw Error('Invalid deployment name in connection.json')
 const key=old.key||crypto.randomBytes(32).toString('hex')
 if(process.argv.includes('--login'))await run(['login'])
 if(process.argv.includes('--check')){await run(['deploy','--dry-run','--name',name]);return}
 const result=await run(['deploy','--name',name])
 await run(['secret','put','CREATE_KEY','--name',name],key)
 const base=result.match(new RegExp('https://'+name+'\\.[a-z0-9-]+\\.workers\\.dev','i'))?.[0]||old.base
 // Keep a new key even if URL detection fails so deployment can be recovered.
 fs.writeFileSync('connection.json',JSON.stringify({name,key,base},null,2),{mode:0o600})
 if(!base)throw Error('Find the workers.dev address in the deployment output and add it as base in connection.json.')
 console.log('Deployment saved. Open Server in the app and configure the address and creation key from connection.json. Keep that file private.')
 console.log('No story was created or uploaded. Use npm run verify:remote only if you want an isolated connectivity test.')
}
main().catch(e=>{console.error(e.message);process.exitCode=1})
