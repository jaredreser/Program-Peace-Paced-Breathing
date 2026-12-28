import { icon } from './icons.js'
import { clock } from './engine.js'
import { Microphone } from './microphone.js'
import { framesPerSecond as hz } from './breath-signal.js'
import { analyzeBreaths } from './breath-analysis.js'
import { reportView, tappedReport, suggestedTimes } from './sample-report.js'
import { showReview } from './sample-review.js'
import { observation, sameSample } from './balance.js'
import { assessmentBanner, previewComparison, taskButton } from './assessment.js'

const reasons={
  insecure:['Use a secure connection','Open this page over HTTPS to use your microphone, or use taps to time each phase.'],
  blocked:['Microphone blocked here','Try opening the site directly in your browser instead of an embedded view. You can also use taps.'],
  unsupported:['Microphone unavailable','Try a current version of Safari, Chrome, Edge or Firefox. You can also time your breathing with taps.'],
  denied:['Microphone access is off','Allow microphone access in your browser’s site settings and your device settings, then try again.'],
  missing:['No microphone found','Check that your microphone is connected and enabled.'],
  busy:['Microphone in use','Close any apps using the microphone and try again.'],
  interrupted:['Sample interrupted','Keep this page visible and your microphone connected throughout the sample.'],
  timeout:['Microphone request timed out','Check the browser’s permission prompt and try again when ready.'],
  idle:['Microphone turned off','The microphone check timed out. Try again when you’re ready to start.'],
  quiet:['Too quiet to measure','Move the microphone closer to your nose or mouth. Keep breathing comfortably. No need to breathe harder.'],
  short:['Sample too short','Let the microphone listen for at least 10 seconds.'],
  taps:['A full cycle needs three taps','Tap once at the start of an inhale, again on exhale and once more at the next inhale.']
}
const action=(id,text,svg='',style='sample-main')=>
  `<button type="button" class="${style}" data-sample="${id}">${svg?icon(svg,21):''}${text}</button>`
const step=(symbol,title,detail)=>`<li><span>${icon(symbol,21)}</span><div><b>${title}</b><p>${detail}</p></div></li>`
const notice=manual=>`<p class="sample-privacy">${icon('lock',18)}<span>${manual?'Tap timing uses no microphone.':'No audio is saved or sent anywhere.'} These estimates are for breathing practice only.</span></p>`

function instructions(mode,seconds,marked){
  if(mode==='manualReady'||mode==='manual'){
    return `<h2>Time with taps</h2><ul class="sample-steps">
      ${step('touch','Tap at each change','Start with an inhale. Tap again as you begin each exhale and each new inhale.')}
      ${step('clock','Follow your own rhythm','The app measures the time between taps. Pauses count toward the previous phase.')}
      ${step('chart','Complete each breath','The next inhale finishes a full cycle. The timer stops after '+seconds+' seconds.')}
    </ul>`
  }
  if(mode==='capture'){
    return `<h2>Listening to your breath</h2><ul class="sample-steps">
      ${!marked?step('touch','No extra taps needed','You can mark your first exhale as a timing check. The app estimates your rhythm either way.') : ''}
      ${step('wind','Breathe naturally','Stay still, keep the microphone in place and avoid speaking. You don’t need to follow the sound meter.')}
      ${step('clock','Keep this page open','The microphone turns off automatically at the end of the sample. Cancel at any time to discard it.')}
    </ul>`
  }
  return `${mode==='setup'?`<h2>Sample length</h2>
    <div class="sample-length" role="group" aria-label="Sample length">
      ${[10,30,60].map(t=>`<button class="choice" data-seconds="${t}" aria-pressed="${t===seconds}">${t} sec</button>`).join('')}
    </div>
    <p id="lengthHint" class="muted">${seconds===10?'A quick check. Slow breaths may need more time.':seconds===30?'A short sample of several breaths.':'Recommended for a more representative average.'}</p>`:
    '<h2>Microphone check</h2>'}
    <ul class="sample-steps">
      ${step('mic','Find a quiet spot','Place the microphone a few centimeters to one side of your nose or mouth. Avoid blowing into it.')}
      ${step('voice','Check the sound meter','Breathe comfortably. An inhale may sound steady while an exhale starts louder and fades.')}
      ${step('touch','Start as you breathe in','Tap Start on inhale, then breathe naturally. You can check the waveform when you finish.')}
    </ul>`
}

