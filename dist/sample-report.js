import { icon } from './icons.js'
import { validTimes, fmt } from './engine.js'
import { sampleStats } from './breath-analysis.js'
import { balanceView, ratio } from './balance.js'

const seconds=x=>x.toFixed(1)+' s'
const range=([low,high])=>low.toFixed(1)+'–'+seconds(high)
const rounded=x=>Math.round(x*10)/10

// A quiet interval is not proof that someone held their breath. Applying a
// sample transfers only the two measured durations, with no added holds.
export function suggestedTimes({stats}){
  const times=[rounded(stats.inhale),0,rounded(stats.exhale),0]
  return stats.count>=2 && validTimes(times) ? times : null
}

// Tap times alternate between the start of an inhale and an exhale. The next
// inhale closes the previous cycle. End-of-sample time never closes a phase.
export function tappedReport(taps,duration){
  const cycles=[]
  for(let i=0;i+2<taps.length;i+=2){
    const [start,outStart,end]=taps.slice(i,i+3)
    if(end>duration) break
    if(outStart-start<.4-1e-8 || end-outStart<.4-1e-8) return {error:'taps'}
    cycles.push({start,outStart,inhale:outStart-start,exhale:end-outStart,period:end-start})
  }
  if(!cycles.length) return {error:'taps'}
  return {duration,cycles,stats:sampleStats(cycles),manual:true}
}

export function phaseBlocks(cycles,duration){
  const blocks=[]
  const x=t=>Math.round(1000*t/duration)
  for(const c of cycles){
    for(const [phase,start,length] of [['in',c.start,c.inhale],['out',c.outStart,c.exhale]]){
      if(length>0) blocks.push(`<rect class="phase-${phase}" x="${x(start)}" width="${Math.max(1,x(start+length)-x(start)-1)}" height="100"/>`)
    }
  }
  return blocks.join('')
}

export function graph({duration,cycles=[],trace}){
  let wave=''
  if(trace){
    const point=(i,sign)=>(i*1000/(trace.length-1)).toFixed(2)+','+(50+sign*trace[i]*45).toFixed(1)
    const upper=trace.map((_,i)=>point(i,-1))
    const lower=trace.map((_,i)=>point(i,1)).reverse()
    wave=`<polygon fill="#fff" opacity=".86" points="${upper.join(' ')} ${lower.join(' ')}"/>`
  }
  const scale=Array.from({length:5},(_,i)=>'<span>'+fmt(duration*i/4)+'s</span>').join('')
  return `<div class="sample-key"><span>Inhale</span><span>Exhale</span><span>Uncounted</span></div>
    <div class="sample-plot"><svg class="sample-chart" aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
      <g class="phase-blocks">${phaseBlocks(cycles,duration)}</g>${wave}
    </svg></div>
    <div class="sample-scale" aria-hidden="true">${scale}</div>`
}

function metric(name,value,note,style){
  return `<div class="panel sample-metric ${style}">
    <span>${name}</span><strong>${value}</strong><small>${note}</small>
  </div>`
}
function balanceAdvice({inhale,exhale},young){
  if(young) return 'Let each breath take its own time. There’s no number to reach. Practice together with a trusted adult.'
  if(Math.abs(exhale/inhale-1)<.05) return 'The two phases are close in length. Keeping them even is fine. For a longer exhale, let the air out a little more slowly if that feels easy.'
  if(exhale>inhale) return 'You spent more time breathing out than in. If this felt easy, you can keep this rhythm. There’s no need to stretch it further.'
  return 'You spent more time breathing in than out. If you’d like to try a longer exhale, let the air out gently. Return to your natural rhythm if it feels forced.'
}

