import { icon } from './icons.js'
import { durationLabel, fmt, validTimes, rate, presets } from './engine.js'
import { ratio, rateOf, readSamples, sampleMethod, sameSample } from './balance.js'

// Only timing summaries move between the three steps. The session clock,
// guide counts and sound trace are never sources of measured breath timing.
export function makePair(before,after,practiceMs){
  if(!before || !after || after.end<=before.end) return null
  const pair=readSamples([{...before,kind:'before'},
    {...after,kind:'after',beforeEnd:before.end,practiceMs}])
  return pair.length===2?{before:pair[1],after:pair[0]}:null
}

export function pairedSamples(rows){
  const before=new Map(rows.filter(r=>r.kind==='before').map(r=>[r.end,r]))
  return rows.filter(r=>r.kind==='after' && before.has(r.beforeEnd))
    .map(after=>({before:before.get(after.beforeEnd),after}))
}
export function storePair(rows,pair){
  // A correction or a retake replaces the original pair on explicit save.
  return readSamples([pair.before,pair.after,...rows.filter(r=>r.beforeEnd!==pair.before.end)])
}
export function hasPair(rows,pair){
  return pair && rows.some(r=>sameSample(r,pair.before)) && rows.some(r=>sameSample(r,pair.after))
}
export function removeSample(rows,end){
  const row=rows.find(r=>r.end===end)
  const first=row?.beforeEnd||end
  return rows.filter(r=>r.end!==first && r.beforeEnd!==first)
}

const count=r=>r.count+(r.count===1?' breath':' breaths')
export const channel=r=>r.method==='tap'?'taps':'microphone'
const sampleCaption=r=>sampleMethod(r)+' · '+count(r)+(r.duration?' · '+fmt(r.duration)+' s':'')
const phaseRatio=r=>r.exhale/r.inhale
const measures=[
  ['Breaths/min',rateOf,'',1],
  ['Inhale',r=>r.inhale,' s',1],
  ['Exhale',r=>r.exhale,' s',1],
  ['In : out',phaseRatio,'',2],
  ['Cycle variation',r=>r.variability,' s',2]
]
export function delta(a,b,digits=1,unit=''){
  if(!Number.isFinite(a) || !Number.isFinite(b)) return '—'
  const difference=Number((b-a).toFixed(digits))
  if(!difference) return 'Same'
  return (difference<0?'−':'+')+Math.abs(difference).toFixed(digits)+unit
}

export function comparisonHeadline(before,after){
  const rates=rateOf(before) && rateOf(after)
  const a=rates?rateOf(before):before.exhale
  const b=rates?rateOf(after):after.exhale
  const change=Number((b-a).toFixed(1))
  if(!change) return rates?'Similar breathing rates in both samples':'Similar exhale times in both samples'
  const amount=fmt(Math.abs(change))
  if(!rates) return 'Exhales averaged '+amount+' s '+(change>0?'longer':'shorter')+' after practice'
  return amount+(change>0?' more':' fewer')+(amount==='1'?' breath':' breaths')+' per minute after practice'
}

// Both mean breaths start at zero on a shared seconds axis. Arc height is
// schematic. There is no measured volume or interpolation of missing gaps.
export function breathOverlay(before,after){
  const length=Math.max(before.inhale+before.exhale,after.inhale+after.exhale)
  const x=seconds=>Number((seconds/length*800).toFixed(2))
  const path=row=>{
    let d='M0 94'
    for(let i=1;i<=96;i++){
      const fraction=i/48
      const time=fraction<=1?fraction*row.inhale:row.inhale+(fraction-1)*row.exhale
      d+='L'+x(time)+' '+(52+42*Math.cos(Math.PI*fraction)).toFixed(2)
    }
    return d
  }
  return `<div class="breath-overlay" aria-hidden="true">
      <div class="live-key"><span>Before</span><span>After</span></div>
      <svg viewBox="0 0 800 104" preserveAspectRatio="none" fill="none">
        <path d="M0 52H800M200 0V104M400 0V104M600 0V104" stroke="#cbeaff40"/>
        <path class="after-arc" d="${path(after)}"/><path class="before-arc" d="${path(before)}"/>
      </svg>
      <div class="live-axis"><span>0 s</span><span>${fmt(length/2)} s</span><span>${fmt(length)} s</span></div>
    </div>`
}

