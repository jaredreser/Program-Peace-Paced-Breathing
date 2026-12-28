import { defaults, preferences, presets, labels, fmt, clock, durationLabel, patternMs, totalMs, rate, Session, validTimes, stats, localDay } from './engine.js'
import { createGuide } from './guide.js'
import { drawing } from './illustrations.js'
import { cue, silence, unlock } from './sound.js'
import { exercises } from './exercises.js'
import { icon, hydrateIcons } from './icons.js'
import { createSampler } from './sampler.js'
import { balanceView, combine, comparison, ratio, readSamples, sampleMethod, sessionSummary, naturalSample, rateOf } from './balance.js'
import { assessmentIntro, assessmentBanner, makePair, storePair, pairedSamples, removeSample, hasPair, comparisonTable, practiceChoices } from './assessment.js'
import { profileData, paceDialog } from './practice.js'
import { renderTrends } from './trends.js'
import { coachCard, comfortPrompt, nextPace, planDescription, responseName } from './coach.js'
import { challengeState, challengeLink, challengeView, checkIn } from './challenge.js'
import { createLiveFeedback } from './live-feedback.js'

const $ = id=>document.getElementById(id)
const el = (id, html)=>$(id).innerHTML = html
const show = (id, visible=true)=>$(id).hidden = !visible
function print(id, value){
  const target = $(id)
  if(target && target.textContent !== String(value)) target.textContent = value
}
const format = n=>n.toLocaleString('en-US')
const repeatCount = n=>format(n)+' cycle'+(n===1?'':'s')
const dayCount = n=>format(n)+' day'+(n===1?'':'s')
const byId = id=>exercises.find(e=>e.id === id)
const root=document.documentElement
const compact = matchMedia('(prefers-reduced-motion: reduce)')
let notification
function toast(message){
  clearTimeout(notification)
  print('toast',message)
  show('toast')
  notification=setTimeout(()=>show('toast',false),4000)
}
function read(key, fallback){
  try {return JSON.parse(localStorage.getItem('pp.v1.'+key)) ?? fallback}
  catch {return fallback}
}
function save(key, value){
  try {localStorage.setItem('pp.v1.'+key, JSON.stringify(value));return true}
  catch {toast('Browser storage is unavailable. Changes will only last until you reload.')}
}
const loadProfile=()=>profileData(read('profile',null),navigator.language==='en-US'?'us':'metric')
let profile=loadProfile()
const isYoung=()=>profile.age==='young'
const getSamples=()=>readSamples(read('samples',[]))
function saveSample(row){
  const updated=readSamples([row,...getSamples().filter(s=>s.end!==row.end)])
  return updated.some(s=>s.end===row.end) && save('samples',updated)
}
function getSessions(fallback=[]){
  const data=read('sessions',fallback)
  if(!Array.isArray(data)) return fallback
  return data.filter(r=>r && Number.isSafeInteger(r.end) && Number.isFinite(r.ms) && r.ms>=0 &&
    Number.isSafeInteger(r.breaths) && r.breaths>=0 && r.breaths<=60000 && validTimes(r.times) &&
    (r.initialTimes===undefined || validTimes(r.initialTimes)) &&
    (r.exercise===null || byId(r.exercise)) && typeof r.date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date))
}
let config=read('setup', structuredClone(defaults))
if(!validTimes(config.times)||!Number.isInteger(config.preset)||!presets[config.preset]||
   !Number.isInteger(config.duration)||config.duration<1||config.duration>10800||
   (config.cycles!==null&&(!Number.isInteger(config.cycles)||config.cycles<1||config.cycles>500))) config=structuredClone(defaults)
const prefs={...preferences,...read('preferences',{})}
// The first release stored 'Circle'. Keep a chosen Bar, migrate all other defaults to Wave.
if(prefs.style!=='Bar') prefs.style='Wave'
if(!Number.isFinite(prefs.volume)) prefs.volume=preferences.volume
let records=getSessions()
let metrics=stats(records)
let session=null, screen=''
let assessment=null
let interval, frame, lastCue, lock, modalAction, filter='All', historyCount=8
const dialog=$('dialog')
dialog.addEventListener('close',()=>{
  if(!dialog.open && dialog.querySelector('#paceForm')){
    dialog.replaceChildren()
    modalAction=null
  }
})
const scene=$('scene')
hydrateIcons()
const pacer=createGuide(scene)
const live=createLiveFeedback($('liveFeedback'),{
  snapshot:()=>session && !session.paused && screen==='breathe' && !focusActive?session.snapshot(performance.now()):null,
  onChange:enabled=>{if(enabled) silence();useSettings()}
})

function selectGuide(style){
  prefs.style=style
  useSettings()
  save('preferences',prefs)
}
$('waveMode').onclick=()=>selectGuide('Wave')
$('barMode').onclick=()=>selectGuide('Bar')

function modal(title, body, action, className=''){
  // The exact-time editor belongs inside the full-screen element. Other
  // dialogs must stay visible even when the Breathe page is hidden.
  const parent = focusActive ? workspace : document.body
  if(dialog.parentElement!==parent) parent.append(dialog)
  modalAction=action
  dialog.className=className
  dialog.innerHTML=`<div class="heading"><h2 id="dialogTitle">${title}</h2><button class="circle dismiss" data-action="dismiss" aria-label="Close">${icon('close',23)}</button></div>${body}`
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
  dialog.querySelector('[autofocus]')?.focus()
}
dialog.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]')
  if(b){
    if(b.dataset.action==='dismiss') dialog.close()
    else modalAction?.(b.dataset.action,b)
  }else if(e.target===dialog){
    const r=dialog.getBoundingClientRect()
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close()
  }
})
const button=(action, label, style='primary')=>`<button type="button" class="${style}" data-action="${action}">${label}</button>`
const formButtons=label=>`<div class="actions">${button('dismiss','Cancel','secondary')}${button('submit',label)}</div>`
const hint=text=>`<p class="muted">${text}</p>`
const patternLabel=times=>times.map(fmt).join(' / ')
const paintRange=r=>r.style.setProperty('--pct',100*(r.value-r.min)/(r.max-r.min)+'%')
function useSettings(){
  root.dataset.theme=prefs.theme
  root.dataset.motion=prefs.motion && !compact.matches ? 'on':'off'
  root.dataset.style=prefs.style
  $('waveMode').setAttribute('aria-pressed',prefs.style==='Wave')
  $('barMode').setAttribute('aria-pressed',prefs.style==='Bar')
  pacer.update(session?.times||config.times,session?.snapshot(performance.now()).cursor??null)
  const label=live.active?'Turn off live microphone':'Sound '+(prefs.sound?'on':'off')
  el('sound',icon(live.active?'mic':prefs.sound?'volume':'mute',20)+'<span class="sr">'+label+'</span>')
  $('sound').classList.toggle('mic-active',live.active)
  $('sound').title=label
  $('sound').setAttribute('aria-pressed',live.active || prefs.sound)
  $('sound').setAttribute('aria-label',label)
  if(!prefs.sound) silence()
}
compact.onchange=useSettings
function soundButton(){
  if(live.active) return live.stop()
  prefs.sound=!prefs.sound
  useSettings()
  if(prefs.sound){
    unlock()
    if(!session?.paused) cue(session?.snapshot(performance.now()).index??0,prefs)
  }
  save('preferences',prefs)
}
$('sound').onclick=soundButton
const controls=labels.map((label,i)=>{
  const div=document.createElement('div')
  div.className='timing'
  const minimum=i%2?0:1
  const name=label.toLowerCase()
  div.innerHTML=`<label for="time${i}">${label}</label>
    <input type="range" id="time${i}" min="${minimum}" max="20" step="0.1">
    <div class="time-value">
      <button class="nudge" aria-label="Decrease ${name} by half a second" title="Decrease by 0.5 s">${icon('minus',16)}</button>
      <button class="readout" aria-haspopup="dialog" title="Edit ${name} time"></button>
      <button class="nudge" aria-label="Increase ${name} by half a second" title="Increase by 0.5 s">${icon('plus',16)}</button>
    </div>`
  const r=div.querySelector('input'), b=div.querySelector('.readout')
  const [less,more]=div.querySelectorAll('.nudge')
  $('timings').append(div)
  r.oninput=()=>adjust(i,+r.value)
  b.onclick=()=>timeEditor(i)
  const step=delta=>adjust(i,Math.min(60,Math.max(minimum,Math.round((+r.value+delta)*10)/10)))
  less.onclick=()=>step(-.5)
  more.onclick=()=>step(.5)
  return {div,r,b,less,more}
})

