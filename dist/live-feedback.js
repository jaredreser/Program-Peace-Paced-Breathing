import {Microphone} from './microphone.js'
import {framesPerSecond as hz} from './breath-signal.js'
import {analyzeBreaths} from './breath-analysis.js'
import {icon} from './icons.js'
import {fmt} from './engine.js'

const span=30*hz
const limit=60*hz
const width=900
const ordinate=fill=>(55+40*Math.cos(Math.PI*fill)).toFixed(1)
const level=v=>Math.max(0,Math.min(1,(v+86)/62))

// Keep the guide's own position alongside each short sound measurement.
// The analyzer only sees sound. It cannot "find" the desired guide speed.
export class LiveWindow {
  constructor(){
    this.reset()
  }
  reset(){
    this.frames=[]
    this.guide=[]
    this.time=0
    this.turns=[]
    this.aligned=true
    this.stats=null
  }
  push(frame,fill){
    this.time++
    this.frames.push(frame)
    this.guide.push(fill)
    if(this.guide.length>span) this.guide.shift()
    if(this.frames.length>=10*hz && (this.time-10*hz)%(2*hz)===0) this.analyze()
    if(this.frames.length>=limit){
      // Start a new overlapping window on a detected inhale when possible.
      // Without that anchor, only shape-based detection can label phases.
      const start=this.time-this.frames.length
      const turn=this.turns.find(t=>t.start-start>=15*hz && t.start-start<=35*hz)
      this.frames.splice(0,turn?turn.start-start:20*hz)
      this.aligned=!!turn
    }
  }
  analyze(){
    const result=analyzeBreaths(this.frames)
    const origin=this.time-this.frames.length
    this.stats=null
    this.turns=[]
    if(result.error || result.irregular || result.stats.count<2 ||
       (!this.aligned && result.method!=='taper')) return
    const last=result.cycles.at(-1)
    const gap=this.frames.length/hz-(last.outStart+last.exhale)
    if(gap>Math.max(6,(result.stats.period||last.inhale+last.exhale)*1.6)) return
    this.stats=result.stats
    this.turns=result.cycles.map(c=>({
      start:origin+Math.round(c.start*hz),inhale:c.inhale*hz,
      out:origin+c.outStart*hz,exhale:c.exhale*hz
    }))
  }
  // Complete detected phases are redrawn as smooth arcs so both traces
  // show timing on the same scale. Leave undetected intervals blank.
  paths(){
    const x=t=>((t-this.time+span)*width/span).toFixed(1)
    const guide=this.guide.map((f,i)=>(i?'L':'M')+x(this.time-this.guide.length+i)+' '+ordinate(f)).join('')
    let estimate='',sound=''
    for(const t of this.turns){
      if(t.out+t.exhale<this.time-span) continue
      for(const [start,len,reverse] of [[t.start,t.inhale,false],[t.out,t.exhale,true]]){
        for(let j=0;j<=32;j++){
          const f=j/32
          estimate+=(j?'L':'M')+x(start+len*f)+' '+ordinate(reverse?1-f:f)
        }
      }
    }
    const start=Math.max(0,this.frames.length-span)
    for(let i=start;i<this.frames.length;i+=3){
      const height=(level(this.frames[i].level)*30).toFixed(1)
      sound+='M'+x(this.time-this.frames.length+i)+' 143v-'+height
    }
    return {guide,estimate,sound}
  }
}