export function comparisonTable({before,after}){
  const missing=!rateOf(before)||!rateOf(after)
  const mixed=channel(before)!==channel(after)
  const short=Math.min(before.count,after.count)<3
  const varied=before.duration && after.duration && Math.abs(before.duration-after.duration)>3
  const name=after.practiceMs?durationLabel(after.practiceMs/1000)+' guided practice':'Untimed practice'
  const text=(r,read,unit,digits)=>{
    const value=read(r)
    if(!Number.isFinite(value)) return '—'
    return read===phaseRatio?ratio(r.inhale,r.exhale):value.toFixed(digits)+unit
  }
  return `<div class="comparison-body">
    <p class="compare-sub">${name} · Two natural samples</p>
    <h3 class="compare-headline">${comparisonHeadline(before,after)}</h3>
    ${breathOverlay(before,after)}
    <p class="compare-note">Each curve rises for the average inhale and falls for the exhale. The height is illustrative. Uncounted gaps are omitted.</p>
    <div class="pair-counts">
      <span><b>Before</b>${sampleCaption(before)}</span>
      <span><b>After</b>${sampleCaption(after)}</span>
    </div>
    <table class="pair-table">
      <thead><tr><th scope="col">Measure</th><th scope="col">Before</th><th scope="col">After</th><th scope="col">Change</th></tr></thead>
      <tbody>${measures.map(([label,read,unit,digits])=>`<tr>
        <th scope="row">${label}</th>
        <td>${text(before,read,unit,digits)}</td><td>${text(after,read,unit,digits)}</td>
        <td>${delta(read(before),read(after),digits,unit)}</td>
      </tr>`).join('')}</tbody>
    </table>
    ${mixed||short||varied?`<p class="pair-warning">${mixed?'The two samples use different methods. ':''}${varied?'The sample lengths differ. ':''}${short?'At least one sample has fewer than three breaths. ':''}Treat the differences as a rough observation.</p>`:''}
    <p class="compare-note">Change is after minus before. The ratio compares exhale time per second of inhale. ${missing?'Rate needs two inhale starts. ':''}Variation needs three timed cycles. A single comparison can vary naturally.</p>
  </div>`
}

const stepTitle=['Before','Practice','After']
export function steps(n){
  return `<ol class="assessment-steps" aria-label="Assessment progress">${stepTitle.map((t,i)=>
    `<li ${i===n?'aria-current="step"':''} class="${i<n?'past':''}"><span>${i<n?icon('check',15):i+1}</span>${t}</li>`).join('')}</ol>`
}
export const taskButton=(key,text,style='primary')=>`<button type="button" class="${style}" data-assess="${key}">${text}</button>`
export function assessmentIntro(){
  return `<div class="panel journey-intro">
    <div class="journey-icon">${icon('waves',27)}</div>
    <div><h2>Before &amp; after</h2><p>Sample your natural breathing, practice, then compare another sample.</p></div>
    ${taskButton('begin','Start assessment','secondary')}
  </div>`
}