function paintTimings(times){
  const input=times[0],output=times[2]
  const status=document.querySelector(session?'#liveBalance':'#setupBalance .pace-readout')
  status.innerHTML=`<span>In : out <b>${ratio(input,output)}</b></span><small>${comparison(input,output)}</small>`
  controls.forEach(({r,b,less,more},i)=>{
    const value=times[i]
    // Don't shrink the scale under the pointer during a drag from a long interval.
    if(value>+r.max || !r.matches(':active')) r.max=Math.max(20,Math.ceil(value/10)*10)
    r.value=value
    r.setAttribute('aria-valuetext',value+' seconds')
    paintRange(r)
    b.innerHTML=fmt(value)+'<span>s</span>'
    b.setAttribute('aria-label',labels[i]+', '+value+' seconds. Edit')
    less.disabled=value<=Number(r.min)
    more.disabled=value>=60
  })
}
function adjust(i,value){
  if(session){
    const next=[...session.times]
    next[i]=value
    retime(next)
  } else {
    config.times[i]=value
    config.preset=presets.length-1
    reflect()
  }
}
function paintLivePace(){
  paintTimings(session.times)
  print('liveName',session.exercise?.name || (session.originalPace?session.name:'Custom pace'))
  print('liveRate',rate(session.times)+' breaths/min')
  $('restorePace').disabled=session.originalPace
}
function retime(times){
  const now=performance.now()
  if(session.elapsed(now)>=session.total) return finish(true)
  const state=session.retime(times,now)
  // A standalone practice remembers its latest pace. Exercises have their own
  // temporary pattern so an exercise never replaces the user's normal setup.
  if(!session.exercise && assessment?.stage!=='practice'){
    config.times=[...session.times]
    config.preset=session.originalPace?session.initialPreset:presets.length-1
    save('setup',config)
  }
  if(state.complete) return finish(true)
  paintLivePace()
  drawSession(state)
}
function reflect(){
  const total = totalMs(config)
  print('patternName',presets[config.preset][0])
  paintTimings(config.times)
  pacer.update(config.times)
  print('timer',clock(total/1000))
  print('phase','Ready')
  print('announce','')
  print('durationLabel',config.cycles ? 'Cycles' : 'Duration')
  print('durationMode',config.cycles ? 'Set time' : 'Set cycles')
  const choices=config.cycles ? [5,10,20,30] : [60,180,300,600]
  const chosen=config.cycles || config.duration
  const extra=!choices.includes(chosen)
  el('durations',choices.map(t=>`<button class="choice" data-length="${t}" aria-pressed="${t===chosen}">${config.cycles?t:(t/60)+' min'}</button>`).join('')+
    `<button class="choice custom" title="Custom duration or cycles" aria-label="Custom duration or cycles" data-length="edit" aria-pressed="${extra}">${extra ? (config.cycles||clock(chosen)) : icon('dots',19)}</button>`)
  const count = Math.floor(total/patternMs(config.times))
  print('rate',rate(config.times)+' breaths/min')
  print('cycles', count===0 ? 'Partial cycle' : repeatCount(count))
  $('cycles').title='Full cycles in this session'
  paintCoach()
  save('setup',config)
}
$('reset').onclick=()=>{config=structuredClone(defaults);reflect();toast('Easy Pace restored to 5 minutes.')}
$('pattern').onclick=()=>{
  modal('Breathing pattern',`<p class="muted">Seconds per phase, in order of inhale, hold, exhale and hold. Choose a pace that feels comfortable.</p>
  <div class="patterns">${presets.map(([name,times,note],i)=>`<button data-action="${i}" aria-pressed="${config.preset===i}"><span><strong>${name}</strong>${times?`<b>${patternLabel(times)}</b>`:''}<small>${note}</small></span>${i===config.preset?icon('check'):''}</button>`).join('')}</div>`,key=>{
    config.preset=Number(key)
    if(presets[config.preset][1]) config.times=[...presets[config.preset][1]]
    dialog.close()
    reflect()
  })
}
function timeEditor(i){
  const min=i%2?0:1
  modal(labels[i]+' time',hint('Choose '+min+' to 60 seconds. Use the buttons for tenths of a second.')+
    (session?'<div class="editing-now"><span>Current phase</span><b id="editPhase"></b></div>':'')+
    `<form id="exact"><div class="stepper">${button('minus',icon('minus')+'<span class="sr">Decrease by 0.1 seconds</span>','secondary')}<input aria-label="Seconds" id="seconds" type="number" min="${min}" step="0.1" max="60" value="${(session?.times||config.times)[i]}" inputmode="decimal" required autofocus>${button('plus',icon('plus')+'<span class="sr">Increase by 0.1 seconds</span>','secondary')}</div>
    ${formButtons('Apply')}</form>`,key=>{
    if(key==='submit') $('exact').requestSubmit()
    else if(key==='plus') $('seconds').stepUp()
    else $('seconds').stepDown()
  })
  $('exact').onsubmit=e=>{
    e.preventDefault()
    const seconds=+$('seconds').value
    dialog.close()
    adjust(i,seconds)
  }
  if(session) {
    const state=session.snapshot(performance.now())
    print('editPhase',session.paused?'Paused':state.label+' · '+state.remaining+'s')
  }
  $('seconds').select()
}
function lengthEditor(cycles){
  const total=totalMs(config)
  const seconds=Math.max(1,Math.min(10800,Math.round(total/1000)))
  const count=Math.max(1,Math.min(500,Math.round(total/patternMs(config.times))))
  modal('Session length',`
    <div class="choices editor">${button('time','Time','choice')}${button('cycles','Cycles','choice')}</div>
    <form id="exact">
    ${cycles?`<label>Number of cycles<input id="num" type="number" inputmode="numeric" min="1" max="500" value="${count}" required autofocus></label>`:
    `<div class="row"><label>Minutes<input id="minutes" type="number" inputmode="numeric" min="0" max="180" value="${Math.floor(seconds/60)}" required autofocus></label><label>Seconds<input id="secs" type="number" inputmode="numeric" min="0" max="59" value="${seconds%60}" required></label></div>`}
    <p id="detail" class="muted"></p>${formButtons('Apply')}</form>`,key=>{
      if(key==='submit') $('exact').requestSubmit()
      else lengthEditor(key==='cycles')
    })
  dialog.querySelector('[data-action="'+(cycles?'cycles':'time')+'"]').setAttribute('aria-pressed','true')
  function update(){
    const t=cycles ? +$('num').value*patternMs(config.times)/1000 : +$('minutes').value*60 + +$('secs').value
    const valid = cycles ? $('num').checkValidity() : t>=1 && t<=10800
    const n=Math.floor(t*1000/patternMs(config.times))
    print('detail',valid ? (cycles ? 'Session time · '+clock(t) : repeatCount(n)+' at this pace') : (cycles?'Choose 1 to 500 cycles.':'Choose 1 second to 180 minutes.'))
    dialog.querySelector('[data-action="submit"]').disabled=!valid
  }
  $('exact').oninput=update
  $('exact').onsubmit=e=>{
    e.preventDefault()
    if(cycles) config.cycles=+$('num').value
    else {config.cycles=null;config.duration=+$('minutes').value*60 + +$('secs').value}
    dialog.close()
    reflect()
  }
  update()
}
$('durationMode').onclick=()=>lengthEditor(!config.cycles)
$('durations').onclick=e=>{
  const b=e.target.closest('[data-length]')
  if(!b) return
  const value=b.dataset.length
  if(value==='edit') return lengthEditor(!!config.cycles)
  config[config.cycles?'cycles':'duration']=+value
  reflect()
  $('durations').querySelector('[aria-pressed=true]').focus({preventScroll:true})
}