const messages={
  denied:'Microphone permission is off. Your guided session continues.',
  missing:'No microphone was found. You can keep following the guide.',
  interrupted:'The microphone disconnected or stopped. Turn it on again when ready.',
  blocked:'Microphone access is blocked here. Try opening the app directly.',
  insecure:'Microphone access requires a secure page.',
  unsupported:'Live microphone input isn’t available in this browser.',
  busy:'The microphone may be in use by another app.',
  timeout:'Microphone off. The request or sound check timed out.'
}
const chart=`<div class="live-chart">
  <div class="live-key"><span>Guide</span><span>Estimated timing</span><span>Sound level</span></div>
  <svg viewBox="0 0 900 150" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 55H900 M0 108H900" stroke="#98cffc42" fill="none"/>
    <path class="live-target"/><path class="live-estimate"/><path class="live-sound"/>
  </svg><div class="live-axis"><span>30 s ago</span><span>15 s ago</span><span>Now</span></div>
</div>`
export function createLiveFeedback(root,{snapshot,onChange}){
  let mic=null, mode='off', buffer=null, guard=null, deadline=0, lastInput=0
  const find=selector=>root.querySelector(selector)
  const button=(key,label,style='secondary')=>`<button class="${style}" data-live="${key}">${label}</button>`
  function render(note=''){
    const on=!!mic
    root.classList.toggle('listening',on)
    root.innerHTML=`<div class="live-feedback-heading"><div>
      <h2>${icon('mic',22)} Live feedback <small>${on?mode==='asking'?'Requesting access':'Mic on':'Mic off'}</small></h2>
      <p class="muted" role="status">${note||'Compare the guide with estimated breath timing. Cues mute while listening. Audio stays on this device and nothing is saved.'}</p>
    </div>${on?button('off',mode==='asking'?'Cancel':'Turn off mic'):button('enable','Enable live mic')}</div>
    ${mode==='ready'?`<div class="live-start"><div class="listening-level" aria-hidden="true"><i></i></div>${button('align','Start on inhale','primary')}</div>`:''}
    ${mode==='live'?`${chart}<p class="live-numbers" role="status"></p>
      <div class="live-caution"><p class="muted">The curve follows completed sounds, so it trails the guide. Loudness can’t measure lung volume. Estimates can miss or reverse phases.</p>
      ${button('align','Restart on inhale','link')}</div>`:''}`
  }
  function stop(note=''){
    clearInterval(guard)
    const wasOpen=!!mic
    mic?.close()
    mic=null
    buffer=null
    mode='off'
    if(!root.hidden) render(note)
    if(wasOpen) onChange(false)
  }
  function paint(){
    if(document.documentElement.dataset.motion==='on'){
      const paths=buffer.paths()
      for(const [key,cls] of [['guide','target'],['estimate','estimate'],['sound','sound']]){
        find('.live-'+cls).setAttribute('d',paths[key])
      }
    }
    const stats=buffer.stats
    const next=stats?`Estimated · ${fmt(stats.inhale)} s in · ${fmt(stats.exhale)} s out${stats.rate?' · '+fmt(stats.rate)+' breaths/min':''}`:
      buffer.time<10*hz?'Listening for complete breaths…':'Waiting for a clearer pattern. Keep breathing naturally.'
    if(find('.live-numbers').textContent!==next) find('.live-numbers').textContent=next
  }
  function onFrame(frame){
    const state=snapshot()
    if(!mic || mic.closed) return
    if(!state || state.complete || document.hidden) return stop()
    lastInput=performance.now()
    if(mode==='asking'){
      mode='ready'
      deadline=lastInput+45000
      render('Place the microphone near your mouth or nose. Tap as you breathe in. Sound cues are muted.')
    }
    if(mode==='ready'){
      find('.listening-level i').style.transform='scaleX('+level(frame.level)+')'
    }else if(mode==='live'){
      buffer.push(frame,state.fill)
      if(buffer.time%3===0 || buffer.time%hz===0) paint()
    }
  }
  function enable(){
    if(mic || document.hidden || !snapshot()) return
    mode='asking'
    mic=new Microphone(onFrame,reason=>stop(messages[reason]||messages.interrupted))
    onChange(true)
    render('Check the microphone permission prompt. You can cancel at any time.')
    deadline=performance.now()+45000
    guard=setInterval(()=>{
      if(document.hidden || !snapshot()) return stop()
      const now=performance.now()
      if(mode!=='live' && now>=deadline) return stop(messages.timeout)
      if(mode!=='asking' && now-lastInput>2500) stop(messages.interrupted)
    },300)
    mic.open()
  }
  root.addEventListener('click',event=>{
    const key=event.target.closest('button')?.dataset.live
    if(key==='enable') enable()
    if(key==='off') stop()
    if(key==='align' && (mode==='ready'||mode==='live')){
      mode='live'
      buffer=new LiveWindow()
      render('Sound cues are muted. Your live readings stay out of Progress.')
      paint()
    }
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden && mic) stop()})
  window.addEventListener('pagehide',()=>stop())
  return {
    stop,
    get active(){return !!mic},
    show(visible){
      root.hidden=!visible
      if(!visible){stop();root.replaceChildren()}
      else if(!mic) render()
    }
  }
}