export function assessmentBanner(run,inSampler=false,results=false){
  const before=run.stage==='before'
  const after=run.stage==='after'
  const practicing=run.stage==='practice'
  const natural=run.stage==='untimed'
  const title=run.pending?'Comparison ready':before?'Before practice':after?'After practice':natural?'Take a few easy breaths':practicing?'Practice in progress':'Ready to practice'
  const help=run.pending?'Reopen your two timing summaries in this tab.':before?'Take a relaxed sample before following any guide. Keep this tab open for both samples.':
    after?'Let the guide go. Breathe naturally in the same position. Try the same method and duration as before.':
    natural?'Follow the prompts below with a trusted adult. Continue when you’re ready.':
    practicing?'A second sample follows this session.':'Your first timing summary is ready. Choose a practice when you feel comfortable.'
  const action=before||after ? inSampler?'':taskButton('resume',run.pending?'Review comparison':before?'Take first sample':'Take second sample'):
    natural?taskButton('untimedDone','Finish practice'):practicing?'':taskButton('retry','Choose practice')
  return `<section class="panel journey-banner${results?' result-steps':''}">
    <div class="journey-top">${steps(before?0:after?2:1)}${!practicing?taskButton('exit','End assessment','link'):''}</div>
    ${results?'':`<div class="journey-main"><div><h2>${title}</h2><p>${help}</p>
      ${after?`<p class="first-description">Before · ${sampleCaption(run.before)}</p>`:''}</div>${action}</div>`}
  </section>`
}

export function previewComparison(run,row,rows){
  const pair=makePair(run.before,row,run.practiceMs)
  if(!pair) return '<p class="brief-sample">This sample needs to be later than the first. Check the device clock and try again.</p>'
  const saved=hasPair(rows,pair)
  const prior=rows.some(r=>r.beforeEnd===pair.before.end)
  return `<article class="panel comparison-result">
    <h2>Your before &amp; after</h2>
    ${comparisonTable(pair)}
    <div class="pair-actions">
      ${saved?taskButton('view','View in Progress'):taskButton('savePair',prior?'Update comparison':'Save comparison')}
      ${taskButton('done','Done','secondary')}
    </div>
    <p class="compare-note" role="status">${saved?'Comparison saved in this browser.':prior?'The earlier comparison is still saved. Update to replace it.':'Save both timing summaries in this browser. Only the first goes into your natural trend.'}</p>
  </article>`
}

export function practiceChoices(row,config,young){
  if(young) return {choices:[],html:`<p class="muted">Try the flower and bubble prompts with a trusted adult. Take your time, without a countdown or holds. Then sample again.</p>
    <div class="actions"><button data-action="dismiss" class="secondary">Back</button><button data-action="untimed" class="primary">Practice together</button></div>`}
  const sample=[+row.inhale.toFixed(1),0,+row.exhale.toFixed(1),0]
  const choices=[['Current guide',config.times,config.preset]]
  if(row.count>=2 && validTimes(sample) && sample.join()!==config.times.join()) choices.push(['Match my sample',sample,presets.length-1])
  const gentle=presets.findIndex(([name])=>name==='Gentle Pace')
  if(!choices.some(([,times])=>times.join()===presets[gentle][1].join())) choices.push(['Gentle Pace',presets[gentle][1],gentle])
  return {choices,html:`<p class="muted">Choose a comfortable rhythm. You can adjust it as you go. Stop if you feel dizzy or short of breath.</p>
    <fieldset class="practice-length"><legend>Practice time</legend>
    ${[1,3,5].map(n=>`<label><input type="radio" name="assessLength" value="${n}" ${n===5?'checked':''}><span>${n} min</span></label>`).join('')}</fieldset>
    <fieldset class="practice-options"><legend>Breathing pace</legend>
      ${choices.map(([name,times],i)=>`<label><input type="radio" name="assessPace" value="${i}" ${i===0?'checked':''}>
      <span><b>${name}</b><small>${fmt(times[0])} s in · ${fmt(times[2])} s out · ${rate(times)} breaths/min</small>
      <small>${times[1]||times[3]?'Holds of '+fmt(times[1])+' s and '+fmt(times[3])+' s':'No holds'}</small></span></label>`).join('')}
    </fieldset>
    <p class="compare-note">The guide saves your session as usual. You decide whether to save the two samples at the end.</p>
    <div class="actions"><button data-action="dismiss" class="secondary">Back</button><button data-action="guided" class="primary">Start practice</button></div>`}
}
