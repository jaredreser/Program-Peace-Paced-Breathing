import { SoundFrames } from './breath-signal.js'

export function micSupport(){
  if(window.isSecureContext===false) return 'insecure'
  const policy=document.permissionsPolicy || document.featurePolicy
  if(policy?.allowsFeature && !policy.allowsFeature('microphone')) return 'blocked'
  if(!navigator.mediaDevices?.getUserMedia || !(window.AudioContext || window.webkitAudioContext)) return 'unsupported'
  return null
}

export function micError(err){
  switch(err?.name){
    case 'NotAllowedError':
    case 'SecurityError':return 'denied'
    case 'NotFoundError':
    case 'DevicesNotFoundError':return 'missing'
    case 'NotReadableError':
    case 'TrackStartError':return 'busy'
    default:return 'interrupted'
  }
}
const release=stream=>stream?.getTracks().forEach(track=>{track.onended=track.onmute=null;track.stop()})

// One disposable capture per explicit user request. A permission prompt may
// resolve after a user cancels, navigates away, or requests another sample.
export class Microphone {
  constructor(onFrame,onError){
    this.closed=false
    this.onFrame=onFrame
    this.onError=onError
    this.interrupt=()=>this.fail('interrupted')
  }
  fail(code){
    if(this.closed) return
    this.close()
    this.onError(code)
  }
  async open(){
    if(this.closed || this.context) return
    try{
      const reason=micSupport()
      if(reason) return this.fail(reason)
      const Context=window.AudioContext || window.webkitAudioContext
      const context=this.context=new Context()
      // Both calls originate in the button gesture, including on mobile Safari.
      const resumed=context.resume().then(()=>true,()=>false)
      const stream=await navigator.mediaDevices.getUserMedia({video:false,audio:{
        channelCount:{ideal:1},echoCancellation:false,noiseSuppression:false,autoGainControl:false
      }})
      if(this.closed){release(stream);return}
      this.stream=stream
      const [track]=stream.getAudioTracks()
      if(!track || track.readyState==='ended') return this.fail('missing')
      track.onended=this.interrupt
      if(!await resumed) return this.fail('interrupted')
      if(this.closed) return
      this.source=context.createMediaStreamSource(stream)
      const receive=frame=>{if(!this.closed) this.onFrame(frame)}
      if(context.audioWorklet && window.AudioWorkletNode){
        try{
          await context.audioWorklet.addModule(new URL('./breath-worklet.js',import.meta.url))
          if(this.closed) return
          const node=this.processor=new window.AudioWorkletNode(context,'breath-meter',{
            numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]
          })
          node.port.onmessage=event=>receive(event.data)
          node.onprocessorerror=this.interrupt
        }catch{
          // Older WebKit versions and some embedded browsers only support
          // the legacy audio callback. Use exactly the same feature extraction.
        }
      }
      if(this.closed) return
      if(!this.processor){
        if(!context.createScriptProcessor) return this.fail('unsupported')
        const frames=new SoundFrames(context.sampleRate,receive)
        const node=this.processor=context.createScriptProcessor(2048,1,1)
        let nextTime=null
        node.onaudioprocess=e=>{
          if(this.closed) return
          e.outputBuffer?.getChannelData(0).fill(0)
          if(nextTime!==null && e.playbackTime-nextTime>.12) return this.interrupt()
          nextTime=e.playbackTime+e.inputBuffer.length/context.sampleRate
          frames.push(e.inputBuffer.getChannelData(0))
        }
      }
      track.onmute=this.interrupt
      context.onstatechange=()=>{
        if(context.state!=='running') this.interrupt()
      }
      this.source.connect(this.processor)
      // Both processors output silence. Connecting to the destination keeps
      // processing alive on mobile without monitoring microphone audio.
      this.processor.connect(context.destination)
    }catch(err){this.fail(micError(err))}
  }
  close(){
    if(this.closed) return
    this.closed=true
    release(this.stream)
    if(this.processor?.port){
      this.processor.port.onmessage=null
      this.processor.onprocessorerror=null
      this.processor.port.close()
    }else if(this.processor) this.processor.onaudioprocess=null
    this.source?.disconnect()
    this.processor?.disconnect()
    if(this.context){
      this.context.onstatechange=null
      this.context.close().catch(()=>{})
    }
    this.stream=this.processor=this.source=this.context=null
  }
}
