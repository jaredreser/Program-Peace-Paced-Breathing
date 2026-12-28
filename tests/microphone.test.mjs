import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Microphone, micSupport, micError} from '../dist/microphone.js'

// Model the boundaries of the browser audio APIs. These tests never request
// a device microphone and never depend on a browser permission setting.
function browser(t){
  const original={}
  const state={frames:[],errors:[],requests:0,ended:0,closed:0}
  const stream={getAudioTracks:()=>[track],getTracks:()=>[track]}
  const track={readyState:'live',stop(){this.readyState='ended';state.ended++}}
  class Context{
    constructor(){this.sampleRate=48000;this.state='running';this.destination={};state.context=this}
    async resume(){}
    createMediaStreamSource(s){
      assert.equal(s,stream)
      return {connect:n=>assert.equal(n,state.node),disconnect:()=>{}}
    }
    createScriptProcessor(){
      return state.node={disconnect:()=>{},connect:target=>assert.equal(target,this.destination)}
    }
    async close(){state.closed++;this.state='closed'}
  }
  const win={AudioContext:Context,isSecureContext:true}
  const nav={mediaDevices:{
    async getUserMedia(constraints){
      state.constraints=constraints
      state.requests++
      return stream
    }
  }}
  const doc={}
  function replace(name,value){
    original[name]=Object.getOwnPropertyDescriptor(globalThis,name)
    Object.defineProperty(globalThis,name,{configurable:true,value})
  }
  replace('window',win)
  replace('document',doc)
  replace('navigator',nav)
  t.after(()=>{
    for(const [name,desc] of Object.entries(original)){
      if(desc) Object.defineProperty(globalThis,name,desc)
      else delete globalThis[name]
    }
  })
  const mic=new Microphone(f=>state.frames.push(f),reason=>state.errors.push(reason))
  return {state,win,nav,doc,mic,stream,track,replace}
}

test('insecure or restricted contexts do not prompt for the microphone',async t=>{
  const {win,doc,nav,mic,state}=browser(t)
  win.isSecureContext=false
  assert.equal(micSupport(),'insecure')
  win.isSecureContext=true
  doc.featurePolicy={allowsFeature:name=>name!=='microphone'}
  assert.equal(micSupport(),'blocked')
  await mic.open()
  assert.deepEqual(state.errors,['blocked'])
  assert.equal(state.requests,0)
  delete doc.featurePolicy
  delete nav.mediaDevices
  assert.equal(micSupport(),'unsupported')
})
test('permission failure closes audio and provides a recoverable reason',async t=>{
  const {nav,mic,state}=browser(t)
  nav.mediaDevices.getUserMedia=async()=>{throw new DOMException('Access denied','NotAllowedError')}
  await mic.open()
  assert.deepEqual(state.errors,['denied'])
  assert.equal(state.closed,1)
  assert.equal(micError({name:'NotReadableError'}),'busy')
  assert.equal(micError({name:'NotFoundError'}),'missing')
})
test('a permission granted after cancellation releases the newly arrived track',async t=>{
  const {nav,mic,state,stream}=browser(t)
  let authorize
  nav.mediaDevices.getUserMedia=()=>new Promise(done=>authorize=done)
  const pending=mic.open()
  mic.close()
  authorize(stream)
  await pending
  assert.equal(state.ended,1)
  assert.equal(state.closed,1)
  assert.deepEqual(state.errors,[])
  assert.equal(state.node,undefined)
})
test('legacy capture emits features only, requests audio only and stops on input loss',async t=>{
  const {state,track,mic}=browser(t)
  await mic.open()
  assert.equal(state.requests,1)
  assert.equal(state.constraints.video,false)
  assert.equal(state.constraints.audio.noiseSuppression,false)
  const samples=new Float32Array(2048).fill(.002)
  const audio=state.node.onaudioprocess
  audio({inputBuffer:{length:samples.length,getChannelData:()=>samples},playbackTime:.1})
  assert.equal(state.frames.length,1)
  assert.equal(state.frames[0].bands.length,13)
  assert(!('samples' in state.frames[0]))
  track.onended()
  mic.close()
  assert.deepEqual(state.errors,['interrupted'])
  assert.equal(state.ended,1)
  assert.equal(state.closed,1)
  assert.equal(state.node.onaudioprocess,null)
  audio({})
  assert.equal(state.frames.length,1)
})
test('modern worklet sends only derived levels, outputs silence and stops on mute',async t=>{
  const {win,replace,mic,state,track}=browser(t)
  let Processor
  replace('AudioWorkletProcessor',class{
    constructor(){this.port={postMessage:data=>state.node.port.onmessage({data})}}
  })
  replace('sampleRate',48000)
  replace('registerProcessor',(name,constructor)=>{
    assert.equal(name,'breath-meter')
    Processor=constructor
  })
  win.AudioContext.prototype.audioWorklet={addModule:url=>import(url)}
  win.AudioWorkletNode=class {
    constructor(ctx,name){
      assert.equal(name,'breath-meter')
      this.port={close:()=>state.portClosed=true}
      this.instance=new Processor()
      state.node=this
    }
    connect(){}
    disconnect(){}
  }
  await mic.open()
  const output=new Float32Array(128)
  const input=new Float32Array(128).fill(.1)
  for(let i=0;i<30;i++) state.node.instance.process([[input]],[[output]])
  assert.equal(state.frames.length,2)
  assert(output.every(x=>x===0))
  assert.equal(state.frames[0].bands.length,13)
  track.onmute()
  assert.equal(state.node.port.onmessage,null)
  assert(state.portClosed)
  assert.deepEqual(state.errors,['interrupted'])
  assert.equal(state.ended,1)
  assert.equal(state.closed,1)
})
test('leaving during worklet setup cannot reopen the microphone',async t=>{
  const {win,state,mic}=browser(t)
  let resolveModule
  const module=new Promise(ok=>resolveModule=ok)
  win.AudioContext.prototype.audioWorklet={addModule:()=>module}
  win.AudioWorkletNode=class{constructor(){state.created=true}}
  const opening=mic.open()
  await new Promise(ok=>setImmediate(ok))
  mic.close()
  resolveModule()
  await opening
  assert.equal(state.created,undefined)
  assert.equal(state.ended,1)
  assert.equal(state.closed,1)
  assert.deepEqual(state.errors,[])
})