function panel(mode,seconds,marked,run){
  const manual=mode==='manual'||mode==='manualReady'
  const active=mode==='capture'||mode==='manual'
  const listening=mode==='capture'||mode==='ready'
  const title={
    setup:'Ready to sample',permission:'Waiting for access',ready:'Check your microphone',
    capture:'Breathe naturally',manualReady:'Ready to start',manual:'Tap at each change'
  }[mode]
  const sub={
    setup:'Microphone off',permission:'Check your browser prompt',ready:'Microphone on',
    capture:'Microphone on',manualReady:'Microphone off',manual:'Tap timing'
  }[mode]
  const main={
    setup:action('enable','Enable microphone','mic'),
    permission:'<p class="permission-prompt">Allow microphone access to continue.</p>',
    ready:action('start','Start on inhale','wind'),
    capture:action('mark','Mark first exhale (optional)','touch')+'<span class="mark-confirm" hidden>'+icon('check',20)+'First exhale marked</span>'+action('finish','Finish early','check'),
    manualReady:action('startTaps','Start on inhale','touch'),
    manual:action('tap','Tap on exhale','touch')
  }[mode]
  return `<div class="heading sample-head"><div><h1 tabindex="-1">Sample your breathing</h1>
      <p class="muted">${manual?'Time your natural rhythm without using a microphone.':'Estimate your inhale and exhale times. Microphone audio stays on this device.'}</p></div>
      ${mode==='setup' && !run?taskButton('begin',icon('waves',20)+'Before &amp; after','secondary'):''}</div>
    <div class="sample-columns">
      <section class="sample-console" aria-label="Sample controls">
        <div class="mic-state">${icon(manual?'touch':'mic',18)}${sub}</div>
        <strong id="sampleClock" role="timer">${clock(seconds)}</strong>
        <p class="sample-state" role="status" id="sampleState">${title}</p>
        <div class="sound-zone" aria-hidden="true">
          ${listening?`<div class="level-strip"><div id="staticLevel"></div></div>
          <svg id="soundMeter" viewBox="0 0 512 110" preserveAspectRatio="none">
            <path id="soundBars" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="3.5"/>
          </svg>`:`<div class="sensor-medal">${icon(manual?'touch':'mic',46)}</div>`}
        </div>
        <div class="sample-controls">
          <div class="sample-action">${main}</div>
          <div class="sample-secondary">
          ${mode==='setup'?action('manual','Tap instead','touch','subtle'):action('cancel','Cancel','','subtle')}
          ${mode==='manual'?action('finishTaps','Finish sample','','subtle'):''}
          </div>
        </div>
        ${active?'<div id="sampleTrack" aria-hidden="true"></div>':''}
      </section>
      <aside class="panel sample-card" id="sampleHelp">${instructions(mode,seconds,marked)}</aside>
    </div>
    ${notice(manual)}`
}

function errorView(reason){
  const [title,detail]=reasons[reason]||reasons.interrupted
  const direct=window.top!==window.self && ['blocked','denied','unsupported'].includes(reason)
  return `<section class="panel sample-card sample-error">
    <div class="sample-error-icon">${icon('mic',32)}</div>
    <h1 tabindex="-1">${title}</h1><p class="muted">${detail}</p>
    ${direct?'<a href="#sample" class="sample-inline" target="_blank" rel="noopener">Open Sample in a new tab</a>':''}
    <div class="actions">${action('reset','Try again','reset','primary')}${action('manual','Tap instead','touch','secondary')}</div>
    <p class="muted">Microphone off · No sample saved</p>
  </section>`
}