// Full screen keeps its pace panel in the same full-screen element as the guide.
const workspace=$('workspace')
function revealPace(open){
  workspace.classList.toggle('pace-open',open)
  $('paceToggle').setAttribute('aria-expanded',open)
  $('paceToggle').title=open?'Hide pace controls':'Adjust pace'
  $('paceToggle').setAttribute('aria-label',$('paceToggle').title)
  if(!open) workspace.scrollTop=0
}
$('paceToggle').onclick=()=>revealPace(!workspace.classList.contains('pace-open'))
let focusActive=false
function focusMode(enable){
  if(enable && live.active) live.stop()
  focusActive=enable
  revealPace(false)
  workspace.classList.toggle('focus-mode',enable)
  scene.classList.toggle('focused',enable)
  if(enable){
    if(document.fullscreenEnabled && !document.fullscreenElement) workspace.requestFullscreen().catch(()=>{})
  }else if(document.fullscreenElement===workspace) document.exitFullscreen().catch(()=>{})
  el('expand',icon(enable?'shrink':'expand',21))
  $('expand').title=enable?'Exit full screen':'Full screen'
  $('expand').setAttribute('aria-label',$('expand').title)
  $('start').focus({preventScroll:true})
}
$('expand').onclick=()=>focusMode(!focusActive)
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement && focusActive) focusMode(false)})
document.addEventListener('keydown',e=>{
  if(dialog.open) return
  if(e.key==='Escape' && focusActive) focusMode(false)
  if(e.code==='Space' && e.target===document.body && screen==='breathe'){
    e.preventDefault()
    play()
  }
})
async function wake(){
  if(!prefs.wake||!session||session.paused||document.hidden){
    if(lock) await lock.release().catch(()=>{})
    lock=null
  }else if(!lock && navigator.wakeLock){
    try{
      const result=await navigator.wakeLock.request('screen')
      if(!session||session.paused||!prefs.wake||document.hidden) {result.release();return}
      lock=result
      result.onrelease=()=>{if(lock===result) lock=null}
    }catch{}
  }
}
function tick(){
  if(!session || session.paused) return
  const state=session.snapshot(performance.now())
  if(state.complete) return finish(true)
  drawSession(state)
}
function drawSession({elapsed,cursor,index,breaths,remaining,label,progress}){
  const key=breaths*4+index
  if(!session.paused && lastCue!==key){
    lastCue=key
    if(!live.active) cue(index,prefs)
  }
  const active=controls[index].div
  if(!active.classList.contains('now')){
    controls.forEach(({div})=>div.classList.toggle('now',div===active))
  }
  pacer.update(session.times,cursor)
  const rest=clock((session.total-elapsed)/1000)
  const paused=session.paused
  print('timer',paused?'Paused':label.includes('hold')?'Hold':label)
  print('announce',paused?'Paused':label)
  print('phase',paused?rest:remaining+'s')
  print('miniPhase',paused?'Paused':label+' · '+remaining+'s')
  print('miniTimer',rest)
  print('focusClock',rest+' left')
  print('sessionRemaining',rest)
  print('sessionCount',breaths)
  $('timeBar').style.transform='scaleX('+progress+')'
  const exercise=session.exercise
  if(exercise) print('practiceTip',exercise.steps[Math.min(exercise.steps.length-1,Math.floor(progress*exercise.steps.length))])
  if(dialog.open && $('editPhase')) print('editPhase',paused?'Paused':label+' · '+remaining+'s')
}
function animate(){
  if(!session||session.paused) return
  tick()
  if(session && !session.paused) frame=requestAnimationFrame(animate)
}
function sessionControls(){
  const paused=session.paused
  live.show(!paused && !isYoung())
  el('start',icon(paused?'play':'pause',21)+(paused?'Resume':'Pause'))
  el('miniPause',icon(paused?'play':'pause'))
  $('miniPause').setAttribute('aria-label',paused?'Resume session':'Pause session')
  scene.classList.toggle('paused',paused)
  wake()
  clearInterval(interval)
  cancelAnimationFrame(frame)
  if(paused){
    silence()
    drawSession(session.snapshot(performance.now()))
  }else{
    interval=setInterval(()=>{ if(document.hidden) tick() },240)
    animate()
  }
}
function flow(exercise){
  return `${assessment?.stage==='practice'?'<p class="coach-kicker">Before &amp; after · Step 2 of 3</p>':''}
    <div class="heading live-title${exercise?' has-exercise':''}">
      <h2><span id="liveName"></span>${exercise?'':`<span class="title-size" aria-hidden="true">${session.name}</span>`}</h2>
      <button class="link" id="restorePace" title="Restore the starting pace" aria-label="Restore pace">${icon('reset',16)}<span>Restore pace</span></button>
    </div>
    <div class="live-stats">
      <div>Time left<strong id="sessionRemaining"></strong></div>
      <div>Breaths<strong><span id="sessionCount"></span>${session.cycles ? `<small> / ${session.cycles}</small>`:''}</strong></div>
    </div>
    <div class="track"><div id="timeBar"></div></div>
    <div class="heading pace-heading"><span id="paceHeading">Adjust pace</span><span id="liveRate"></span></div>
    <div id="liveBalance" class="pace-readout"></div>
    <div id="paceFoot">
      ${exercise?`<div class="tip"><div class="badge">${icon(exercise.icon)} Practice cue</div><p id="practiceTip"></p></div>`:
        `<p class="muted">Tap − or + for 0.5 s, or tap a time for finer changes. Set a hold to 0 to skip it. Stop if you feel dizzy.</p>`}
    </div>`
}
function start(exercise=null, useConfig=config){
  if(session) return
  if(!exercise && assessment?.stage==='retry') return assessmentAction('retry')
  if(assessment && assessment.stage!=='practice'){
    return endAssessment(()=>start(exercise,useConfig))
  }
  setNatural(false)
  unlock()
  const setup=exercise ? {...useConfig,duration:exercise.minutes*60,cycles:null} : useConfig
  session=new Session(setup,performance.now(),exercise)
  practiceExtras()
  lastCue=null
  show('setup',false)
  show('activeInfo')
  show('stop')
  scene.classList.add('live')
  el('activeInfo',flow(exercise))
  $('liveBalance').before($('timings'))
  $('restorePace').onclick=()=>retime(session.initialTimes)
  paintLivePace()
  sessionControls()
  if(screen!=='breathe') location.hash='breathe'
  if(!focusActive && scene.getBoundingClientRect().top<0) window.scrollTo(0,0)
}
function play(){
  if(!session) return start()
  const now=performance.now()
  if(session.elapsed(now)>=session.total) return finish(true)
  if(session.paused){
    unlock()
    session.resume(now)
  }else session.pause(now)
  sessionControls()
}
$('start').onclick=$('miniPause').onclick=play
$('stop').onclick=()=>{
  if(!session) return
  if(focusActive) focusMode(false)
  if(!session.paused) play()
  if(!session) return
  const {elapsed:t,breaths}=session.snapshot(performance.now())
  modal('End this session?',hint('You’ve practiced for '+clock(Math.floor(t/1000))+' and finished '+repeatCount(breaths)+'.')+
    `<div class="actions">${button('resume','Resume','secondary')}${t>=1000?button('save','End & save'):button('discard','End session')}</div>${t>=1000?button('discard','Discard session','text-button'):''}`,key=>{
    dialog.close()
    if(key==='resume') play()
    else finish(false,key==='discard')
  })
}
function finish(complete, discard=false){
  live.show(false)
  const record=session.record(performance.now(),new Date())
  const name=session.exercise?.name||(record.initialTimes?'Custom pace':record.name)
  const assessing=assessment?.stage==='practice'
  if(assessing){
    assessment.stage=discard?'retry':'after'
    assessment.practiceMs=record.ms
  }
  clearInterval(interval)
  cancelAnimationFrame(frame)
  session=null
  wake()
  if(focusActive) focusMode(false)
  if(dialog.open) dialog.close()
  scene.classList.remove('live','paused')
  show('setup')
  show('activeInfo',false)
  show('mini',false)
  show('stop',false)
  $('setupBalance').before($('timings'))
  controls.forEach(({div})=>div.classList.remove('now'))
  el('activeInfo','')
  el('start',icon('play',22)+'Start session')
  reflect()
  if(isYoung()) setNatural(true)
  if(discard) {silence();refresh();toast('Session discarded.');return}
  if(complete) cue(4,prefs)
  const before=metrics.level
  const priorDay=currentChallenge()?.count
  records=[record,...getSessions(records)]
  const persisted=save('sessions',records)
  refresh()
  const gained=metrics.level>before
  const guided=sessionSummary(record)
  const challenge=currentChallenge()
  modal(complete?'Session complete':persisted?'Practice saved':'Practice ended',`
    <div class="center reward">
      ${drawing('metronome')}
      <h3>${gained?'You reached level '+metrics.level+'!':name}</h3>
      <p class="muted">${durationLabel(record.ms/1000)} · ${record.breaths} ${record.breaths===1?'breath':'breaths'} · ${metrics.streak} day streak</p>
      ${challenge && challenge.count>priorDay?`<p class="day-credit">${icon('star',18)}Day ${challenge.count} of 30 complete${challenge.badge?' · '+challenge.badge+' badge':''}</p>`:''}
    </div>
    ${assessing?`<div class="after-invite"><h3>Now take your second sample</h3>${hint('Return to your natural rhythm. Use the same position and method as before. The microphone stays off until you enable it.')}</div>`:
       (guided?balanceView(guided,'Guide · Inhale to exhale'):'')+levelMeter()}
    ${persisted?'':hint('Storage is unavailable. Your progress will only last while this page is open.')}
    ${persisted && guided && !isYoung() && !record.exercise?comfortPrompt():''}
    <div class="actions">${assessing?button('done','Later','secondary')+button('after','Sample again'):button('history','View progress','secondary')+button('done','Done')}</div>`,key=>{
      dialog.close()
      if(key==='after') assessmentAction('resume')
      if(key==='history') location.hash='progress'
    })
  const feedback=dialog.querySelector('.comfort-check')
  if(feedback) feedback.onclick=e=>{
    const btn=e.target.closest('button[data-feel]')
    if(!btn) return
    const list=getSessions()
    const item=list.find(r=>r.end===record.end)
    const message=feedback.querySelector('.coach-note')
    if(!item){message.textContent='This session is no longer available.';return}
    if(item.feel===btn.dataset.feel) delete item.feel
    else item.feel=btn.dataset.feel
    if(!save('sessions',list)){message.textContent='Couldn’t save this choice in your browser.';return}
    records=list
    for(const b of feedback.querySelectorAll('button')) b.setAttribute('aria-pressed',b.dataset.feel===item.feel)
    const plan=nextPace(records)
    message.textContent=!item.feel?'Feedback removed.':!plan?'Choice saved.':
      plan.note+(plan.times?' '+planDescription(plan.times):'')
    refresh()
  }
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){
    tick()
    wake()
    refresh()
  }
})
window.addEventListener('storage',e=>{
  if(e.key==='pp.v1.challenge') refresh()
  if(e.key==='pp.v1.profile'||!e.key) updateProfile(loadProfile())
  if(e.key==='pp.v1.samples'||!e.key){
    sampler.refreshSaved()
    if(screen==='progress') progressPage()
  }
  if(e.key==='pp.v1.sessions'||!e.key){records=getSessions();refresh()}
})
window.addEventListener('pagehide',()=>{
  if(session&&!session.paused){session.pause(performance.now());sessionControls()}
})

