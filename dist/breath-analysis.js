import { framesPerSecond as hz } from './breath-signal.js'

const avg=a=>a.reduce((s,v)=>s+v,0)/a.length
function quantile(array,q){
  const s=[...array].sort((a,b)=>a-b)
  return s[Math.floor(q*(s.length-1))]
}
function smooth(x,radius){
  return x.map((_,i)=>avg(x.slice(Math.max(0,i-radius),i+radius+1)))
}
const deviation=x=>{
  const mean=avg(x)
  return Math.sqrt(avg(x.map(v=>(v-mean)**2)))
}

// Combine frequency bands relative to their own noise floors. A steady fan,
// a low rumble or a big DC offset can dominate the raw microphone level.
function envelope(frames){
  const channels=frames[0].bands.map((_,i)=>{
    const signal=smooth(frames.map(f=>Math.max(-98,f.bands[i])),2)
    const floor=quantile(signal,.08)
    const range=quantile(signal,.9)-floor
    const weight=Math.min(1,Math.max(0,(range-2)/10))**2
    return {signal,floor,weight,range}
  })
  const weights=channels.reduce((s,c)=>s+c.weight,0)
  if(weights<.32) return null
  const relative=[]
  const sound=smooth(frames.map((_,i)=>{
    let total=0, signed=0
    for(const c of channels){
      const excess=Math.max(0,Math.min(c.range+5,c.signal[i]-c.floor))
      total+=c.weight*excess**2
      signed+=c.weight*(c.signal[i]-c.floor)
    }
    relative.push(signed/weights)
    return Math.sqrt(total/weights)
  }),2)
  const bottom=quantile(sound,.07)
  const contrast=quantile(sound,.90)-bottom
  const values=sound.map(v=>Math.max(0,(v-bottom)/Math.max(contrast,1)))
  return {values,contrast,relative:smooth(relative,2)}
}

// A deep trough between two sustained sounds can separate flowing phases
// even when the room never goes silent.
function splitPeaks(level,start,end,spans){
  const side=Math.round(.48*hz)
  const high=Math.max(...level.slice(start,end))
  let best=.54, cut=-1, left=0
  for(let i=start+side;i<end-side;i++){
    left=Math.max(left,level[i-side])
    if(level[i]>level[i-1] || level[i]>level[i+1] || level[i]>.45 || left<.34) continue
    const right=Math.max(...level.slice(i+side,end))
    const weaker=Math.min(left,right)
    if(weaker<.34) continue
    const value=level[i]/weaker
    if(value<best) {best=value;cut=i}
  }
  if(cut!==-1){
    splitPeaks(level,start,cut,spans)
    splitPeaks(level,cut,end,spans)
  }else if(high>=.30 && end-start>=Math.round(.48*hz)){
    spans.push({start:start/hz,end:end/hz,peak:high})
  }
}
function segments(level,relative){
  const spans=[]
  let start=-1, end=0
  for(let i=0;i<=level.length;i++){
    if(level[i]>=.12){
      if(start<0) start=i
      end=i+1
    }
    if(start>=0 && (i-end>=.19*hz || i===level.length)){
      splitPeaks(level,start,end,spans)
      start=-1
    }
  }
  // Quiet changes of direction are often softer than the middle of a breath.
  // Share short transitions. Leave long gaps unassigned, never infer a hold.
  for(let i=0;i<spans.length;i++){
    const current=spans[i], next=spans[i+1]
    if(i===0 && current.start<.8) current.start=0
    if(!next) break
    const gap=next.start-current.end
    const shorter=Math.min(current.end-current.start,next.end-next.start)
    const a=Math.round(current.end*hz),b=Math.round(next.start*hz)
    // During a long, continuous breath even the quietest percentile can
    // include airflow. A brief dip well below it marks a turn. A sustained
    // quiet plateau near the noise floor should stay outside both phases.
    const quiet=level.slice(a,b).filter(v=>v<.04).length/hz
    const plateau=quiet>=Math.max(.36,.2*shorter,.7*gap) && Math.min(...relative.slice(a,b))>-1.2
    const transition=Math.min(Math.max(1.35,.22*shorter),Math.max(.42,.7*shorter))
    if(!plateau && gap<=transition){
      const boundary=(next.start+current.end)/2
      current.end=boundary
      next.start=boundary
    }else{
      // Include the shoulders of a fading sound only while they remain
      // distinguishable from the noise floor.
      while(next.start-current.end>.36 && level[Math.round(current.end*hz)]>.04) current.end+=1/hz
      while(next.start-current.end>.36 && level[Math.round(next.start*hz)-1]>.04) next.start-=1/hz
    }
  }
  return spans
}

