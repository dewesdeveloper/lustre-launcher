const fs = require('node:fs')
const path = require('node:path')
const {spawnSync} = require('node:child_process')
process.chdir(path.resolve(__dirname,'../..'))
const label = process.argv[2]
if (!/^[a-z0-9-]+$/.test(label || '')) throw Error('Specify run label')
const outputFile = path.resolve('profiling', label+'.json')
if (fs.existsSync(outputFile)) throw Error('Choose a new run label')
const entry = path.resolve('electron/profile-local-'+process.pid+'.js')
let src = fs.readFileSync('electron/main.js','utf8')
// Do not associate lustre:// with a temporary entry point.
const start = src.indexOf('  // Регистрируем протокол')
const end = src.indexOf('  createTray()',start)
if (start < 0 || end < 0) throw Error('Unexpected startup code')
src = src.slice(0,start)+src.slice(end)
if (src.includes('setAsDefaultProtocolClient')) throw Error('Unexpected protocol registration')
if(process.argv.includes('--call') || process.argv.includes('--catalog')) src = `
import {app,BrowserWindow} from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
let mainWindow,isQuitting
app.setPath('userData',fs.mkdtempSync(path.join(os.tmpdir(),'lustre-call-')))
app.commandLine.appendSwitch('force-gpu-mem-available-mb','128')
app.commandLine.appendSwitch('force-gpu-mem-discardable-limit-mb','64')
app.whenReady().then(()=>{
  mainWindow=new BrowserWindow({width:1280,height:800,frame:false,webPreferences:{
    preload:path.resolve('scripts/dev/call-preload.cjs')
  }})
  mainWindow.loadFile(path.resolve('dist/index.html'))
})
`