// Progress is derived from the session log so deletions update every view.
function cards(numbers){
  const minutes=numbers.ms/60000
  return [['Sessions',format(numbers.sessions),'metronome'],['Minutes',minutes>0&&minutes<.1?'<0.1':fmt(minutes),'stopwatch'],['Breaths',format(numbers.breaths),'lungs']].map(([label,value,img])=>`
    <div class="card"><div><span>${label}</span><strong>${value}</strong></div>${drawing(img)}</div>`).join('')
}
function levelMeter(){
  const {level,base,goal,all}=metrics
  return `<div class="level"><div class="row"><b>${icon('star',19)} Level ${level}</b><span>${format(all.breaths)} / ${format(goal)} breaths</span></div>
    <div class="track"><div style="width:${100*(all.breaths-base)/(goal-base)}%"></div></div>
    <p>${format(goal-all.breaths)} more ${goal-all.breaths===1?'breath':'breaths'} to level ${level+1}</p></div>`
}
let toHistory=false
$('viewProgress').onclick=()=>{toHistory=true}
const sampler=createSampler($('sample'),times=>{
  if(session || !validTimes(times)) return
  config.times=times
  config.preset=presets.length-1
  reflect()
  location.hash='breathe'
  toast('Sample applied. Review your timings before starting.')
},{isYoung,findPace,getSamples,saveSample,currentAssessment:()=>assessment,assessmentAction})

function paintCoach(){
  const slot=$('coachSlot')
  if(!slot) return
  const plan=isYoung()?null:nextPace(records)
  slot.innerHTML=plan && plan.end!==read('coachDismissed',0)?coachCard(plan,config.times):''
  if(!$('applyCoach')) return
  $('applyCoach').onclick=()=>{
    config.times=[...plan.times]
    const preset=presets.findIndex(([,t])=>t && t.every((v,i)=>v===plan.times[i]))
    config.preset=preset<0?presets.length-1:preset
    reflect()
    $('pattern').focus()
    toast('Suggestion applied. Start when you’re ready.')
  }
  $('hideCoach').onclick=()=>{
    save('coachDismissed',plan.end)
    slot.replaceChildren()
  }
}
function practiceExtras(){
  show('assessmentStrip',!!assessment && !session)
  el('assessmentStrip',assessment && !session?assessmentBanner(assessment):'')
  show('practiceExtras',!session && !assessment)
  el('practiceExtras',!session && !assessment?'<div id="coachSlot"></div>'+assessmentIntro():'')
  paintCoach()
}
for(const key of ['assessmentStrip','practiceExtras']) $(key).onclick=event=>{
  const b=event.target.closest('[data-assess]')
  if(b) assessmentAction(b.dataset.assess)
}
function openSample(){
  practiceExtras()
  if(screen==='sample') sampler.restart(assessment?.seconds)
  else location.hash='sample'
}
function clearAssessment(){
  assessment=null
  if(!session) setNatural(isYoung())
  practiceExtras()
  if(screen==='sample') sampler.restart()
}
function endAssessment(next){
  modal('End assessment?',hint('This clears the open samples. Any comparisons or sessions already saved in Progress will stay there.')+
    `<div class="actions">${button('dismiss','Keep going','secondary')}${button('end','End assessment')}</div>`,()=>{
    dialog.close()
    clearAssessment()
    next?.()
  })
}
function assessmentAction(action,row,seconds=60){
  if(session) return
  if(action==='begin'){
    if(assessment) return
    assessment={stage:'before',seconds}
    openSample()
  }else if(action==='choose'||action==='retry'){
    const before=action==='retry'?assessment?.before:row
    if(!before) return
    const length=action==='retry'?assessment.seconds:seconds
    const {html,choices}=practiceChoices(before,config,isYoung())
    modal('Choose your practice',html,key=>{
      const untimed=key==='untimed'
      const pace=choices[dialog.querySelector('[name="assessPace"]:checked')?.value]
      const minutes=Number(dialog.querySelector('[name="assessLength"]:checked')?.value)
      if(!untimed && (!pace||![1,3,5].includes(minutes))) return
      dialog.close()
      assessment={stage:untimed?'untimed':'practice',seconds:length,before}
      if(untimed){
        setNatural(true)
        practiceExtras()
        location.hash='breathe'
      }else start(null,{times:pace[1],preset:pace[2],duration:minutes*60,cycles:null})
      window.scrollTo(0,0)
    })
  }else if(assessment){
    if(action==='exit') return endAssessment()
    if(action==='resume') return openSample()
    if(action==='untimedDone' && assessment.stage==='untimed'){
      assessment.stage='after'
      assessment.practiceMs=0
      return openSample()
    }
    if(assessment.stage!=='after') return
    const pair=makePair(assessment.before,row,assessment.practiceMs)
    if(!pair) return
    const rows=getSamples()
    if(action==='savePair'){
      const updated=storePair(rows,pair)
      if(hasPair(updated,pair) && save('samples',updated)){
        sampler.refreshSaved()
        toast('Comparison saved to Progress.')
      }else toast('Couldn’t save. Both samples are still open.')
    }else if(action==='done'||action==='view'){
      if(!hasPair(rows,pair)) return endAssessment()
      clearAssessment()
      if(action==='view'){
        comparisonFocus=pair.after.end
        location.hash='progress'
      }
    }
  }
}

