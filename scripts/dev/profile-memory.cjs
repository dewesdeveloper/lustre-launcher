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
async function measure() {
  const wait = ms => new Promise(resolve=>setTimeout(resolve,ms))
  const visible=process.argv.includes('--visible')
  const soak=process.argv.includes('--soak')
  const report = {visible,soak,start:Date.now(),samples:[],pages:[],checks:[],crashes:0,errors:0}
  const save = () => fs.writeFileSync(output, JSON.stringify(report,null,2))
  const sample = () => {
    const procs=app.getAppMetrics().map(m=>({pid:m.pid,type:m.type,ws:m.memory.workingSetSize,priv:m.memory.privateBytes}))
    report.samples.push({t:Date.now()-report.start,mainHeap:process.memoryUsage().heapUsed,procs})
  }
  const timer=setInterval(sample,2000)
  let dbg
  try {
    await wait(12000)
    const win=mainWindow, wc=win.webContents
    if(win.isVisible()!==visible) throw Error('Unexpected visibility')
    if(visible){
      report.features=app.getGPUFeatureStatus()
      await wc.executeJavaScript(`(()=>{
        let last
        window.profileGaps=[]
        function step(t){
          if(last)window.profileGaps.push(t-last)
          last=t
          requestAnimationFrame(step)
        }
        requestAnimationFrame(step)
      })()`)
    }
    wc.on('render-process-gone',()=>report.crashes++)
    dbg=wc.debugger
    dbg.attach()
    const command=(name)=>dbg.sendCommand(name)
    await command('Performance.enable')
    const metrics=async()=>{
      const {metrics}=await command('Performance.getMetrics')
      const data=Object.fromEntries(metrics.filter(m=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','JSEventListeners','Frames','LayoutObjects'].includes(m.name)).map(m=>[m.name,m.value]))
      const heap=await command('Runtime.getHeapUsage')
      return {...data,external:heap.backingStorageSize,embedder:heap.embedderHeapUsedSize}
    }
    const ui=()=>wc.executeJavaScript(`({opacity:getComputedStyle(document.documentElement).opacity,nodes:document.getElementsByTagName('*').length, images:document.images.length,loaded:[...document.images].filter(x=>x.naturalWidth).length,video:document.querySelectorAll('video').length,canvases:document.querySelectorAll('canvas').length,cards:document.querySelectorAll('.tl-gcard').length,hidden:document.hidden})`)
    const checkpoint=async cycle=>{
      const before=await metrics()
      const forcedGC=!soak || cycle==='idle'
      if(forcedGC)await command('HeapProfiler.collectGarbage')
      await wait(500)
      const after=await metrics()
      sample()
      report.checks.push({cycle,forcedGC,t:Date.now()-report.start,before,after,ui:await ui(),sample:report.samples.length-1})
      save()
    }
    const visit=async(route,cycle)=>{
      if(win.isVisible()!==visible) throw Error('Visibility changed during benchmark')
      await wc.executeJavaScript('location.replace("#'+route+'");void 0')
      await wait(route==='/store' && cycle===1 ? 9500 : 1800)
      await wc.executeJavaScript("document.querySelector('main')?.scrollTo(0,1250)")
      await wait(900)
      const frames=visible?await wc.executeJavaScript(`(()=>{
        const a=window.profileGaps.splice(0).sort((a,b)=>a-b)
        return {count:a.length,p95:a[Math.floor(a.length*.95)],slow:a.filter(t=>t>33.4).length,max:a.at(-1)}
      })()`):undefined
      const matched=await wc.executeJavaScript('location.hash==="#'+route+'"')
      if(!matched)report.errors++
      report.pages.push({cycle,route,matched,frames,focused:win.isFocused(),scrollTop:await wc.executeJavaScript("document.querySelector('main')?.scrollTop"),...await ui(),...await metrics()})
      if(visible && report.pages.at(-1).hidden) throw Error('Document hidden during visible benchmark')
    }
    const cycles=soak?65:process.argv.includes('--quick')?10:30
    for(let cycle=1;cycle<=cycles;cycle++){
      for(const route of ['/store','/library','/community','/']) await visit(route,cycle)
      if(cycle===1||cycle%5===0)await checkpoint(cycle)
      else save()
    }
    await wait(30000)
    await checkpoint('idle')
    clearInterval(timer)
    if(process.argv.includes('--verify-show')){
      const start=Date.now()
      win.show()
      await wait(4000)
      report.restore={delay:Date.now()-start,visible:win.isVisible(),...await ui(),
        painted:await wc.executeJavaScript("getComputedStyle(document.documentElement).opacity==='1' && !!document.querySelector('main')?.getBoundingClientRect().width && document.visibilityState==='visible'"),
        heap:await metrics()}
      win.hide()
    }
  }catch(err){report.failure=String(err).slice(0,150)}
  finally{
    clearInterval(timer)
    if(dbg?.isAttached()) dbg.detach()
    report.end=Date.now()
    save()
    isQuitting=true
    app.quit()
  }
}
fs.writeFileSync(entry,src+'\nconst output='+JSON.stringify(outputFile)+'\napp.whenReady().then('+measure.toString()+')\n',{flag:'wx'})
try {
  const flags=process.argv.slice(3).filter(arg=>['--verify-show','--soak','--quick','--lustre-default-gpu-memory'].includes(arg))
  const result=spawnSync(require('electron'),[entry,process.argv.includes('--visible')?'--visible':'--hidden',...flags],{stdio:'ignore',timeout:flags.includes('--soak')?1200000:600000})
  if(result.status!==0)throw Error('Electron failed: '+result.status)
  if(!fs.existsSync(outputFile)) throw Error('Client unavailable. Close the other instance before profiling.')
  const d=JSON.parse(fs.readFileSync(outputFile))
  console.log({pages:d.pages.length,checks:d.checks.length,errors:d.errors,crashes:d.crashes,failure:d.failure})
  if(!d.end || d.errors || d.crashes || d.failure)process.exitCode=1
}finally{fs.unlinkSync(entry)}
