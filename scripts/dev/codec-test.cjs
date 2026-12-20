const {test}=require('node:test')
const assert=require('node:assert/strict')
const ts=require('typescript')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const source=ts.transpile(fs.readFileSync(path.join(__dirname,'../../src/api/videoCodec.ts'),'utf8'),{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
})
const p={id:'sd',resolution:{width:1280,height:720},screenBitrate:2500000,cameraBitrate:1500000,frameRate:30}
const caps=['VP8','rtx','H264','VP9','AV1','red'].map(c=>({mimeType:'video/'+c}))
async function setup(encode,decode){
  const exports={}
  const rtp={getCapabilities:()=>({codecs:caps})}
  const probe=list=>async({video})=>({
    supported:true,smooth:true,powerEfficient:list.includes(video.contentType),
  })
  vm.runInNewContext(source,{exports,RTCRtpSender:rtp,RTCRtpReceiver:rtp,
    navigator:{mediaCapabilities:{encodingInfo:probe(encode),decodingInfo:probe(decode)}}})
  await exports.warmVideoCodecs(p)
  return exports
}
test('preserves defaults without a useful or available hardware probe',async()=>{
  for(const api of [await setup([],['video/av1']),await setup(null,null)]){
    assert.equal(api.publishCodec(p,true).videoCodec,undefined)
  }
})
test('hardware selection keeps LiveKit fallback and P2P repair codecs',async()=>{
  const api=await setup([],['video/h264','video/vp9'])
  assert.equal(api.publishCodec(p,true).backupCodec.codec,'vp8')
  let ordered
  const t={receiver:{track:{kind:'video'}},sender:{},setCodecPreferences:a=>{ordered=a}}
  api.preferVideoCodecs({getTransceivers:()=>[t]},p)
  assert.equal(ordered[0].mimeType,'video/H264')
  assert.equal(ordered.length,caps.length)
  assert.ok(caps.every(c=>ordered.includes(c)))
  assert.equal(caps[0].mimeType,'video/VP8')
  const advanced=await setup(['video/av1'],['video/av1','video/h264'])
  assert.equal(advanced.publishCodec(p,true).videoCodec,'av1')
})
test('Windows native encoder preserves other flags and respects opt-out',()=>{
  const apply=require('../../electron/video-acceleration.cjs')
  for(const flag of ['normal','lustre-no-gpu','lustre-default-video','disable-accelerated-video-encode']){
    const args=new Map([['enable-features','Existing'],[flag,'']])
    apply({commandLine:{getSwitchValue:k=>args.get(k)||'',hasSwitch:k=>args.has(k),appendSwitch:(k,v)=>args.set(k,v)}},'win32')
    assert.equal(args.get('enable-features'),flag==='normal'?'Existing,D3D12VideoEncodeAccelerator':'Existing')
  }
})
