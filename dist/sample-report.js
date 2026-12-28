import { icon } from './icons.js'
import { validTimes, fmt } from './engine.js'
import { sampleStats } from './breath-analysis.js'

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
    if(outStart-start<.4 || end-outStart<.4) return {error:'taps'}
    cycles.push({start,outStart,inhale:outStart-start,exhale:end-outStart,period:end-start})
  }
  if(!cycles.length) return {error:'taps'}
  return {duration,cycles,stats:sampleStats(cycles),manual:true}
}

function graph({duration,cycles,trace}){
  const blocks=[]
  const x=t=>Math.round(1000*t/duration)
  for(const c of cycles){
    for(const [phase,start,length] of [['in',c.start,c.inhale],['out',c.outStart,c.exhale]]){
      blocks.push(`<rect class="phase-${phase}" x="${x(start)}" width="${Math.max(1,x(start+length)-x(start)-1)}" height="100"/>`)
    }
  }
  let wave=''
  if(trace){
    const heights=trace.map(v=>Math.min(45,v*36))
    const upper=heights.map((h,i)=>`${i*1000/trace.length},${50-h}`)
    const lower=heights.map((h,i)=>`${i*1000/trace.length},${50+h}`).reverse()
    wave=`<polygon fill="#fff" opacity=".86" points="${upper.join(' ')} ${lower.join(' ')}"/>`
  }
  const scale=Array.from({length:5},(_,i)=>'<span>'+fmt(duration*i/4)+'s</span>').join('')
  return `<div class="sample-key"><span>Inhale</span><span>Exhale</span><span>Uncounted</span></div>
    <svg class="sample-chart" aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
      ${blocks.join('')}${wave}
    </svg>
    <div class="sample-scale" aria-hidden="true">${scale}</div>`
}

function metric(name,value,note,style){
  return `<div class="panel sample-metric ${style}">
    <span>${name}</span><strong>${value}</strong><small>${note}</small>
  </div>`
}
export function reportView(report){
  const {stats,cycles,manual,duration,checked}=report
  const {inhale,exhale,rate,count,period,variability}=stats
  const single=count===1
  const times=suggestedTimes(report)
  const source=manual?'Manual taps':'Microphone estimate · Experimental'
  const prefix=single?'':'Average '
  const label=count+(single?' breath':' breaths')
  const note=manual?'Taps measure the time between changes of direction, including any pauses.':
    'The first sound is labeled as an inhale. '+(checked?'Your first exhale mark matched the next sound. ':'')+
    'A missed sound can reverse the labels. Gray areas include longer quiet gaps and unfinished breaths. Very soft breathing can make the times look shorter.'
  const difference=Math.abs(rounded(exhale)-rounded(inhale))
  const comparison=difference<.05?'Your inhales and exhales averaged the same length.':
    `Your ${exhale>inhale?'exhales':'inhales'} averaged ${seconds(difference)} longer than your ${exhale>inhale?'inhales':'exhales'}.`
  const rows=cycles.map((c,i)=>`<tr><th scope="row">${i+1}</th><td>${seconds(c.inhale)}</td><td>${seconds(c.exhale)}</td><td>${c.period?seconds(c.period):'—'}</td></tr>`).join('')
  return `<div class="heading sample-head">
      <div><h1 tabindex="-1">Your breathing pattern</h1>
      <p class="muted">${source} · ${fmt(duration)} seconds · ${label} analyzed</p></div>
      <button class="secondary" data-sample="reset">${icon('reset',18)}New sample</button>
    </div>
    ${count<3?'<p class="brief-sample">'+(single?'Only one complete breath was detected. These times describe that breath.':'Only two complete breaths were detected.')+' Try 60 seconds for a more representative average.</p>':''}
    <div class="sample-metrics">
      ${metric(single?'Inhale':prefix+'inhale',seconds(inhale),single?'One breath':'Range '+range(stats.inhaleRange),'in')}
      ${metric(single?'Exhale':prefix+'exhale',seconds(exhale),single?'One breath':'Range '+range(stats.exhaleRange),'out')}
      ${metric('Breaths per minute',rate?rate.toFixed(1):'—',period?seconds(period)+' per cycle':'Need another inhale','rate')}
    </div>
    <div class="sample-columns result-columns">
      <article class="panel sample-card timeline">
        <h2>Breath by breath</h2>
        ${single?'':'<p class="sample-comparison">'+comparison+'</p>'}
        ${graph(report)}
        <p class="muted">${note}</p>
        <details><summary>View individual times</summary>
        <div class="table-scroll"><table>
          <thead><tr><th scope="col">Breath</th><th scope="col">Inhale</th><th scope="col">Exhale</th><th scope="col">Cycle</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>
        <p class="muted">A cycle runs from the start of one inhale to the start of the next, including quiet gaps. The rate uses only these intervals.</p></details>
      </article>
      <article class="panel sample-card sample-summary">
        <h2>Timing details</h2>
        <dl>
          <div><dt>Inhale to exhale</dt><dd>1 : ${(exhale/inhale).toFixed(2)}</dd></div>
          <div><dt>Average cycle</dt><dd>${period?seconds(period):'—'}</dd></div>
          <div><dt>Cycle variation</dt><dd>${variability!==null?seconds(variability):'—'}</dd></div>
        </dl>
        <p class="muted">Variation is the standard deviation of at least three cycle lengths.</p>
        ${times?`<div class="use-sample"><p>Set the guide to ${seconds(times[0])} in and ${seconds(times[2])} out, with both holds at zero.</p>
          <button class="primary" data-sample="apply">${icon('curve')}Use this pace</button></div>`:
          single?'':`<p class="brief-sample">The guide supports inhales and exhales from 1 to 60 seconds. You can choose a comfortable pace in Session Setup.</p>`}
      </article>
    </div>
    <p class="sample-privacy">${icon('lock',17)}<span>${manual?'No microphone was used.':'Microphone off. No audio was saved.'} This report clears when you leave. For breathing practice only.</span></p>`
}