function setNatural(active){
  if(active && focusActive) focusMode(false)
  show('natural',active)
  show('workspace',!active)
}
function updateProfile(data){
  const wasYoung=isYoung()
  profile=data
  if(session) live.show(!isYoung()&&!session.paused)
  if(!session) setNatural(isYoung())
  practiceExtras()
  if(wasYoung!==isYoung()) sampler.refreshReport()
}
function findPace(sample=null,editing=false){
  paceDialog({
    modal,dialog,profile,editing,inSession:!!session,
    sample:sample||getSamples().find(naturalSample),fromSample:!!sample,
    onSave(data){
      if(!save('profile',data)) return false
      updateProfile(data)
      return true
    },
    onClear(){
      modal('Clear practice profile?',hint('This removes your age group, comfort preference, gender, height and weight from this browser. Saved sessions and samples stay in Progress.')+
        `<div class="actions">${button('cancel','Cancel','secondary')}${button('clear','Clear profile','danger')}</div>`,key=>{
        if(key==='cancel') return findPace(sample,editing)
        try {localStorage.removeItem('pp.v1.profile')}
        catch {dialog.close();toast('Couldn’t clear the profile in this browser.');return}
        updateProfile(loadProfile())
        dialog.close()
        toast('Practice profile cleared.')
      })
    },
    onUse(times){
      if(session || !validTimes(times)) return
      config.times=[...times]
      const preset=presets.findIndex(([,t])=>t && t.every((v,i)=>v===times[i]))
      config.preset=preset<0?presets.length-1:preset
      dialog.close()
      setNatural(false)
      reflect()
      location.hash='breathe'
      toast('Pace applied. Review your timings before starting.')
    },
    onNatural(){
      if(session) return
      dialog.close()
      setNatural(true)
      location.hash='breathe'
      $('natural').querySelector('h1').focus({preventScroll:true})
    }
  })
}
el('flower',drawing('flower'))
el('bubbles',drawing('bubbles'))
$('findPace').onclick=()=>findPace()
$('naturalProfile').onclick=()=>findPace(null,true)
$('timedSetup').onclick=()=>{setNatural(false);$('pattern').focus()}
setNatural(isYoung())
const pages=['breathe','sample','progress','exercises','guide']
const currentChallenge=()=>challengeState(read('challenge',null),records)
let toChallenge=false
document.addEventListener('click',event=>{
  if(event.target.closest('[data-challenge-link]')) toChallenge=true
})
function refresh(){
  metrics=stats(records)
  practiceExtras()
  print('streakText',metrics.streak+' day streak')
  el('todayCards',cards(metrics.today))
  el('todayChallenge',challengeLink(currentChallenge()))
  if(screen==='exercises') exercisePage()
  if(screen==='sample') sampler.enter(!!session)
  if(screen==='progress') progressPage()
  if(screen==='guide') guidePage()
}
function navigate(){
  screen=pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'breathe'
  if(screen!=='breathe' && live.active) live.stop()
  if(screen!=='sample') sampler.leave()
  else if(!session) silence()
  if(dialog.open) dialog.close()
  pages.forEach(page=>show(page,page===screen))
  if(focusActive) focusMode(false)
  show('mini',!!session && screen!=='breathe')
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+screen) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  })
  refresh()
  if(screen==='exercises' && toChallenge) $('challenge').scrollIntoView({block:'start'})
  else if(screen==='progress' && comparisonFocus){
    const target=$('pair-'+comparisonFocus)
    if(target){target.open=true;target.scrollIntoView({block:'start'})}
    comparisonFocus=null
  }else if(screen==='progress' && toHistory) $('history').scrollIntoView({block:'start'})
  else window.scrollTo(0,0)
  toHistory=false
  toChallenge=false
}

