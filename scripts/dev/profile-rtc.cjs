// Local opt-in diagnostics only. No SDP, addresses, identifiers or media.
const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
process.chdir(path.resolve(__dirname,'../..'))
const entry=path.resolve('electron/profile-rtc-'+process.pid+'.js')
const output=path.resolve('profiling/rtc-'+process.pid+'.json')
let src=fs.readFileSync('electron/main.js','utf8')
const start=src.indexOf('  // Регистрируем протокол')
const end=src.indexOf('  createTray()',start)
if(start<0 || end<0) throw Error('Unexpected startup code')
src=src.slice(0,start)+src.slice(end)
if(src.includes('setAsDefaultProtocolClient'))throw Error('Protocol registration')

function install() {
  const peers=new Set()
  const Original=window.RTCPeerConnection
  window.RTCPeerConnection=new Proxy(Original,{
    construct(target,args,newTarget){
      const pc=Reflect.construct(target,args,newTarget)
      peers.add(new WeakRef(pc))
      return pc
    }
  })
  window.readLustreRtc=async()=>{
    const tracks=[]
    for(const ref of peers){
      const pc=ref.deref()
      if(!pc || pc.connectionState==='closed'){peers.delete(ref);continue}
      const stats=await pc.getStats()
      stats.forEach(s=>{
        if(s.type!=='inbound-rtp' && s.type!=='outbound-rtp')return
        const row={direction:s.type,kind:s.kind,codec:stats.get(s.codecId)?.mimeType}
        row.profile=stats.get(s.codecId)?.sdpFmtpLine?.match(/profile-level-id=([a-f0-9]+)/i)?.[1]
        for(const k of ['encoderImplementation','powerEfficientEncoder','framesEncoded','totalEncodeTime',
          'decoderImplementation','powerEfficientDecoder','frameWidth','frameHeight',
          'framesPerSecond','framesDecoded','framesDropped','totalDecodeTime','packetsReceived',
          'packetsLost','jitter','concealedSamples','totalSamplesReceived','bytesReceived','bytesSent'])
          if(s[k]!=null)row[k]=s[k]
        tracks.push(row)
      })
    }
    return {tracks,expanded:!!document.querySelector('.vc-stage'),visible:!document.hidden,
      audio:document.querySelectorAll('audio[data-lk-remote-audio]').length}
  }
}
function monitor(){
  const samples=[]
  let busy=false
  app.on('web-contents-created',(_,wc)=>{
    wc.on('dom-ready',()=>{
      if(wc===mainWindow?.webContents)wc.executeJavaScript('('+install.toString()+')()').catch(()=>{})
    })
  })
  const timer=setInterval(async()=>{
    if(busy || !mainWindow || mainWindow.isDestroyed())return
    busy=true
    try{
      const state=await mainWindow.webContents.executeJavaScript('window.readLustreRtc?.()')
      if(!state)return
      samples.push({time:Date.now(),focus:mainWindow.isFocused(),...state})
      fs.writeFileSync(output,JSON.stringify(samples))
    }catch{}finally{busy=false}
  },3000)
  setTimeout(()=>clearInterval(timer),600000).unref()
}
fs.writeFileSync(entry,src+'\nconst output='+JSON.stringify(output)+'\n'+install.toString()+'\n('+monitor.toString()+')()\n',{flag:'wx'})
const child=spawn(require('electron'),[entry],{stdio:'ignore',detached:true})
console.log(child.pid,output)
child.unref()
setTimeout(()=>fs.unlinkSync(entry),7000)