export function reportView(report,young=false,step=''){
  const {stats,cycles,manual,duration,checked}=report
  const {inhale,exhale,rate,count,period,variability}=stats
  const single=count===1
  const times=suggestedTimes(report)
  const edited=report.method==='marked'
  const adjusted=report.method==='adjusted'
  const source=manual?'Manual taps':edited?'Marked on waveform':adjusted?'Adjusted on waveform':'Microphone estimate · Experimental'
  const prefix=single?'':'Average '
  const label=count+(single?' breath':' breaths')
  const note=manual?'Taps measure the time between changes of direction, including any pauses.':
    edited?'These times use your marks. Pauses between marks count toward the previous phase.':
    adjusted?'These times use your adjusted boundaries. Gray areas are left out of the phase times.':
    (report.method==='taper'?'The estimate follows the steadier sounds into louder, fading exhales. ':'The first detected sound is labeled as an inhale. ')+
    (checked?'Your exhale tap matched the estimate. ':'')+
    'Check the colors against your breathing. Gray areas are left out of the phase times.'
  const rows=cycles.map((c,i)=>`<tr><th scope="row">${i+1}</th><td>${seconds(c.inhale)}</td><td>${seconds(c.exhale)}</td><td>${ratio(c.inhale,c.exhale)}</td><td>${c.period?seconds(c.period):'—'}</td></tr>`).join('')
  return `<div class="heading sample-head">
      <div><h1 tabindex="-1">${step==='before'?'Your first sample':step==='after'?'Your second sample':'Your breathing pattern'}</h1>
      <p class="muted">${source} · ${fmt(duration)} seconds · ${label} analyzed</p></div>
      <button class="secondary" data-sample="reset">${icon('reset',18)}${step?'Retake sample':'New sample'}</button>
    </div>
    ${step==='after'?'<div class="comparison-slot"></div>':''}
    ${count<3?'<p class="brief-sample">'+(single?'These times describe one complete breath.':'These averages cover two complete breaths.')+(duration<59?' Try 60 seconds for a more representative average.':'')+'</p>':''}
    <div class="sample-metrics">
      ${metric(single?'Inhale':prefix+'inhale',seconds(inhale),single?'One breath':'Range '+range(stats.inhaleRange),'in')}
      ${metric(single?'Exhale':prefix+'exhale',seconds(exhale),single?'One breath':'Range '+range(stats.exhaleRange),'out')}
      ${metric('Breaths per minute',rate?rate.toFixed(1):'—',period?seconds(period)+' per cycle':'Need another inhale','rate')}
    </div>
    <article class="panel sample-card sample-balance">
      ${balanceView(stats)}
      <div class="bal-advice">
        ${step?`<h2>${step==='before'?'Ready for practice?':'Check your second sample'}</h2>
        <p>Review the timings below. ${report.trace?'Adjust the waveform if a boundary looks off.':'Retake the sample if you missed a change.'}</p>
        ${step==='before'?'<button class="primary choose-practice" data-assess="choose">Choose practice</button>':''}`:
        `<h2>Reading your ratio</h2>
        <p>${balanceAdvice(stats,young)}</p>
        <label class="trend-opt"><input type="checkbox" data-natural checked>Include in my natural breathing trend</label>
        <div class="review-links">
          <button class="secondary" data-sample="save">Save to Progress</button>
          <button class="link" data-sample="pace">${young?'Practice tips':'Find my pace'}</button>
        </div>
        <p class="save-note" role="status"></p>
        <button class="link compare-from-sample" data-assess="choose">Use as my before sample</button>`}
      </div>
    </article>
    <div class="sample-columns result-columns">
      <article class="panel sample-card timeline">
        <h2>Breath by breath</h2>
        ${graph(report)}
        ${report.irregular?'<p class="brief-sample">The timing varied across breaths. Check for any missed transitions before using this pace.</p>':''}
        <p class="muted">${note}</p>
        ${report.trace?`<div class="review-links"><button class="secondary" data-sample="review">${icon('settings',18)}Adjust on waveform</button>
          ${report.canRestore?'<button class="link" data-sample="restore">Restore estimate</button>':''}</div>`:''}
        <details><summary>View individual times</summary>
        <div class="table-scroll"><table>
          <thead><tr><th scope="col">Breath</th><th scope="col">Inhale</th><th scope="col">Exhale</th><th scope="col">In : out</th><th scope="col">Cycle</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <p class="muted">A cycle runs from the start of one inhale to the start of the next, including quiet gaps. The rate uses only these intervals.</p></details>
      </article>
      <article class="panel sample-card sample-summary">
        <h2>Timing details</h2>
        <dl>
          <div><dt>Difference</dt><dd>${seconds(Math.abs(exhale-inhale))}</dd></div>
          <div><dt>Average cycle</dt><dd>${period?seconds(period):'—'}</dd></div>
          <div><dt>Cycle variation</dt><dd>${variability!==null?seconds(variability):'—'}</dd></div>
        </dl>
        <p class="muted">Variation is the standard deviation of at least three cycle lengths.</p>
        ${young||step?'':times?`<div class="use-sample"><p>Set the guide to ${seconds(times[0])} in and ${seconds(times[2])} out, with both holds at zero.</p>
          <button class="primary" data-sample="apply">${icon('curve')}Use this pace</button></div>`:
          single?'':`<p class="brief-sample">The guide supports inhales and exhales from 1 to 60 seconds. You can choose a comfortable pace in Session Setup.</p>`}
      </article>
    </div>
    <p class="sample-privacy">${icon('lock',17)}<span>${manual?'No microphone was used.':'Microphone off. No audio was saved.'} Only summaries you save stay in Progress. The full report clears when you leave. For breathing practice only.</span></p>`
}
