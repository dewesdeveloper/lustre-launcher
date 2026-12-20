const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const ts=require('typescript')
const read=name=>fs.readFileSync(require('node:path').join(__dirname,'../../src/api',name),'utf8')

test('meter only reports to subscribers and does not change gate output',()=>{
  let Gate
  vm.runInNewContext(read('voiceGate.worklet.js'),{
    sampleRate:48000, registerProcessor:(_,g)=>{Gate=g},
    AudioWorkletProcessor:class {port={count:0,postMessage(){this.count++}}}
  })
  const active=new Gate(),quiet=new Gate()
  active.port.onmessage({data:{reportLevel:true}})
  const input=new Float32Array(128),a=input.slice(),b=input.slice()
  for(let i=0;i<1600;i++){
    input.fill(i<400?0.25:0)
    active.process([[input]],[[a]])
    quiet.process([[input]],[[b]])
    assert.deepEqual(a,b)
    if(i===300)assert.equal(a[0],0.25)
  }
  assert.equal(active.port.count,100)
  assert.equal(quiet.port.count,0)
  assert.equal(a[0],0)
})

test('boost follows track changes and releases the last audio context',()=>{
  const api={},tracks=[]
  let closes=0
  class AudioContext {
    state='running'
    createMediaStreamSource(stream){
      tracks.push(stream.track)
      return {connect:g=>g,disconnect(){}}
    }
    createGain(){return {gain:{},connect(){},disconnect(){}}}
    async close(){closes++}
  }
  vm.runInNewContext(ts.transpile(read('voicePrefs.ts'),{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }),{exports:api,AudioContext,MediaStream:class {constructor([track]){this.track=track}}})
  const el={},other={},a={},b={}
  api.applyOutputVolumeToElement(el,a,1.5)
  api.applyOutputVolumeToElement(el,a,1.6)
  api.applyOutputVolumeToElement(other,a,1.2)
  api.applyOutputVolumeToElement(el,b,1.5)
  assert.deepEqual(tracks,[a,a,b])
  assert.equal(el.muted,true)
  api.releaseOutputBoost(other)
  assert.equal(closes,0)
  api.applyOutputVolumeToElement(el,b,0.7)
  assert.equal(closes,1)
  assert.equal(el.volume,0.7)
  assert.equal(el.muted,false)
})
