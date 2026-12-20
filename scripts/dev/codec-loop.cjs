// Local, video-only WebRTC test. No display capture, microphone or signalling server.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const auto=process.argv.includes('--auto')
if(auto)require('../../electron/video-acceleration.cjs')(app)
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'lustre-codec-')))
app.commandLine.appendSwitch('force-gpu-mem-available-mb','128')
app.commandLine.appendSwitch('force-gpu-mem-discardable-limit-mb','64')
app.commandLine.appendSwitch('use-fake-device-for-media-stream')
app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
async function trial(codec, profile) {
  const video={contentType:'video/'+codec,width:1920,height:1080,bitrate:6000000,framerate:30}
  const result={codec}
  for(const kind of ['encodingInfo','decodingInfo']){
    try {
      const {supported,smooth,powerEfficient}=await navigator.mediaCapabilities[kind]({type:'webrtc',video})
      result[kind]={supported,smooth,powerEfficient}
    }catch(e){result[kind]=String(e)}
  }
  const caps=RTCRtpSender.getCapabilities('video').codecs.filter(c=>c.mimeType.toLowerCase()===video.contentType.toLowerCase())
  if(!caps.length)return result
  const tx=new RTCPeerConnection(),rx=new RTCPeerConnection()
  const canvas=document.createElement('canvas')
  canvas.width=video.width;canvas.height=video.height
  const ctx=canvas.getContext('2d',{alpha:false})
  const track=canvas.captureStream(30).getVideoTracks()[0]
  track.contentHint='detail'
  const player=document.body.appendChild(document.createElement('video'))
  player.muted=true;player.autoplay=true;player.width=960
  let i=0
  const timer=setInterval(()=>{
    ctx.fillStyle='#19253b';ctx.fillRect(0,0,1920,1080)
    ctx.fillStyle='#d5efff';ctx.font='32px sans-serif'
    for(let n=0;n<20;n++)ctx.fillText('Lustre  •  WebRTC  1080p  •  '+n,40,60+n*50)
    ctx.fillRect(720+(i++%120)*9,40,96,990)
  },1000/30)
  try{
    const t=tx.addTransceiver(track,{direction:'sendonly',sendEncodings:[{maxBitrate:video.bitrate,maxFramerate:30}]})
    if(window.policy){
      const preset={id:'hd',resolution:{width:1920,height:1080},frameRate:60,screenBitrate:6000000,cameraBitrate:3000000}
      await window.policy.warmVideoCodecs(preset)
      result.publish=window.policy.publishCodec(preset,true)
      window.policy.preferVideoCodecs(tx,preset,track)
    }else t.setCodecPreferences(profile?caps.filter(c=>c.sdpFmtpLine?.includes(profile)&&c.sdpFmtpLine.includes('packetization-mode=1')):caps)
    rx.ontrack=e=>{player.srcObject=new MediaStream([e.track])}
    tx.onicecandidate=e=>{if(e.candidate)rx.addIceCandidate(e.candidate)}
    rx.onicecandidate=e=>{if(e.candidate)tx.addIceCandidate(e.candidate)}
    await tx.setLocalDescription(await tx.createOffer())
    await rx.setRemoteDescription(tx.localDescription)
    await rx.setLocalDescription(await rx.createAnswer())
    await tx.setRemoteDescription(rx.localDescription)
    const params=t.sender.getParameters()
    params.degradationPreference='maintain-resolution'
    await t.sender.setParameters(params)
    const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
    const sample=async()=>{
      const row={time:Date.now()}
      for(const pc of [tx,rx]){
        const stats=await pc.getStats()
        stats.forEach(s=>{
          if(!['inbound-rtp','outbound-rtp'].includes(s.type)||s.kind!=='video')return
          row.mime=stats.get(s.codecId)?.mimeType
          row.profile=stats.get(s.codecId)?.sdpFmtpLine
          for(const k of ['encoderImplementation','decoderImplementation','powerEfficientEncoder','powerEfficientDecoder',
            'totalEncodeTime','totalDecodeTime','framesEncoded','framesDecoded','framesDropped','frameWidth','frameHeight','bytesSent'])
            if(s[k]!=null)row[k]=s[k]
        })
      }
      return row
    }
    await wait(3500)
    result.start=await sample()
    await wait(12000)
    result.end=await sample()
  }catch(e){result.error=String(e)}
  finally{clearInterval(timer);tx.close();rx.close();track.stop();player.remove()}
  return result
}
app.whenReady().then(async()=>{
  const w=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
  try{
    await w.loadFile(path.join(__dirname,'codec-loop.html'))
    await w.webContents.executeJavaScript("navigator.mediaDevices.getUserMedia({video:true,audio:false}).then(s=>{window.fake=s})")
    const info=await app.getGPUInfo('complete')
    const gpu={status:app.getGPUFeatureStatus(),encode:info.videoEncodeAcceleratorSupportedProfiles,
      decode:info.videoDecodeAcceleratorSupportedProfiles,devices:info.gpuDevice.map(({active,vendorId,deviceId})=>({active,vendorId,deviceId})),
      caps:await w.webContents.executeJavaScript("RTCRtpSender.getCapabilities('video').codecs")}
    fs.writeFileSync(path.join(__dirname,'../../profiling/codec-gpu.json'),JSON.stringify(gpu,null,2))
    if(process.argv.includes('--info'))return
    const data=[]
    if(auto){
      const ts=require('typescript')
      const code=ts.transpile(fs.readFileSync(path.join(__dirname,'../../src/api/videoCodec.ts'),'utf8'),
        {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
      await w.webContents.executeJavaScript('(function(exports){'+code+'})(window.policy={})')
    }
    const probe=auto||process.argv.includes('--probe')
    for(const codec of probe?['H264']:['VP8','H264','VP9','AV1']){
      const cpu=()=>app.getAppMetrics().reduce((s,p)=>s+p.cpu.cumulativeCPUUsage,0)
      const t=Date.now(),a=cpu()
      const profile=process.argv.includes('--constrained')?'42e0':process.argv.includes('--main-profile')?'4d00':''
      const row=await w.webContents.executeJavaScript('('+trial.toString()+')('+JSON.stringify(codec)+','+JSON.stringify(profile)+')')
      row.cpu=(cpu()-a)*1e5/(Date.now()-t)/require('os').cpus().length
      data.push(row)
      fs.writeFileSync(path.join(__dirname,auto?'../../profiling/codec-auto.json':probe?'../../profiling/codec-'+(profile||'probe')+'.json':'../../profiling/codec-fixed.json'),JSON.stringify(data,null,2))
    }
  }finally{app.quit()}
})