export function sampleStats(cycles){
  const ins=cycles.map(c=>c.inhale)
  const outs=cycles.map(c=>c.exhale)
  const lengths=cycles.map(c=>c.period).filter(v=>v>0)
  const mean=lengths.length ? avg(lengths) : null
  return {
    inhale:avg(ins),exhale:avg(outs),
    inhaleRange:[Math.min(...ins),Math.max(...ins)],
    exhaleRange:[Math.min(...outs),Math.max(...outs)],
    count:cycles.length,period:mean,
    rate:mean ? 60/mean : null,
    variability:lengths.length>=3 ? deviation(lengths) : null
  }
}

// Input is a run of consecutive sound features, anchored by the person's
// first inhale. Direction is inferred from alternation, never from loudness.
export function analyzeBreaths(frames,firstExhale=null){
  const duration=frames.length/hz
  if(duration<10) return {error:'short'}
  const levels=frames.map(f=>f.level)
  if(quantile(levels,.95)<-86) return {error:'quiet'}
  // Strong, concentrated blasts across the capsule can swamp quieter phases.
  const high=quantile(levels,.90)
  const blasts=high>-24 && high-quantile(levels,.1)>40 && avg(frames.map(f=>f.tone))>.28
  if(blasts || avg(frames.map(f=>f.clip))>.003 || frames.filter(f=>f.clip>.01).length>frames.length*.04)
    return {error:'loud'}
  const trace=envelope(frames)
  if(!trace || trace.contrast<4.8) return {error:'flat'}
  const {values}=trace
  const active=frames.filter((_,i)=>values[i]>.28)
  if(!active.length || avg(active.map(f=>f.tone))>.48 || active.filter(f=>f.tone>.65).length>active.length*.24)
    return {error:'noise'}
  const spans=segments(values,trace.relative)
  if(spans.length<2) return {error:'few'}
  if(spans[0].start>1.4) return {error:'start'}
  if(firstExhale!==null){
    const expected=spans[1].start
    if(Math.abs(expected-firstExhale)>Math.min(1.3,Math.max(.55,firstExhale*.32))) return {error:'mark'}
  }
  const cycles=[]
  for(let i=0;i+1<spans.length;i+=2){
    const a=spans[i], b=spans[i+1], next=spans[i+2]
    if(b.end>duration-.08) break // a cut-off exhale cannot contribute to the average
    cycles.push({
      start:a.start, inhale:a.end-a.start, outStart:b.start,
      exhale:b.end-b.start,period:next ? next.start-a.start : null
    })
  }
  if(cycles.length<(duration<20?1:2)) return {error:'few'}
  const stats=sampleStats(cycles)
  if(stats.period && (stats.period<1.65 || stats.period>30)) return {error:'noise'}
  const lengths=[cycles.map(c=>c.inhale),cycles.map(c=>c.exhale),cycles.map(c=>c.period).filter(Boolean)]
  if(cycles.length>=2 && lengths.some(d=>d.length>1 && deviation(d)/avg(d)>.37)) return {error:'unclear'}
  const audible=cycles.reduce((s,c)=>s+c.inhale+c.exhale,0)
  if(audible<duration*.28 || (stats.period && (stats.inhale+stats.exhale)/stats.period<.45)) return {error:'unclear'}
  return {duration,cycles,stats,trace:values,checked:firstExhale!==null}
}