function challengeAction(key){
  const state=currentChallenge()
  if(key==='today' && state && !session){
    if(isYoung()){
      setNatural(true)
      location.hash='breathe'
      return
    }
    return openExercise(state.exercise)
  }
  if(key==='leave'){
    return modal('Leave the challenge?',hint('Remove your challenge start date and untimed check-ins from this browser? Sessions, samples and exercise history will stay in Progress.')+
      `<div class="actions">${button('dismiss','Cancel','secondary')}${button('leave','Leave','danger')}</div>`,()=>{
      dialog.close()
      if(save('challenge',null)) refresh()
    })
  }
  const next=key==='join'&&!state?{start:localDay(new Date()),manual:[]}:
    key==='check'&&state&&!state.timed?checkIn(state):null
  if(!next) return
  if(!save('challenge',next)){toast('Couldn’t update the challenge in this browser.');return}
  refresh()
  const current=currentChallenge()
  if(current?.done && current.badge) toast(current.badge+' badge earned.')
  else if(key==='check') toast(current?.done?'Practice day saved.':'Check-in removed.')
}
function exercisePage(){
  const filters=['All',...new Set(exercises.map(e=>e.category))]
  const {completed}=metrics.all
  el('exercises',`
    <div class="page-title"><h1>Exercises</h1>${hint('Pair your breathing rhythm with a guided Program Peace practice.')}</div>
    ${challengeView(currentChallenge(),isYoung(),!!session)}
    <div class="filters" role="group" aria-label="Filter exercises">${filters.map((name,index)=>`<button class="choice" data-filter="${index}" aria-pressed="${name===filter}">${name}</button>`).join('')}</div>
    <div class="exercise-grid">${exercises.filter(e=>filter==='All'||e.category===filter).map(e=>`
      <button class="panel exercise" data-exercise="${e.id}">
        <span class="row"><span class="badge">${icon(e.icon,23)}${e.category}</span><span class="badge muted">${icon('clock',17)}${e.minutes} min</span></span>
        <strong>${e.name}</strong><span class="desc">${e.intro}</span>
        <span class="row"><span class="muted">${completed[e.id]||0} / ${e.target} completed</span>
        <span class="open-ex">${icon((completed[e.id]||0)>=e.target?'check':'play',17)}</span></span>
      </button>`).join('')}</div>`)
  $('exercises').onclick=e=>{
    const b=e.target.closest('button')
    if(!b) return
    if(b.dataset.challenge) return challengeAction(b.dataset.challenge)
    if(b.dataset.filter){
      filter=filters[+b.dataset.filter]
      exercisePage()
      $('exercises').querySelector('[aria-pressed=true]').focus({preventScroll:true})
    }else openExercise(byId(b.dataset.exercise))
  }
}
function openExercise(ex,timed=false){
  let chosen = config
  if(ex.id==='3.4'&&(config.times[1]+config.times[3])) chosen=defaults
  const natural=isYoung() && !session && !$('natural').hidden && !timed
  modal(ex.name,`
    <div class="badge exercise-id">${icon(ex.icon,23)} Exercise ${ex.id} · ${natural?'At your own pace':ex.minutes+' min'}</div>
    <ol>${ex.steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
    ${session ? hint('Your current session is still open. End it before starting another exercise.') :
      natural ? hint('Read the steps together with a trusted adult. Follow your own rhythm without a timer or holds. Stop any time you feel uncomfortable.') :
      `<div class="level"><div class="row"><b>${presets[chosen.preset][0]}</b><span>${rate(chosen.times)} breaths/min</span></div><p>${patternLabel(chosen.times)} seconds per phase</p></div>`}
    <div class="actions">${button('dismiss','Close',natural?'primary':'secondary')}${session?button('back','Back to session'):natural?button('timed','Timed controls','secondary'):button('begin',icon('play',19)+' Start exercise')}</div>`,key=>{
    if(key==='timed') return openExercise(ex,true)
    dialog.close()
    if(key==='begin') start(ex,chosen)
    else if(key==='back') location.hash='breathe'
  })
}
const dateText = ms=>new Date(ms).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})
const recordName = r=>byId(r.exercise)?.name || presets.find(([name])=>name===r.name)?.[0] || 'Custom'
let sampleLimit=5, comparisonFocus=null, pairLimit=4
const chartSelection={days:30,method:'all',metric:'lengths'}
const ratioOf=row=>ratio(row.inhale,row.exhale)
function balanceHistory(rows,name,empty){
  const average=combine(rows)
  return `<section class="balance-group">
    <h3>${name}</h3>
    ${average?`${balanceView(average)}
      <p class="muted">Average of ${format(average.count)} ${average.count===1?'breath':'breaths'}${rows.length>1?' · '+format(rows.length)+' entries':''}</p>
      ${rows.length>1?`<p class="bal-recent">Latest <b>${ratioOf(rows[0])}</b> · Previous <b>${ratioOf(rows[1])}</b></p>`:''}`:empty}
  </section>`
}
function rowBalance(row){
  return row?`<small class="row-balance">${row.inhale.toFixed(1)} s in · ${row.exhale.toFixed(1)} s out · <b>${ratioOf(row)}</b></small>`:''
}
function historyBalancePanel(samples){
  const guided=records.map(sessionSummary).filter(Boolean)
  const pairs=pairedSamples(samples)
  const shown=comparisonFocus?Math.max(pairLimit,pairs.findIndex(p=>p.after.end===comparisonFocus)+1):pairLimit
  return `<section class="panel history balance-panel" id="balancePanel">
    ${pairs.length?`<div class="comparison-log">
      <h2>Before &amp; after</h2>
      ${pairs.slice(0,shown).map(pair=>`<details id="pair-${pair.after.end}">
        <summary>${dateText(pair.after.end)}<span>${pair.after.practiceMs?durationLabel(pair.after.practiceMs/1000):'Untimed'}</span></summary>
        ${comparisonTable(pair)}
        <button class="link remove-pair" data-sample-remove="${pair.after.end}">${icon('trash',16)}Delete comparison</button>
      </details>`).join('')}
      ${pairs.length>shown?button('olderPairs','Show more comparisons','secondary'):''}
    </div>`:''}
    <h2>Inhale and exhale</h2>
    <p class="muted">Inhale comes first. A ratio of 1 : 1.50 means the exhale lasted 50% longer.</p>
    <div class="balance-groups">
      ${balanceHistory(samples.filter(naturalSample),'Natural samples',
        '<p class="muted">Save a microphone estimate or a tap sample to follow your rhythm over time.</p><a href="#sample" class="link">Sample my breathing</a>')}
      ${balanceHistory(guided,'Guided sessions',
        '<p class="muted">Finish a full cycle and save the session to see the guide’s timing here.</p><a href="#breathe" class="link">Open the guide</a>')}
    </div>
    <p class="muted">Guided times follow the pacer, excluding holds and partial cycles. Samples estimate your breathing. Taps and manual marks include any pauses.</p>
    ${samples.length?`<div class="heading sample-log-title"><h3>Sample history</h3>${button('sampleCSV',icon('download',18)+'Export CSV','link')}</div>
    ${samples.slice(0,sampleLimit).map(r=>`<div class="history-row sample-row">
      <div><b>${sampleMethod(r)} · ${sampleType(r)}</b><small>${dateText(r.end)}</small>${rowBalance(r)}
        ${!r.kind || r.kind==='other'?`<button class="link trend-toggle" data-trend-toggle="${r.end}">${naturalSample(r)?'Exclude from natural trend':'Include in natural trend'}</button>`:''}</div>
      <span>${comparison(r.inhale,r.exhale)}</span><span>${r.count} ${r.count===1?'breath':'breaths'}</span>
      <button data-sample-remove="${r.end}" class="circle" aria-label="Delete sample from ${dateText(r.end)}">${icon('trash',18)}</button>
    </div>`).join('')}
    ${sampleLimit<samples.length?button('older','Show more samples','secondary'):''}`:''}
  </section>`
}
function progressPage(){
  const {all,week,longest,streak}=metrics
  const samples=getSamples()
  const peak=Math.max(60000,...week.map(d=>d.ms))
  const statsList=[
    ['Current streak',dayCount(streak)],['Longest streak',dayCount(longest)],
    ['Exercise time',durationLabel(all.exerciseMs/1000)],
    ['Average breaths/min',all.ms?fmt(all.breaths*60000/all.ms):'—']
  ]
  el('progress',`
    <div class="page-title"><h1>Your progress</h1>${hint('All-time totals and session history saved in this browser.')}</div>
    <div class="cards">${cards(all)}</div>
    ${challengeLink(currentChallenge())}
    <section id="naturalTrends" class="panel" aria-label="Natural breathing trends"></section>
    <div class="progress-panels">
      <div class="panel week">
        <div class="heading"><h2>Last 7 days</h2><b>${durationLabel(week.reduce((sum,d)=>sum+d.ms,0)/1000)}</b></div>
        <div class="graph">${week.map(({day,ms},i)=>`
          <div title="${day.toLocaleDateString()} · ${durationLabel(ms/1000)}"><small>${ms ? ms>=60000?fmt(ms/60000)+'m':Math.floor(ms/1000)+'s' : '0'}</small>
            <div class="bar"><div style="height:${ms ? Math.max(4,100*ms/peak) : 0}%"></div></div>
            <span>${i===6?'Today':day.toLocaleDateString('en-US',{weekday:'short'})}</span>
          </div>`).join('')}</div>
      </div>
      <div class="panel records">
        <h2>Milestones</h2>${levelMeter()}
        ${statsList.map(([name,value])=>`<div class="row"><span>${name}</span><b>${value}</b></div>`).join('')}
      </div>
    </div>
    ${historyBalancePanel(samples)}
    <div class="panel history" id="history">
      <div class="heading"><h2>Session history</h2>${records.length ? button('export',icon('download',18)+'Export CSV','link'):''}</div>
      ${records.length? records.slice(0,historyCount).map((r,i)=>`
        <div class="history-row">
          <div><b>${recordName(r)}</b><small>${dateText(r.end)}${r.initialTimes?' · Pace adjusted':''}${r.complete?'':' · Ended early'}${responseName(r)?' · '+responseName(r):''}</small>${rowBalance(sessionSummary(r))}</div>
          <span>${durationLabel(r.ms/1000)}</span><span>${format(r.breaths)} ${r.breaths===1?'breath':'breaths'}</span>
          <button data-remove="${i}" class="circle" aria-label="Delete session from ${dateText(r.end)}">${icon('trash',18)}</button>
        </div>`).join('') : `<div class="center empty">${drawing('lungs')}<h3>Your first session starts here</h3>${hint('Save a practice to see your time and breath count here.')}<a href="#breathe" class="primary">${session?'Return to session':'Set up a session'}</a></div>`}
      ${historyCount<records.length?button('more','Show more','secondary'):''}
    </div>
    <p class="data-note">Breath counts reflect full cycles of the guide. Practice time excludes pauses. Clearing this site’s browser data removes your history.</p>`)
  renderTrends($('naturalTrends'),samples,chartSelection)
  $('balancePanel').onclick=e=>{
    const b=e.target.closest('button')
    if(!b) return
    if(b.dataset.trendToggle){
      const rows=getSamples()
      const row=rows.find(r=>r.end===Number(b.dataset.trendToggle))
      if(!row || (row.kind && row.kind!=='other')) return
      if(naturalSample(row)) row.kind='other'
      else delete row.kind
      if(save('samples',rows)){
        progressPage()
        $('balancePanel').querySelector('[data-trend-toggle="'+row.end+'"]')?.focus({preventScroll:true})
        toast(naturalSample(row)?'Sample included in your natural trend.':'Sample excluded from your natural trend.')
      }else toast('Couldn’t update this sample.')
      return
    }
    if(b.dataset.action==='older'){sampleLimit+=5;progressPage();return}
    if(b.dataset.action==='olderPairs'){pairLimit+=4;progressPage();return}
    if(b.dataset.action==='sampleCSV'){
      downloadCSV([['Sample end (UTC)','Method','Breaths',...balanceColumns,'Context','Duration (s)','Breaths per minute','Timed cycles','Mean cycle (s)','Cycle variation (s)','Paired before (UTC)','Guided practice (s)'],
        ...getSamples().map(r=>[new Date(r.end).toISOString(),sampleMethod(r),r.count,...exportBalance(r),sampleType(r),
          r.duration?.toFixed(2),rateOf(r)?.toFixed(3),r.intervals,r.period?.toFixed(3),r.variability?.toFixed(3),
          r.beforeEnd?new Date(r.beforeEnd).toISOString():'',r.practiceMs?r.practiceMs/1000:''])],'program-peace-samples-')
      return
    }
    const end=Number(b.dataset.sampleRemove)
    if(!end) return
    const pair=pairedSamples(getSamples()).some(p=>p.before.end===end||p.after.end===end)
    modal(pair?'Delete comparison?':'Delete sample?',hint((pair?'This removes both timing summaries for this assessment. Your guided session stays in history.':'Remove the timing summary from '+dateText(end)+'?')+' This can’t be undone.')+
      `<div class="actions">${button('dismiss','Cancel','secondary')}${button('delete','Delete','danger')}</div>`,key=>{
      if(key!=='delete') return
      const rows=getSamples()
      const remaining=removeSample(rows,end)
      const deleted=save('samples',remaining)
      dialog.close()
      if(!deleted) return toast('Couldn’t delete this sample. Check browser storage.')
      // Drop an open copy of a deleted comparison, keeping unrelated drafts
      // or a retake that hasn't been saved yet.
      if(pair && assessment?.pending){
        const current=makePair(assessment.before,assessment.pending,assessment.practiceMs)
        if(hasPair(rows,current) && !hasPair(remaining,current)) clearAssessment()
      }
      progressPage()
      toast(pair?'Comparison removed.':'Sample removed.')
    })
  }
  $('history').onclick=e=>{
    const b=e.target.closest('button')
    if(!b) return
    if(b.dataset.action==='more'){
      historyCount+=8
      progressPage()
    }else if(b.dataset.action==='export') exportLog()
    else {
      const record=records[Number(b.dataset.remove)]
      modal('Delete session?',hint('Remove '+recordName(record)+' from '+dateText(record.end)+'? This updates your totals and can’t be undone.')+
        `<div class="actions">${button('dismiss','Cancel','secondary')}${button('delete','Delete','danger')}</div>`,key=>{
        if(key!=='delete') return
        records=getSessions(records).filter(r=>r.end!==record.end)
        save('sessions',records)
        dialog.close()
        refresh()
        toast('Session removed.')
      })
    }
  }
}
const balanceColumns=['Mean inhale (s)','Mean exhale (s)','Exhale / inhale']
const sampleType=r=>({before:'Before',after:'After',other:'Other'})[r.kind]||'Natural'
const exportBalance=row=>row?[row.inhale,row.exhale,row.exhale/row.inhale].map(v=>v.toFixed(3)):['','','']
function exportLog(){
  const rows=[['Session end (UTC)','Practice','Final inhale (s)','Final inhale hold (s)','Final exhale (s)','Final exhale hold (s)','Active time (s)','Full breaths','Completed','Starting pattern (s)','Pace adjusted',...balanceColumns],
    ...records.map(r=>[new Date(r.end).toISOString(), recordName(r),...r.times,r.ms/1000,r.breaths,r.complete?'Yes':'No',patternLabel(r.initialTimes||r.times),r.initialTimes?'Yes':'No',...exportBalance(sessionSummary(r))])]
  downloadCSV(rows,'program-peace-')
}
function downloadCSV(rows,prefix){
  const file=new Blob([rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file)
  a.download=prefix+localDay(new Date())+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function guidePage(){
  el('guide',`
  <article class="panel guide">
    <div class="seal"></div>
    <h1>How to use Program Peace</h1>
    <h3>Compare a breath before and after practice</h3>
    <p>Choose Before &amp; after on <a class="sample-inline" href="#sample">Sample</a>. Breathe normally and use the microphone or taps. Review the first reading and choose a comfortable practice. The guide defaults to five minutes. You can choose one or three minutes instead. An under-18 profile uses untimed prompts.</p>
    <p>When the guide stops, let your own rhythm return. Choose Sample again and repeat the first sample in the same position, with the same method and duration. The curves compare average timing. Their height doesn’t measure air volume. A single change can have many causes.</p>
    <p>Choose Save comparison to keep both summaries together in <a class="sample-inline" href="#progress">Progress</a>. Keep this tab open until you save. Leaving the Sample screen clears the waveform. You can still return to the timing summaries in the same tab. A reload clears unsaved results.</p>
    <h3>Find a comfortable pace</h3>
    <p>Open <a class="sample-inline" href="#breathe">Breathe</a> and choose Find my pace. Adults can try four seconds in and six out. If that feels easy and you want a slower rhythm, try five in and seven out. Shorter or equal phases are fine, too. Use the sliders or select a time to change it. A hold of zero skips that pause.</p>
    <p>For children and teens, choose the under-18 option to practice without a timer. Breathe together with a trusted adult. Follow the child’s rhythm and stop if they feel uncomfortable.</p>
    <p>Choose Settings, then Edit profile to save an age group, comfort preference or optional personal details in this browser. You can clear the profile there at any time. Using a pace changes the guide without saving your profile.</p>
    <h3>What the ratio means</h3>
    <p>Inhale comes first. Four seconds in and six out gives 1 : 1.50, so breathing out takes 50% longer. Five in and seven out gives 1 : 1.40, or 40% longer. The second pattern is slower overall. The ratio compares the two phases. Neither hold counts toward the guide’s ratio.</p>
    <p>Some people enjoy a longer exhale. Equal timing is fine, too. Treat the numbers as a way to notice your rhythm. There’s no score for a longer breath.</p>
    <details class="research">
      <summary>How we chose these practice options</summary>
      <p>In a <a href="https://pubmed.ncbi.nlm.nih.gov/25156003/" target="_blank" rel="noopener noreferrer">small experiment</a>, people reported more relaxation with a longer exhale than with a longer inhale. A <a href="https://pubmed.ncbi.nlm.nih.gov/36871835/" target="_blank" rel="noopener noreferrer">12-week trial of 100 healthy adults</a> found no clear stress-reduction advantage over equal timing.</p>
      <p>One <a href="https://pubmed.ncbi.nlm.nih.gov/37702816/" target="_blank" rel="noopener noreferrer">adult study</a> linked height and sex to a breathing rate used in heart rate biofeedback. It didn’t establish how long to inhale or exhale. We use age group, comfort and your own optional sample to offer choices. We don’t assign seconds from gender, height or weight.</p>
      <p>For more on practicing comfortably see the <a href="https://www.nhs.uk/mental-health/self-help/guides-tools-and-activities/breathing-exercises-for-stress/" target="_blank" rel="noopener noreferrer">NHS breathing guide</a> and <a href="https://www.kidshealth.org.nz/breathing-exercises-for-children-young-people" target="_blank" rel="noopener noreferrer">KidsHealth New Zealand’s tips for families</a>.</p>
    </details>
    <a class="reference" href="assets/technique.webp" target="_blank" rel="noopener"><img width="1280" height="720" src="assets/technique.webp" alt="Program Peace breathing technique. Compare shallow, short and rough breath traces with deep, long and smooth waves."></a>
    <h3>Follow the guide</h3>
    <p>Pick a duration or a number of cycles, then start your session. Follow the bright dot at the center of the wave. Breathe in as it rises and out as it falls. A flat section marks a hold. Choose Bar at any point to follow a vertical guide instead. You can adjust sound cues and motion in Settings.</p>
    <p>Stay comfortable. Skip holds or take an ordinary breath whenever you need to. Stop if you feel dizzy or short of breath.</p>
    <h3>Change your pace as you breathe</h3>
    <p>Use the four sliders during a session or tap − or + to change a time by half a second. Select the number to enter an exact time. In full screen, select the sliders icon to open these controls.</p>
    <p>Changes take effect right away. If you’re halfway through an inhale, you’ll stay halfway through it at the new pace. Set a hold to zero to skip it. The session keeps your chosen duration or cycle count. Restore pace returns to the original timing without restarting.</p>
    <p>Your latest pace carries over to the next regular session. Rate changes during an exercise or assessment are temporary.</p>
    <p>After a regular guided practice, you can tell the pace coach how the timing felt. Select your choice again to remove it. The coach can offer adults a nearby comfortable pace or a small adjustment. Use this pace copies the suggestion to setup. You decide when to start.</p>
    <h3>Compare live sound with the guide</h3>
    <p>During a guided session, scroll below the controls and choose Enable live mic. Sound cues pause. Tap Start on inhale. The dashed line follows the guide. The turquoise line estimates completed inhales and exhales. The bars show sound level. It can take several breaths to see estimates. Restart on inhale if the two phases appear reversed.</p>
    <p>Live feedback is experimental. The microphone stops when you turn it off, pause, leave Breathe, hide the tab, open Settings, enter full screen or finish. Nothing from the live microphone is added to your trends.</p>
    <h3>Sample your natural rhythm</h3>
    <p>Open <a class="sample-inline" href="#sample">Sample</a> in a quiet room. Choose 10, 30 or 60 seconds. Select Enable microphone and allow access. Place the microphone a few centimeters to one side of your nose or mouth, out of the direct airflow. Breathe comfortably without forcing a sound.</p>
    <p>Tap Start on inhale and let the sample run. The microphone can pick up a steady inhale followed by a louder exhale that fades, or separate sounds with quieter turns. Marking the first exhale is optional. A missed tap won’t invalidate the sample.</p>
    <p>Check the colors on the waveform. If a transition is off, choose Adjust on waveform, select the transition and move the line. You can also mark breaths yourself, starting with an inhale, then an exhale and the next inhale. Use Tap instead to time your breathing without the microphone.</p>
    <p>The microphone turns off when you finish, cancel or leave the sample. Audio stays on your device and is never saved. Use Save to Progress to keep timing statistics, sample type, method and date in this browser. If you revise the timings, choose Update saved sample to replace the summary.</p>
    <p>Check that the sample matches what you felt. Taps and manual marks can include pauses. A microphone can miss quiet sounds or confuse the two phases. Samples are for practice and can’t diagnose a breathing problem.</p>
    <h3>Practice with an exercise</h3>
    <p>Open Exercises to choose a timed practice. Review the steps before you start. During a session, the smaller guide follows you to other pages here. Keep this tab open and your device awake for consistent sound cues.</p>
    <p>Join the optional 30-day challenge on <a class="sample-inline" href="#exercises">Exercises</a>. Each day you finish a guided practice with a full breath or mark an untimed practice earns one credit. You can take days off and continue where you left off.</p>
    <h3>See your progress</h3>
    <p>Finishing a session saves it automatically. When you stop early you can save the time you practiced or discard it. Each full cycle counts toward your next level. Saving a session each day builds your streak. Full exercise sessions also count toward the goal on each exercise.</p>
    <p>For a clearer picture of your natural rhythm, sample at a similar time, position and distance from the microphone each day. Progress charts natural samples and the first sample in each comparison. Exclude an ordinary sample from the chart in Sample history if you took it after practice. Older samples only have phase averages and ratios.</p>
    <p>Guided times reflect the pattern you followed, including adjustments. Older sessions that only saved the starting and ending pace omit the ratio if the pace changed.</p>
    <p>Export either history from Progress before clearing browser data. Profile details stay out of both files.</p>
    <a class="book-link" href="https://programpeace.com/" target="_blank" rel="noopener noreferrer"><span class="book-cover" aria-hidden="true"></span><span>Program Peace<br><b>Read the book online for free</b></span></a>
    <div class="actions"><a class="secondary" href="https://youtu.be/nXDU9dcKqJM" target="_blank" rel="noopener noreferrer">Original app tutorial</a>
    <a class="primary" href="#breathe">${session?'Return to session':'Start practicing'}</a></div>
  </article>`)
}

function settings(){
  if(live.active) live.stop()
  sampler.interrupt()
  const toggle=(label,field)=>`<label class="row">${label}<input type="checkbox" role="switch" data-pref="${field}" ${prefs[field]?'checked':''}></label>`
  const select=(label,field,options)=>`<label class="row">${label}<span class="select"><select data-pref="${field}">${options.map(o=>`<option ${o===prefs[field]?'selected':''}>${o}</option>`).join('')}</select>${icon('down',17)}</span></label>`
  modal('Settings',`<div class="settings">
    <div class="row"><span>Practice profile</span>${button('profile','Edit profile','link')}</div>
    ${select('Breathing guide','style',['Wave','Bar'])}
    ${select('Theme','theme',['Light','Dark'])}
    ${toggle('Animate the guide','motion')}
    ${compact.matches?hint('Your device has reduced motion turned on.'):''}
    ${toggle('Sound cues','sound')}
    ${select('Cue type','cue',['Chime','Glide',...(window.speechSynthesis?['Voice']:[])])}
    <div class="row"><label for="volume">Volume</label><input type="range" id="volume" min="0" max="100" value="${prefs.volume}" data-pref="volume">${button('play',icon('volume',17)+'Test','link')}</div>
    ${navigator.vibrate ? toggle('Vibration','vibrate'):''}
    ${navigator.wakeLock ? toggle('Keep screen awake','wake'):''}
    </div>
    <div class="actions">${button('reset','Reset settings','secondary')}${button('dismiss','Done')}</div>`,key=>{
      if(key==='reset'){
        Object.assign(prefs,preferences)
        useSettings()
        wake()
        save('preferences',prefs)
        settings()
      }
      if(key==='play'){unlock();cue(0,prefs,true)}
      if(key==='profile') findPace(null,true)
    })
  paintRange($('volume'))
  dialog.querySelector('.settings').oninput=e=>{
    const t=e.target
    if(!t.dataset.pref) return
    prefs[t.dataset.pref]=t.type==='checkbox'?t.checked:t.type==='range'?+t.value:t.value
    if(t.type==='range') paintRange(t)
    useSettings()
    wake()
    save('preferences',prefs)
  }
}
$('gear').onclick=settings
window.addEventListener('hashchange',navigate)
useSettings()
reflect()
navigate()
let today=localDay(new Date())
setInterval(()=>{
  if(today!==localDay(new Date())){today=localDay(new Date());refresh()}
},30000)