async function measure() {
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))
  const report = {samples:[], stages:[], cores:os.cpus().length, ram:os.totalmem(),gpu:[]}
  const save = () => fs.writeFileSync(output, JSON.stringify(report,null,2))
  const ps = `
  $ErrorActionPreference='Stop'
  while ($true) {
    $rows=Get-CimInstance -ClassName Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -Property Name,RunningTime,Timestamp_Sys100NS
    $data=foreach ($row in $rows) {
      if ($row.Name -match '^pid_(\\d+)_luid_' -and [long]$row.RunningTime -gt 0) {
        [pscustomobject]@{id=[int]$Matches[1];key=$row.Name;t=[long]$row.RunningTime;stamp=[long]$row.Timestamp_Sys100NS}
      }
    }
    [pscustomobject]@{time=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds();rows=@($data)} | ConvertTo-Json -Compress -Depth 4
    Start-Sleep -Milliseconds 1800
  }`
  const worker = profileSpawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',ps],{windowsHide:true})
  let buf=''
  worker.stdout.on('data',d=>{
    buf+=d
    const lines=buf.split('\n');buf=lines.pop()
    for(const l of lines) if(l.trim()){
      const x=JSON.parse(l)
      const ids=new Set(app.getAppMetrics().map(m=>m.pid))
      x.rows=x.rows.filter(r=>ids.has(r.id))
      report.gpu.push(x)
    }
  })
  worker.stderr.on('data',d=>report.error=String(d).slice(0,200))
  app.on('will-quit',()=>worker.kill())
  let moving
  try{
    await wait(11000)
    const win=mainWindow
    const wc=win.webContents
    const sample=()=>{
      const procs=app.getAppMetrics().map(m=>({pid:m.pid,type:m.type,total:m.cpu.cumulativeCPUUsage,ws:m.memory.workingSetSize,priv:m.memory.privateBytes}))
      report.samples.push({time:Date.now(),focus:win.isFocused(),min:win.isMinimized(),procs})
    }
    const ui=()=>wc.executeJavaScript(`(()=>{const a=document.getAnimations();const h=document.documentElement;return {focused:document.hasFocus(),visible:!document.hidden,level:h.dataset.fxLevel,quiet:h.hasAttribute('data-decor-quiet'),game:h.hasAttribute('data-game-active'),idle:h.hasAttribute('data-app-idle'),animations:a.filter(x=>x.playState==='running').length,total:a.length,nodes:document.getElementsByTagName('*').length}})()`)
    win.restore();win.show();win.focus();wc.focus()
    const call=process.argv.includes('--call')
    if(call){
      await wc.executeJavaScript("if(window.electron)location.replace('#/store');else document.querySelector('a[href=\"/store\"]')?.click();void 0")
      report.page=await wc.executeJavaScript("({fixture:typeof window.mountCallFixture,main:!!document.querySelector('main')})")
      await wait(10000)
      await wc.executeJavaScript('window.mountCallFixture()')
    }
    const catalog=process.argv.includes('--catalog')
    const phases = catalog ? ['home','open','rest','return','reopen','scroll'] : call ? ['audio','compact','expanded'] : process.argv.includes('--sweep-only') ? ['sweep']
      : process.argv.includes('--input-min') ? ['input', 'min'] : ['input','sweep','idle','min']
    for(const name of phases){
      if(call)await wc.executeJavaScript('window.setCallMode('+JSON.stringify(name)+')')
      const minimized=name==='min'
      if(minimized) win.minimize()
      let i=0
      if(name==='input'||name==='sweep') moving=setInterval(()=>{
        const x=name==='input'?110+i%5:Math.round(680+390*Math.sin(i/30))
        wc.sendInputEvent({type:'mouseMove',x,y:name==='input'?90:320})
        i++
      },name==='input'?500:16)
      if(!catalog)await wait(4500)
      const stage={name,size:win.getSize(),ui:await ui()}
      if(call)stage.cards=await wc.executeJavaScript("document.querySelectorAll('.tl-gcard').length")
      if(call)stage.video=await wc.executeJavaScript('window.callStats()')
      if(name==='sweep') await wc.executeJavaScript(`(()=>{
        const f=window.frameStats={gaps:[],moves:0}
        f.move=()=>f.moves++
        window.addEventListener('pointermove',f.move)
        const step=t=>{if(f.last)f.gaps.push(t-f.last);f.last=t;f.id=requestAnimationFrame(step)}
        f.id=requestAnimationFrame(step)
      })()`)
      stage.start=Date.now()
      report.stages.push(stage)
      sample()
      if(catalog){
        if(name==='open'||name==='reopen')await wc.executeJavaScript("location.replace('#/store');void 0")
        if(name==='return')await wc.executeJavaScript("location.replace('#/');void 0")
        if(name==='scroll')await wc.executeJavaScript("(document.querySelector('main')||document.scrollingElement)?.scrollTo(0,1250)")
      }
      for(let j=0;j<(catalog?12:15);j++){
        await wait(1000)
        sample()
        report.samples.at(-1).state=await wc.executeJavaScript("({visible:!document.hidden,focus:document.hasFocus()})")
        if(j%5===0)save()
      }
      clearInterval(moving)
      stage.end=Date.now()
      if(name==='sweep')stage.frames=await wc.executeJavaScript(`(()=>{
        const f=window.frameStats
        cancelAnimationFrame(f.id); window.removeEventListener('pointermove',f.move)
        const a=f.gaps.sort((x,y)=>x-y)
        return {moves:f.moves,count:a.length,median:a[Math.floor(a.length*.5)],p95:a[Math.floor(a.length*.95)],long:a.filter(n=>n>33.4).length}
      })()`)
      stage.endUi=await ui()
      if(catalog)stage.catalog=await wc.executeJavaScript(`({
        cards:document.querySelectorAll('.tl-gcard').length,
        offscreen:!!document.querySelector('.store-hero[data-offscreen]'),
        videos:[...document.querySelectorAll('video')].map(v=>[v.videoWidth,v.videoHeight,v.paused]),
        heap:performance.memory.usedJSHeapSize,
        animations:[...new Set(document.getAnimations().filter(a=>a.playState==='running').map(a=>a.animationName))]
      })`)
      if(call)stage.endVideo=await wc.executeJavaScript('window.callStats()')
      stage.endRunning=stage.endUi.animations
      stage.valid=report.samples.filter(s=>s.time>=stage.start).every(s=>s.min===minimized && (minimized||s.focus && (!s.state || s.state.visible&&s.state.focus))) &&
        [stage.ui,stage.endUi].every(x=>!x.game && (minimized?x.idle:x.visible&&x.focused&&!x.idle))
      save()
    }
  }catch(e){report.failure=String(e)}
  finally {clearInterval(moving);worker.kill();save();isQuitting=true;app.quit()}
}
fs.writeFileSync(entry, src+'\nimport {spawn as profileSpawn} from "node:child_process"\nconst output='+JSON.stringify(outputFile)+'\napp.whenReady().then('+measure.toString()+')\n',{flag:'wx'})
try {
 const result=spawnSync(require('electron'),[entry,...process.argv.slice(3).filter(arg=>['--sweep-only','--input-min','--call','--catalog'].includes(arg))],{stdio:'ignore',timeout:160000})
 if(result.status!==0) throw Error('Electron failed: '+result.status)
 const d=JSON.parse(fs.readFileSync(outputFile))
 console.log(d.stages.map(s=>[s.name,s.valid,s.frames]),d.samples.length,d.gpu.length,d.error,d.failure)
} finally {fs.unlinkSync(entry)}
