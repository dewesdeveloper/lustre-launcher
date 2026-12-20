const {app, BrowserWindow, session}=require('electron')
const assert=require('node:assert/strict')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const { createSession }=require('../electron/session-vault.cjs')
const { createBroker }=require('../electron/auth-broker.cjs')
const dir=fs.mkdtempSync(path.join(app.getPath('temp'),'lustre-test-'))
app.setPath('userData',dir)
const timer=setTimeout(()=>app.exit(2),20000)
app.whenReady().then(async()=>{
  const jwt=n=>'mock.'+Buffer.from(JSON.stringify({user_id:n,exp:2000000000})).toString('base64url')+'.test'
  const auth=createSession({load:()=>null,persist:()=>false,isAppUrl:url=>url.startsWith('file:'),dev:true})
  const broker=createBroker({session:auth,dev:true})
  const server=http.createServer((req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*')
    res.setHeader('Access-Control-Allow-Headers','Authorization')
    if(req.url==='/auth/login') return res.end(JSON.stringify({token:jwt(1),user:{id:1}}))
    res.end(req.headers.authorization==='Bearer '+jwt(1)?'first':req.headers.authorization==='Bearer '+jwt(2)?'second':'none')
  })
  await new Promise((ok,fail)=>server.once('error',fail).listen(8080,'127.0.0.1',ok))
  const login=await broker.send({href:'http://localhost:8080/auth/login',method:'POST',body:'{}'})
  assert.deepEqual(login.data,{session_ready:true,user:{id:1}})
  const id=auth.info().id
  assert.ok(!JSON.stringify(auth.info()).includes(jwt(1)))
  for(const url of ['https://unrelated.invalid','http://localhost:8081']){
    auth.authorize({url,frame:{url:'file:///test'},requestHeaders:{Authorization:'Bearer '+id}}, result=>assert.ok(result.cancel))
  }
  session.defaultSession.webRequest.onBeforeSendHeaders(auth.authorize)
  session.defaultSession.webRequest.onBeforeRequest(broker.blockDirect)
  const file=path.join(dir,'test.html')
  fs.writeFileSync(file,'<!doctype html><title>test</title>')
  const win=async()=>{const w=new BrowserWindow({show:false});await w.loadFile(file);return w}
  const a=await win(), b=await win()
  assert.equal(await a.webContents.executeJavaScript("fetch('http://localhost:8080/auth/login',{method:'POST'}).then(()=>false).catch(()=>true)"),true)
  function check(w,ref){
    return w.webContents.executeJavaScript("fetch('http://localhost:8080/',{headers:{Authorization:'Bearer "+ref+"'}}).then(r=>r.text()).catch(()=>'blocked')")
  }
  assert.equal(await check(a,id),'first')
  auth.save(jwt(2))
  assert.equal(await check(a,id),'blocked')
  assert.equal(await check(b,auth.info().id),'second')
  const last=auth.info().id
  auth.clear()
  assert.equal(await check(b,last),'blocked')
  server.close()
  clearTimeout(timer)
  console.log('PASS Electron two windows, account switch, logout, origin restrictions')
  app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
