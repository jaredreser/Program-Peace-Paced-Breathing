import { SoundFrames } from './breath-signal.js'

class BreathMeter extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frames=new SoundFrames(sampleRate,frame=>this.port.postMessage(frame))
  }
  process(inputs){
    const mono=inputs[0]?.[0]
    if(mono) this.frames.push(mono)
    // Leave the output buffer silent so the microphone is never played back.
    return true
  }
}
registerProcessor('breath-meter',BreathMeter)
