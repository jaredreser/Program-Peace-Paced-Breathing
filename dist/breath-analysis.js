import { framesPerSecond as hz } from './breath-signal.js'
import { taperedBreaths } from './breath-shape.js'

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

function alternatingBreaths(spans,duration){
  const cycles=[]
  for(let i=0;i+1<spans.length;i+=2){
    const a=spans[i], b=spans[i+1], next=spans[i+2]
    if(b.end>duration-.08) break // a cut-off exhale cannot contribute to the average
    cycles.push({
      start:a.start, inhale:a.end-a.start, outStart:b.start,
      exhale:b.end-b.start,period:next ? next.start-a.start : null
    })
  }
  return cycles
}

// Use the live meter levels for review even when spectral segmentation is
// inconclusive. Increase the contrast without flattening a steady inhale.
function waveform(levels){
  const low=quantile(levels,.02)
  const range=Math.max(8,quantile(levels,.99)-low)
  return levels.map(v=>Math.min(1,Math.max(.04,.15+.82*(v-low)/range)))
}

function inconsistent(cycles,limit){
  return ['inhale','exhale','period'].some(key=>{
    const times=cycles.map(c=>c[key]).filter(Boolean)
    return times.length>1 && deviation(times)/avg(times)>limit
  })
}

// When one direction is much louder, quick inhales can get absorbed
// into longer runs of sound. Check for quieter, sustained airflow between
// successive high peaks before interpreting two peaks as one breath.
function alternatingLevels(db,middle,high){
  const cutoff=middle+.42*(high-middle)
  const runs=[]
  for(let i=0;i<db.length;i++){
    if(db[i]<cutoff) continue
    const last=runs.at(-1)
    if(last && i-last.end<.16*hz) last.end=i+1
    else runs.push({start:i,end:i+1})
  }
  const peaks=runs.filter(r=>r.end-r.start>=.32*hz)
  if(peaks.length<3 || peaks[0].start<.4*hz) return null
  const floor=quantile(db,.06)
  const cycles=[]
  for(let i=0;i<peaks.length;i++){
    const {start,end}=peaks[i]
    const previous=peaks[i-1]?.end??0
    const low=db.slice(previous,start)
    if(end>db.length-3 || low.length<.4*hz) continue
    const soft=quantile(low,.7)
    const loud=quantile(db.slice(start,end),.5)
    if(soft-floor<3 || loud-soft<15) continue
    // Trim a sustained quiet patch on either side of the soft sound.
    // Ignore the first and last frames, which can bleed in from the peaks.
    let left=3,right=low.length-3
    const threshold=Math.min(floor+5,soft-4)
    while(left<right && low[left]<threshold) left++
    while(right>left && low[right-1]<threshold) right--
    const a=previous+(left>=.32*hz ? left : 0)
    const b=start-(low.length-right>=.32*hz ? low.length-right : 0)
    if(b-a<.4*hz) continue
    const last=cycles.at(-1)
    if(last && Math.abs(last.outStart+last.exhale-previous/hz)<.001)
      last.period=a/hz-last.start
    cycles.push({start:a/hz,inhale:(b-a)/hz,outStart:start/hz,
      exhale:(end-start)/hz,period:null})
  }
  // The start tap anchors this interpretation. If the first strong peak
  // has no softer lead-in it could itself be the inhale.
  if(cycles.length<peaks.length*.75 || cycles[0].outStart!==peaks[0].start/hz) return null
  const typical=quantile(cycles.map(c=>c.inhale),.5)
  const reliable=cycles.filter(c=>c.inhale<=2*typical)
  return reliable.length>=peaks.length*.75 && !inconsistent(reliable,.4) ? reliable : null
}

// Scaling every phase to the loudest peaks can hide a distinct inhale.
// Also look for softer, separate sounds against a local four-second baseline.
function closeMicBreaths(levels,duration){
  const db=smooth(levels,2)
  const high=quantile(db,.9), middle=quantile(db,.5)
  if(high-middle<18) return null
  const distinct=alternatingLevels(smooth(levels,1),middle,high)
  if(distinct) return distinct
  if(high<-40 || high-middle<28) return null
  const relative=db.map((v,i)=>v-quantile(db.slice(Math.max(0,i-2*hz),i+2*hz+1),.1))
  const activity=relative.map(v=>Math.max(0,(v-4)/20))
  const cycles=alternatingBreaths(segments(activity,relative),duration)
  return cycles.length && !inconsistent(cycles,.4) ? cycles : null
}

export function analyzeBreaths(frames,firstExhale=null){
  const duration=frames.length/hz
  if(duration<10) return {error:'short'}
  const levels=frames.map(f=>f.level)
  const high=quantile(levels,.95)
  if(high<-105) return {error:'quiet'}
  const trace=waveform(levels)
  const review=error=>({duration,trace,error})
  if(avg(frames.map(f=>f.clip))>.025) return review('loud')

  // A steady inhale and a falling exhale can form ONE continuous sound.
  // Look for that shape before trying to pair distinct sounds, otherwise
  // consecutive exhales can be mistaken for opposite phases of one breath.
  const turns=taperedBreaths(levels)
  const coverage=turns.reduce((s,c)=>s+c.period,0)/duration
  const first=turns[0]
  const singleTurn=first && first.start<1.5 && Math.min(first.inhale,first.exhale)>.15*first.period
  const balanced=turns.every(c=>Math.min(c.inhale,c.exhale)>.12*c.period)
  const shaped=balanced && coverage>=.35 && (turns.length>=2 || singleTurn) &&
    !inconsistent(turns,.45) && (coverage>=.6 || first.start<1.5)
  let cycles=turns
  if(!shaped){
    const signal=envelope(frames)
    if(!signal || signal.contrast<4.8) return review(high<-86?'quiet':'flat')
    // A resonant close microphone can concentrate most of its power in
    // a few bins. Only screen for a nearly pure tone on sustained peaks.
    const peaks=frames.filter((_,i)=>signal.values[i]>.65)
    const tones=peaks.filter(f=>f.tone>.8 && f.bands.filter(b=>b>f.level-23).length<=2)
    if(tones.length>.7*peaks.length) return review('unclear')
    cycles=alternatingBreaths(segments(signal.values,signal.relative),duration)
    const local=closeMicBreaths(levels,duration)
    if(local && local.length>=cycles.length) cycles=local
    if(!cycles.length) return review('few')
  }
  const stats=sampleStats(cycles)
  const irregular=inconsistent(cycles,.28)
  const audible=cycles.reduce((s,c)=>s+c.inhale+c.exhale,0)
  if(!shaped){
    const fraction=stats.period ? (stats.inhale+stats.exhale)/stats.period : audible/duration
    // Sparse sounds barely above the floor may be only one audible phase.
    // Offer the waveform for review instead of silently halving the rate.
    const sparse=fraction<.62 && quantile(levels,.5)-quantile(levels,.08)<3 &&
      quantile(levels,.9)-quantile(levels,.08)<16
    if(sparse || audible<duration*.27 || inconsistent(cycles,.4) ||
        (stats.period && (stats.period<1.45 || fraction<.44))) return review('unclear')
  }

  // A tap is an optional cross-check. Its timing never vetoes the audio.
  const checked=firstExhale!==null &&
    Math.abs(cycles[0].outStart-firstExhale)<=Math.min(1.3,Math.max(.55,firstExhale*.32))
  return {duration,cycles,stats,trace,checked,method:shaped?'taper':'peaks',irregular}
}
