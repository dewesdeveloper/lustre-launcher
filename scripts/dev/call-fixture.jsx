import { createRoot } from 'react-dom/client'
import CallWindow from '../../src/components/call/CallWindow'

// Loaded exclusively by the profiling build. No call signalling or device access.
window.mountCallFixture = () => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d', {alpha:false})
  const stream = canvas.captureStream(30)
  let i = 0
  setInterval(() => {
    if(mode==='audio')return
    ctx.fillStyle = '#283548'
    ctx.fillRect(0,0,1920,1080)
    ctx.fillStyle = '#d4efff'
    ctx.font = '32px sans-serif'
    for(let n=0;n<20;n++) ctx.fillText('Lustre  •  1920 × 1080  •  screen sharing test',100,60+n*50)
    ctx.fillRect(900+(i++*8)%900,40,90,980)
  },1000/30)
  let mode = 'audio'
  const render = () => root.render(<CallWindow kind="dm" status="active" title="Test"
    statusText={String(Math.floor(i/30))} people={[{key:'a',name:'A',screen:mode==='audio'?null:()=>stream},
      {key:'b',name:'B',me:true}]} />)
  setInterval(render,1000)
  window.setCallMode = next => {
    mode=next
    render()
    if(next==='expanded') host.querySelector('[title="Развернуть трансляцию"]').click()
  }
  window.callStats = () => {
    const v=host.querySelector('video')
    if(!v)return null
    const q=v.getVideoPlaybackQuality()
    return {width:v.videoWidth,height:v.videoHeight,frames:q.totalVideoFrames,dropped:q.droppedVideoFrames,
      expanded:!!host.querySelector('.vc-stage')}
  }
}