export function createSampler(root,apply,{isYoung,findPace,getSamples,saveSample,currentAssessment,assessmentAction}){
  const find=q=>root.querySelector(q)
  const control=key=>find('[data-sample="'+key+'"]')
  let mode='off', seconds=60, mic=null, guard=null, report=null, estimate=null
  let sampleEnd=null, natural=true
  let frames=[], levels=[], taps=[], startTime=0, marked=null, lastInput=0, deadline=0, lastLevel=-Infinity
  const pending=()=>['permission','ready','capture','manual'].includes(mode)
  const now=()=>performance.now()
  function release(){
    clearInterval(guard)
    mic?.close()
    mic=null
    levels=[]
    frames=[]
    taps=[]
    report=null
    estimate=null
    sampleEnd=null
    natural=true
  }
  function top(){
    root.querySelector('h1')?.focus({preventScroll:true})
    window.scrollTo(0,0)
  }
  function show(next){
    mode=next
    const run=currentAssessment()
    if(next==='setup' && run?.stage==='after' && run.pending){
      mode='comparison'
      root.innerHTML=assessmentBanner(run,true,true)+
        `<div class="heading sample-head"><h1 tabindex="-1">Your second sample</h1>
          <button class="secondary" data-sample="reset">Retake sample</button></div>
        <div class="comparison-slot"></div>`
      saveState()
      return
    }
    if(next==='setup' && ['retry','untimed'].includes(run?.stage)){
      root.innerHTML=assessmentBanner(run,true)
      return
    }
    const banner=run && ['setup','manualReady'].includes(next)?assessmentBanner(run,true):''
    root.innerHTML=banner+panel(mode,seconds,marked,run)
    if(mode==='capture'){
      control('mark').disabled=true
      control('finish').hidden=true
    }
    if(mode==='manual') control('finishTaps').hidden=true
  }
  function reset(){
    release()
    marked=null
    show('setup')
  }
  function fail(reason){
    release()
    mode='error'
    const run=currentAssessment()
    root.innerHTML=(run?assessmentBanner(run,true):'')+errorView(reason)
    top()
  }
  function leave(){
    if(mode==='off') return
    // Navigation clears the waveform immediately. An assessment can resume
    // in this tab from just the two timing summaries until the user ends it.
    const run=currentAssessment()
    if(report && !report.error && run){
      if(run.stage==='after') run.pending=summary()
      if(run.stage==='before'){
        run.stage='retry'
        run.before=summary()
        run.seconds=seconds
      }
    }
    release()
    mode='off'
    root.replaceChildren()
  }
  function interrupt(){
    if(pending()) fail('interrupted')
  }
  function review(){
    mode='review'
    showReview(root,report,edited=>results({...edited,canRestore:!!estimate}))
    top()
  }
  function summary(){
    const row=observation(report,sampleEnd)
    if(!natural) row.kind='other'
    return row
  }
  function saveState(){
    const run=currentAssessment()
    if(run){
      if(run.stage==='after') find('.comparison-slot').innerHTML=previewComparison(run,mode==='comparison'?run.pending:summary(),getSamples())
      return
    }
    const prior=getSamples().find(r=>r.end===sampleEnd)
    const saved=sameSample(prior,summary())
    find('[data-natural]').checked=natural
    find('[data-assess="choose"]').hidden=!natural
    control('save').textContent=saved?'Saved to Progress':prior?'Update saved sample':'Save to Progress'
    control('save').disabled=!!saved
    find('.save-note').textContent=saved?'Timing summary saved in this browser. View or delete it in Progress.':
      prior?'Your changes haven’t been saved yet.':'Save timing statistics, sample type and date on this browser. No audio is saved.'
  }
  function renderResults(){
    const run=currentAssessment()
    root.innerHTML=(run?assessmentBanner(run,true,true):'')+reportView(report,isYoung(),run?.stage)
    saveState()
  }
  function results(data){
    if(data.error && !data.trace) return fail(data.error)
    // Keep one identity through boundary corrections, re-labels and restores.
    sampleEnd??=Date.now()
    report=data
    if(data.error) return review()
    if(!estimate && ['peaks','taper'].includes(data.method)) estimate=data
    mode='results'
    renderResults()
    top()
  }
  function finish(){
    if(mode==='manual'){
      const duration=Math.min(seconds,(now()-startTime)/1000)
      const list=taps
      release()
      return results(tappedReport(list,duration))
    }
    if(mode!=='capture' || frames.length<10*hz) return
    const sample=frames
    release()
    results(analyzeBreaths(sample,marked))
  }
  function updateTime(elapsed){
    const clockEl=find('#sampleClock')
    const text=clock(seconds-elapsed)
    if(clockEl.textContent!==text) clockEl.textContent=text
    find('#sampleTrack').style.transform='scaleX('+Math.min(1,elapsed/seconds)+')'
  }
  function meter(){
    if(document.documentElement.dataset.motion==='off'){
      if(now()-lastLevel>=200){
        lastLevel=now()
        const level=Math.max(-88,...levels.slice(-5))
        find('#staticLevel').style.transform='scaleX('+Math.min(1,(level+88)/65)+')'
      }
      return
    }
    const size=85
    const first=levels.length-size
    let path=''
    for(let i=0;i<size;i++){
      const v=levels[i+first]??-96
      const h=Math.max(.6,Math.min(50,(v+88)*.88))
      path+='M'+(4+i*6)+' '+(55-h).toFixed(1)+'v'+(h*2).toFixed(1)
    }
    find('#soundBars').setAttribute('d',path)
  }
  function onFrame(frame){
    if(!mic || mic.closed) return
    lastInput=now()
    if(mode==='permission'){
      deadline=lastInput+45000
      show('ready')
      control('start').focus({preventScroll:true})
    }
    levels.push(frame.level)
    if(levels.length>85) levels.shift()
    if(mode==='ready'){
      meter()
      if(levels.length>=hz){
        const recent=levels.slice(-hz)
        const status=find('#sampleState')
        const hint=Math.max(...recent)<-83 ? 'Very quiet · try moving closer' :
          Math.max(...recent)>-6 ? 'Try moving slightly farther away' : 'Start with your next inhale'
        if(status.textContent!==hint) status.textContent=hint
      }
      return
    }
    if(mode!=='capture') return
    frames.push(frame)
    if(frames.length>=seconds*hz) return finish()
    const elapsed=frames.length/hz
    meter()
    updateTime(elapsed)
    const mark=control('mark')
    if(mark.disabled && elapsed>=.4){
      mark.disabled=false
      if(document.activeElement===document.body) mark.focus({preventScroll:true})
    }
    if(frames.length===10*hz){
      mark.hidden=true
      find('#sampleHelp').innerHTML=instructions('capture',seconds,true)
      find('.mark-confirm').hidden=true
      control('finish').hidden=false
    }
  }
  function check(){
    const t=now()
    if(document.hidden) return interrupt()
    if(mode==='manual'){
      const elapsed=(t-startTime)/1000
      if(elapsed>=seconds) return finish()
      updateTime(elapsed)
      return
    }
    if(!mic) return
    if(mode==='permission' && t>deadline) return fail('timeout')
    if(mode==='ready' && t>deadline) return fail('idle')
    if((mode==='ready'||mode==='capture') && t-lastInput>2500) return interrupt()
    if(mode==='capture' && t>deadline) interrupt()
  }
  function request(){
    if(mode!=='setup') return
    show('permission')
    deadline=now()+45000
    guard=setInterval(check,250)
    mic=new Microphone(onFrame,fail)
    mic.open()
    control('cancel')?.focus({preventScroll:true})
  }
  function begin(manual){
    startTime=now()
    deadline=startTime+seconds*1000+2200
    marked=null
    if(manual){
      taps=[0]
      show('manual')
      guard=setInterval(check,100)
      control('tap').focus({preventScroll:true})
    }else{
      frames=[]
      show('capture')
      meter()
    }
  }
  function tap(){
    const elapsed=(now()-startTime)/1000
    if(elapsed>=seconds) return finish()
    if(elapsed-taps.at(-1)<.4) return
    taps.push(elapsed)
    const count=Math.floor((taps.length-1)/2)
    control('tap').innerHTML=icon('touch',21)+(taps.length%2?'Tap on exhale':'Tap on inhale')
    find('#sampleState').textContent=count+' complete '+(count===1?'breath':'breaths')
    control('finishTaps').hidden=count===0
  }
  root.addEventListener('change',event=>{
    if(mode!=='results' || !event.target.matches('[data-natural]')) return
    natural=event.target.checked
    saveState()
  })
  root.addEventListener('click',event=>{
    const b=event.target.closest('button')
    if(!b || b.disabled || b.hidden) return
    if(b.dataset.assess){
      assessmentAction(b.dataset.assess,mode==='results'?summary():currentAssessment()?.pending,seconds)
      return
    }
    if(mode==='setup' && b.dataset.seconds){
      seconds=Number(b.dataset.seconds)
      show('setup')
      find('[data-seconds="'+seconds+'"]').focus({preventScroll:true})
      return
    }
    switch(b.dataset.sample){
      case 'enable': request();break
      case 'start': if(mode==='ready') begin(false);break
      case 'mark':
        if(mode!=='capture') return
        marked=frames.length/hz
        b.hidden=true
        find('.mark-confirm').hidden=false
        find('#sampleState').textContent='Keep breathing naturally'
        find('#sampleHelp').innerHTML=instructions(mode,seconds,true)
        break
      case 'finish':
      case 'finishTaps': finish();break
      case 'cancel': reset();top();break
      case 'reset': {
        const run=currentAssessment()
        if(run) delete run.pending
        reset();top();break
      }
      case 'manual':
        release()
        show('manualReady')
        control('startTaps').focus({preventScroll:true})
        break
      case 'startTaps': if(mode==='manualReady') begin(true);break
      case 'tap': if(mode==='manual') tap();break
      case 'review': if(mode==='results' && report.trace) review();break
      case 'back': if(mode==='review' && !report.error) results(report);break
      case 'restore': if(estimate) results(estimate);break
      case 'save': {
        if(mode!=='results') return
        if(saveSample(summary())) saveState()
        else find('.save-note').textContent='Couldn’t save in this browser. Your report is still open.'
        break
      }
      case 'pace': if(mode==='results') findPace(report.stats);break
      case 'apply': {
        const times=mode==='results' && !isYoung() && suggestedTimes(report)
        if(times) apply(times)
        break
      }
    }
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden) interrupt()})
  window.addEventListener('pagehide',()=>{if(pending() || report) reset()})
  document.addEventListener('keydown',event=>{
    if(event.key==='Escape' && pending()) {reset();top()}
    else if(event.key==='Escape' && mode==='review' && !report.error) results(report)
  })
  return {
    leave,interrupt,
    restart(duration){
      if(duration) seconds=duration
      reset()
      top()
    },
    refreshReport(){if(mode==='results') renderResults()},
    refreshSaved(){if(mode==='results'||mode==='comparison') saveState()},
    enter(inSession){
      if(inSession){
        if(mode==='busy') return
        release()
        mode='busy'
        root.innerHTML=`<div class="panel sample-card sample-error">
          <h1>Session in progress</h1>
          <p class="muted">Finish your current session before sampling so the guide’s sound cues won’t affect the microphone.</p>
          <a href="#breathe" class="primary">Return to session</a></div>`
      }else if(mode==='off'||mode==='busy'){
        if(currentAssessment()) seconds=currentAssessment().seconds
        reset()
      }
    }
  }
}
