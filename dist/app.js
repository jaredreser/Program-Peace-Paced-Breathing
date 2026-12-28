import { defaults, preferences, presets, labels, fmt, clock, durationLabel, patternMs, totalMs, rate, Session, position, stats, localDay } from './engine.js'
import { createGuide } from './guide.js'
import { drawing } from './illustrations.js'
import { cue, silence, unlock } from './sound.js'
import { exercises } from './exercises.js'
import { icon, hydrateIcons } from './icons.js'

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
function validTimes(times){
  return Array.isArray(times)&&times.length===4&&times.every((v,i)=>Number.isFinite(v)&&v>=(i%2?0:1)&&v<=60)
}
function getSessions(fallback=[]){
  const data=read('sessions',fallback)
  if(!Array.isArray(data)) return fallback
  return data.filter(r=>r && Number.isSafeInteger(r.end) && Number.isFinite(r.ms) && r.ms>=0 &&
    Number.isSafeInteger(r.breaths) && r.breaths>=0 && r.breaths<=60000 && validTimes(r.times) &&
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
let interval, frame, lastCue, lock, modalAction, filter='All', historyCount=8
const dialog=$('dialog')
const scene=$('scene')
hydrateIcons()
const pacer=createGuide(scene)

function selectGuide(style){
  prefs.style=style
  useSettings()
  save('preferences',prefs)
}
$('waveMode').onclick=()=>selectGuide('Wave')
$('barMode').onclick=()=>selectGuide('Bar')

function modal(title, body, action, className=''){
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
  pacer.update(session?.times||config.times,session?.elapsed(performance.now())??null)
  const label='Sound '+(prefs.sound?'on':'off')
  el('sound',icon(prefs.sound?'volume':'mute',20)+'<span class="sr">'+label+'</span>')
  $('sound').title=label
  $('sound').setAttribute('aria-pressed',prefs.sound)
  $('sound').setAttribute('aria-label',label)
  if(!prefs.sound) silence()
}
compact.onchange=useSettings
function soundButton(){
  prefs.sound=!prefs.sound
  useSettings()
  if(prefs.sound){unlock();cue(0,prefs)}
  save('preferences',prefs)
}
$('sound').onclick=soundButton
const controls = labels.map((label,i)=>{
  const div=document.createElement('div')
  div.className='timing'
  div.innerHTML=`<label for="time${i}">${label}</label><input type="range" id="time${i}" min="${i%2?0:1}" max="20" step="0.1"><button class="readout" title="Edit ${label.toLowerCase()} time"></button>`
  const r=div.querySelector('input'), b=div.querySelector('button')
  $('timings').append(div)
  r.oninput=()=>adjust(i,+r.value)
  b.onclick=()=>timeEditor(i)
  return {r,b}
})
function adjust(i,value){
  config.times[i]=value
  config.preset=presets.length-1
  reflect()
}
function reflect(){
  const total = totalMs(config)
  print('patternName',presets[config.preset][0])
  controls.forEach(({r,b},i)=>{
    const value=config.times[i]
    r.max=Math.max(20,Math.ceil(value/10)*10)
    r.value=value
    r.setAttribute('aria-valuetext',value+' seconds')
    paintRange(r)
    b.innerHTML=fmt(value)+'<span>s</span>'
    b.setAttribute('aria-label',labels[i]+', '+value+' seconds. Edit')
  })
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
    `<form id="exact"><div class="stepper">${button('minus',icon('minus')+'<span class="sr">Decrease by 0.1 seconds</span>','secondary')}<input aria-label="Seconds" id="seconds" type="number" min="${min}" step="0.1" max="60" value="${config.times[i]}" required autofocus>${button('plus',icon('plus')+'<span class="sr">Increase by 0.1 seconds</span>','secondary')}</div>
    ${formButtons('Apply')}</form>`,key=>{
    if(key==='submit') $('exact').requestSubmit()
    else if(key==='plus') $('seconds').stepUp()
    else $('seconds').stepDown()
  })
  $('exact').onsubmit=e=>{e.preventDefault();adjust(i,+$('seconds').value);dialog.close()}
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

// The moving bar and circle read the same session clock, including on other pages.
let focusActive=false
function focusMode(enable){
  focusActive=enable
  scene.classList.toggle('focused',enable)
  if(enable){
    if(document.fullscreenEnabled && !document.fullscreenElement) scene.requestFullscreen().catch(()=>{})
  }else if(document.fullscreenElement===scene) document.exitFullscreen().catch(()=>{})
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
  const elapsed=session.elapsed(performance.now())
  if(elapsed>=session.total) return finish(true)
  const {index,breaths,remaining,label}=position(session.times,elapsed)
  const key=breaths*4+index
  if(lastCue!==key){
    lastCue=key
    cue(index,prefs)
    document.querySelectorAll('.phase-row').forEach(row=>row.classList.toggle('now',Number(row.dataset.index)===index))
  }
  pacer.update(session.times,elapsed)
  print('timer',label.includes('hold')?'Hold':label)
  print('announce',label)
  print('phase',remaining+'s')
  print('miniPhase',label+' · '+remaining+'s')
  const rest=clock((session.total-elapsed)/1000)
  print('miniTimer',rest)
  print('focusClock',rest+' left')
  print('sessionRemaining',rest)
  print('sessionCount',breaths)
  const fraction=elapsed/session.total
  $('timeBar').style.transform='scaleX('+fraction+')'
  const exercise=session.exercise
  if(exercise) print('practiceTip',exercise.steps[Math.floor(fraction*exercise.steps.length)])
}
function animate(){
  if(!session||session.paused) return
  tick()
  if(session && !session.paused) frame=requestAnimationFrame(animate)
}
function sessionControls(){
  const paused=session.paused
  el('start',icon(paused?'play':'pause',21)+(paused?'Resume':'Pause'))
  el('miniPause',icon(paused?'play':'pause'))
  $('miniPause').setAttribute('aria-label',paused?'Resume session':'Pause session')
  scene.classList.toggle('paused',paused)
  wake()
  clearInterval(interval)
  cancelAnimationFrame(frame)
  if(paused){
    silence()
    print('timer','Paused')
    print('announce','Paused')
    print('phase',clock((session.total-session.accumulated)/1000))
    print('miniPhase','Paused')
  }else{
    interval=setInterval(()=>{ if(document.hidden) tick() },240)
    animate()
  }
}
function flow(config,exercise){
  const sum=totalMs(config)
  return `<div class="heading"><h2>${exercise ? exercise.name : presets[config.preset][0]}</h2><i data-icon="wind"></i></div>
    <div class="live-stats"><div>Time left<strong id="sessionRemaining">${clock(sum/1000)}</strong></div><div>Breaths<strong id="sessionCount">0</strong></div></div>
    <div class="track"><div id="timeBar"></div></div>
    ${exercise?`<div class="tip"><div class="badge">${icon(exercise.icon)} Practice cue</div><p id="practiceTip"></p></div>`:''}
    <div class="phase-list">${config.times.map((t,i)=>t ? `<div class="row phase-row" data-index="${i}"><span>${labels[i]}</span><b>${t} s</b></div>` : '').join('')}</div>
    <p class="muted">${exercise?'Breathe at your own pace whenever you need a break.':'Follow the guide at a comfortable pace. If you feel lightheaded or uncomfortable, stop and breathe normally.'}</p>`
}
function start(exercise=null, useConfig=config){
  if(session) return
  unlock()
  const setup=exercise ? {...useConfig,duration:exercise.minutes*60,cycles:null} : useConfig
  session=new Session(setup,performance.now(),exercise)
  lastCue=null
  show('setup',false)
  show('activeInfo')
  show('stop')
  scene.classList.add('live')
  el('activeInfo',flow(setup,exercise))
  hydrateIcons($('activeInfo'))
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
  const t=session.accumulated
  modal('End this session?',hint('You’ve practiced for '+clock(Math.floor(t/1000))+' and finished '+repeatCount(Math.floor(t/patternMs(session.times)))+'.')+
    `<div class="actions">${button('resume','Resume','secondary')}${t>=1000?button('save','End & save'):button('discard','End session')}</div>${t>=1000?button('discard','Discard session','text-button'):''}`,key=>{
    dialog.close()
    if(key==='resume') play()
    else finish(false,key==='discard')
  })
}
function finish(complete, discard=false){
  const record=session.record(performance.now(),new Date())
  const name=session.exercise?.name||session.name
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
  el('activeInfo','')
  el('start',icon('play',22)+'Start session')
  reflect()
  if(discard) {silence();toast('Session discarded.');return}
  if(complete) cue(4,prefs)
  const before=metrics.level
  records=[record,...getSessions(records)]
  const persisted=save('sessions',records)
  refresh()
  const gained=metrics.level>before
  modal(complete?'Session complete':persisted?'Practice saved':'Practice ended',`
    <div class="center reward">
      ${drawing('metronome')}
      <h3>${gained?'You reached level '+metrics.level+'!':name}</h3>
      <p class="muted">${durationLabel(record.ms/1000)} · ${record.breaths} ${record.breaths===1?'breath':'breaths'} · ${metrics.streak} day streak</p>
    </div>
    ${levelMeter()}
    ${persisted?'':hint('Storage is unavailable. Your progress will only last while this page is open.')}
    <div class="actions">${button('history','View progress','secondary')}${button('done','Done')}</div>`,key=>{
      dialog.close()
      if(key==='history') location.hash='progress'
    })
}
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){
    tick()
    wake()
    refresh()
  }
})
window.addEventListener('storage',e=>{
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
const pages=['breathe','progress','exercises','guide']
function refresh(){
  metrics=stats(records)
  print('streakText',metrics.streak+' day streak')
  el('todayCards',cards(metrics.today))
  if(screen==='exercises') exercisePage()
  if(screen==='progress') progressPage()
  if(screen==='guide') guidePage()
}
function navigate(){
  screen=pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'breathe'
  if(dialog.open) dialog.close()
  pages.forEach(page=>show(page,page===screen))
  if(focusActive) focusMode(false)
  show('mini',!!session && screen!=='breathe')
  document.querySelectorAll('nav a').forEach(a=>{
    if(a.hash==='#'+screen) a.setAttribute('aria-current','page')
    else a.removeAttribute('aria-current')
  })
  refresh()
  if(screen==='progress' && toHistory) $('history').scrollIntoView({block:'start'})
  else window.scrollTo(0,0)
  toHistory=false
}

function exercisePage(){
  const filters=['All',...new Set(exercises.map(e=>e.category))]
  const {completed}=metrics.all
  el('exercises',`
    <div class="page-title"><h1>Exercises</h1>${hint('Pair your breathing rhythm with a guided Program Peace practice.')}</div>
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
    if(b.dataset.filter){
      filter=filters[+b.dataset.filter]
      exercisePage()
      $('exercises').querySelector('[aria-pressed=true]').focus({preventScroll:true})
    }else openExercise(byId(b.dataset.exercise))
  }
}
function openExercise(ex){
  let chosen = config
  if(ex.id==='3.4'&&(config.times[1]+config.times[3])) chosen=defaults
  modal(ex.name,`
    <div class="badge exercise-id">${icon(ex.icon,23)} Exercise ${ex.id} · ${ex.minutes} min</div>
    <ol>${ex.steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
    ${session ? hint('Your current session is still open. End it before starting another exercise.') :
      `<div class="level"><div class="row"><b>${presets[chosen.preset][0]}</b><span>${rate(chosen.times)} breaths/min</span></div><p>${patternLabel(chosen.times)} seconds per phase</p></div>`}
    <div class="actions">${button('dismiss','Close','secondary')}${session?button('back','Back to session'):button('begin',icon('play',19)+' Start exercise')}</div>`,key=>{
    dialog.close()
    if(key==='begin') start(ex,chosen)
    else if(key==='back') location.hash='breathe'
  })
}
const dateText = ms=>new Date(ms).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})
const recordName = r=>byId(r.exercise)?.name || presets.find(([name])=>name===r.name)?.[0] || 'Custom'
function progressPage(){
  const {all,week,longest,streak}=metrics
  const peak=Math.max(60000,...week.map(d=>d.ms))
  const statsList=[
    ['Current streak',dayCount(streak)],['Longest streak',dayCount(longest)],
    ['Exercise time',durationLabel(all.exerciseMs/1000)],
    ['Average breaths/min',all.ms?fmt(all.breaths*60000/all.ms):'—']
  ]
  el('progress',`
    <div class="page-title"><h1>Your progress</h1>${hint('All-time totals and session history saved in this browser.')}</div>
    <div class="cards">${cards(all)}</div>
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
    <div class="panel history" id="history">
      <div class="heading"><h2>Session history</h2>${records.length ? button('export',icon('download',18)+'Export CSV','link'):''}</div>
      ${records.length? records.slice(0,historyCount).map((r,i)=>`
        <div class="history-row">
          <div><b>${recordName(r)}</b><small>${dateText(r.end)}${r.complete?'':' · Ended early'}</small></div>
          <span>${durationLabel(r.ms/1000)}</span><span>${format(r.breaths)} ${r.breaths===1?'breath':'breaths'}</span>
          <button data-remove="${i}" class="circle" aria-label="Delete session from ${dateText(r.end)}">${icon('trash',18)}</button>
        </div>`).join('') : `<div class="center empty">${drawing('lungs')}<h3>Your first session starts here</h3>${hint('Save a practice to see your time and breath count here.')}<a href="#breathe" class="primary">${session?'Return to session':'Set up a session'}</a></div>`}
      ${historyCount<records.length?button('more','Show more','secondary'):''}
    </div>
    <p class="data-note">Breath counts reflect full cycles of the guide. Practice time excludes pauses. Clearing this site’s browser data removes your history.</p>`)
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
function exportLog(){
  const rows=[['Session end (UTC)','Practice','Inhale (s)','Inhale hold (s)','Exhale (s)','Exhale hold (s)','Active time (s)','Full breaths','Completed'],
    ...records.map(r=>[new Date(r.end).toISOString(), recordName(r),...r.times,r.ms/1000,r.breaths,r.complete?'Yes':'No'])]
  const file=new Blob([rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'})
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file)
  a.download='program-peace-'+localDay(new Date())+'.csv'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function guidePage(){
  el('guide',`
  <article class="panel guide">
    <div class="seal"></div>
    <h1>How to use Program Peace</h1>
    <h3>Find a comfortable pace</h3>
    <p>Choose a breathing pattern on the Breathe screen. Easy Pace uses a four-second inhale and a six-second exhale. Use the sliders to adjust each phase or select a time to enter an exact value. A hold of zero skips that pause.</p>
    <a class="reference" href="assets/technique.webp" target="_blank" rel="noopener"><img width="1280" height="720" src="assets/technique.webp" alt="Program Peace breathing technique. Compare shallow, short and rough breath traces with deep, long and smooth waves."></a>
    <h3>Follow the guide</h3>
    <p>Pick a duration or a number of cycles, then start your session. Follow the bright dot at the center of the wave. Breathe in as it rises and out as it falls. A flat section marks a hold. Choose Bar at any point to follow a vertical guide instead. You can adjust sound cues and motion in Settings.</p>
    <p>Stay comfortable. Skip holds or take an ordinary breath whenever you need to. Stop if you feel dizzy or short of breath.</p>
    <h3>Practice with an exercise</h3>
    <p>Open Exercises to choose a timed practice. Review the steps before you start. During a session, the smaller guide follows you to other pages here. Keep this tab open and your device awake for consistent sound cues.</p>
    <h3>See your progress</h3>
    <p>Finishing a session saves it automatically. When you stop early you can save the time you practiced or discard it. Each full cycle counts toward your next level. Saving a session each day builds your streak. Full exercise sessions also count toward the goal on each exercise.</p>
    <p>Program Peace stores this history in the current browser. Export a copy from Progress before clearing site data.</p>
    <a class="book-link" href="https://programpeace.com/" target="_blank" rel="noopener noreferrer"><span class="book-cover" aria-hidden="true"></span><span>Program Peace<br><b>Read the book online for free</b></span></a>
    <div class="actions"><a class="secondary" href="https://youtu.be/nXDU9dcKqJM" target="_blank" rel="noopener noreferrer">Original app tutorial</a>
    <a class="primary" href="#breathe">${session?'Return to session':'Start practicing'}</a></div>
  </article>`)
}

function settings(){
  const toggle=(label,field)=>`<label class="row">${label}<input type="checkbox" role="switch" data-pref="${field}" ${prefs[field]?'checked':''}></label>`
  const select=(label,field,options)=>`<label class="row">${label}<span class="select"><select data-pref="${field}">${options.map(o=>`<option ${o===prefs[field]?'selected':''}>${o}</option>`).join('')}</select>${icon('down',17)}</span></label>`
  modal('Settings',`<div class="settings">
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
