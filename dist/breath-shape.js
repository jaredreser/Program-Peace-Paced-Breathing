import { framesPerSecond as hz } from './breath-signal.js'

const mean=a=>a.reduce((s,v)=>s+v,0)/a.length
const frame=s=>Math.round(s*hz)
const shortest=frame(.52)
function around(x,i,n){
  return x.slice(Math.max(0,i-n),i+n+1)
}

// Keep the same level signal as the meter. Discard one-frame spikes before
// searching for sustained steps. Subtracting a noise floor here can remove
// an entire steady inhale when the two phases run into each other.
function attacks(x){
  const half=frame(.24)
  const sorted=[...x].sort((a,b)=>a-b)
  const crest=sorted[Math.floor(.87*x.length)]
  const rise=x.map((_,i)=>i<shortest || i+shortest>x.length ? 0 :
    mean(x.slice(i,i+half))-mean(x.slice(i-half,i)))
  const edges=[]
  for(let i=shortest;i+shortest<=x.length;i++){
    if(rise[i]<1.8 || rise[i]<Math.max(...around(rise,i,shortest))) continue
    if(edges.length && i-edges.at(-1)<shortest) continue
    const before=mean(x.slice(i-shortest,i-4))
    const high=mean(x.slice(i+2,i+half+2))
    // Ignore small local swells far below the prominent peaks.
    if(high-before>=1.6 && (high>crest-4 || high-before>7)) edges.push(i)
  }
  return edges
}

// Fit a straight fall followed by a constant section. A linear amplitude
// taper curves in decibels, while an exponential taper is straight in dB.
// Fit both representations in one pass over possible change points.
function fitTurn(x,a,b,terminal,previousInhale){
  const from=a+frame(.2), end=b-(terminal?0:4)
  if(end-from<2*shortest-4) return null
  let sum=0, squares=0
  for(let i=from;i<end;i++){
    sum+=x[i]
    squares+=x[i]**2
  }
  const models=[0,1].map(()=>({total:0,sq:0,cross:0}))
  let best=null
  const head=mean(x.slice(a+2,a+8))
  for(let i=from;i<end-shortest+2;i++){
    const n=i-from+1, m=end-i-1
    const value=x[i]
    sum-=value
    squares-=value**2
    let loss=Infinity
    for(let k=0;k<models.length;k++){
      const model=models[k]
      const v=k===0 ? value : 10**((value-head)/20)
      model.total+=v
      model.sq+=v*v
      model.cross+=v*(n-1)
      if(n<shortest-5) continue
      const cov=model.cross-model.total*(n-1)/2
      if(cov>=0) continue
      const residual=model.sq-model.total**2/n-12*cov**2/(n*(n*n-1))
      const scale=k===0?1:8.686*n/model.total
      loss=Math.min(loss,Math.max(0,residual)*scale**2)
    }
    if(!Number.isFinite(loss)) continue
    const flat=Math.max(0,squares-sum**2/m)
    const cost=(loss+flat)/(n+m)
    // The last bit of a taper can meet the plateau at the very same level.
    // Break near-ties using the previous inhale. Cap the contribution so
    // an audible change wins, even if this breath is much longer or shorter.
    const delta=(b-i-1-previousInhale)/hz
    const lossWithTiming=cost+(terminal ? 0 : .25*Math.min(1,delta**2))
    if(!best || lossWithTiming<best.lossWithTiming)
      best={cut:i+1,cost,lossWithTiming,flat:sum/m,spread:Math.sqrt(flat/m)}
  }
  if(!best) return null
  const {cost,flat,spread}=best
  let cut=best.cut
  // A soft tail may dip below the next inhale. A distinct rise out of
  // that valley gives a better boundary than the fitted line alone.
  let rise=6
  const left=Math.max(a+shortest,best.cut-frame(.8))
  const right=Math.min(b-shortest,best.cut+frame(.8))
  for(let i=left;i<=right;i++){
    const after=mean(x.slice(i,i+5))
    const step=after-mean(x.slice(i-5,i))
    if(step>rise && Math.abs(after-flat)<4) {rise=step;cut=i}
  }
  const fade=x.slice(a+2,cut)
  const width=Math.max(3,Math.floor(fade.length/4))
  const drop=mean(fade.slice(0,width))-mean(fade.slice(-width))
  // Require both an actual fall and a sustained, quieter next section.
  // A cut-off fade at the end of a recording is not a new inhale.
  if(head-flat<1.4 || drop<2 || spread>2.7 || Math.sqrt(cost)>Math.min(2.6,drop*.43)) return null
  if(!terminal && mean(x.slice(b+2,b+8))-flat<1.4) return null
  const tail=x.slice(cut,end)
  const k=Math.floor(tail.length/3)
  const drift=mean(tail.slice(0,k))-mean(tail.slice(-k))
  if(drift>Math.max(terminal ? .45 : 2.5,1.65*spread)) return null
  if(terminal && tail.length<frame(.9)) return null
  return {cut,flat,cost}
}

// Connect a loud onset to the next one only if the level actually tapers
// and then settles. Each intervening inhale is measured independently.
// No fixed inhale/exhale ratio or hard timing constraint from a tap.
function matchTurns(x){
  const edges=attacks(x)
  const cycles=[]
  let start=0
  for(let i=0;i<edges.length;i++){
    const a=edges[i]
    if(a-start<shortest) continue
    const before=mean(x.slice(a-shortest,a-4))
    const head=mean(x.slice(a+2,a+8))
    let fit=null
    for(let j=i+1;j<=edges.length;j++){
      const b=edges[j]??x.length
      if(b-a>frame(40)) break
      const peak=b<x.length ? mean(x.slice(b+2,b+8)) : null
      if(peak!==null && peak<Math.max(head-6,before+1.4)) continue
      const candidate=fitTurn(x,a,b,j===edges.length,a-start)
      if(!candidate || Math.abs(before-candidate.flat)>6) continue
      // A small swell inside the fade may also pass the onset test.
      // Prefer a clean fit ending at a comparably prominent next onset.
      const mismatch=peak===null ? 6 : Math.abs(peak-head)
      const score=Math.sqrt(candidate.cost)+.42*mismatch
      if(!fit || score<fit.score) fit={...candidate,j,score}
    }
    if(!fit) continue
    if(start===0){
      // Skip any initial silence without dropping the whole sample.
      const initial=edges.slice(0,i).filter(t=>t<a-shortest && mean(x.slice(t-6,t))<before-5)
      start=initial.at(-1)??0
    }
    const plateau=x.slice(start+2,a-4)
    const base=mean(plateau)
    const steady=Math.sqrt(mean(plateau.map(v=>(v-base)**2)))<2.7 &&
      Math.max(...plateau)<base+9
    if(steady && head-base>=1.5) cycles.push({start,out:a,next:fit.cut})
    // Even if the preceding inhale was missed, a well-defined turn is
    // an independent anchor. Resume here instead of losing every later pair.
    start=fit.cut
    i=fit.j-1
  }
  return cycles
}

// Close a quiet gap for shape matching only if both edges are steep.
// Keep the original indices so silence never extends either active phase.
function voicedIndices(x){
  const indices=[]
  for(let i=0;i<x.length;i++){
    if(i>=3 && x[i-3]-x[i]>9){
      let j=i+1
      while(j<x.length && x[j]<x[i]+6) j++
      if(j<x.length && x[j]-x[j-1]>5 && j-i<=frame(4)){
        i=j
      }
    }
    indices.push(i)
  }
  return indices
}

export function taperedBreaths(levels){
  const x=levels.map((_,i)=>{
    const part=around(levels,i,1).sort((a,b)=>a-b)
    return part[1]
  })
  const indices=voicedIndices(x)
  const turns=matchTurns(indices.map(i=>x[i]))
  const snap=i=>{
    for(const delta of [0,-1,1,-2,2,-3,3,-4,4,-5,5]){
      const k=i+delta
      if(k>0 && indices[k]-indices[k-1]>1) return k
    }
    return i
  }
  return turns.map(t=>{
    const start=snap(t.start),out=snap(t.out),next=snap(t.next)
    return {
      start:indices[start]/hz,
      inhale:(indices[out-1]+1-indices[start])/hz,
      outStart:indices[out]/hz,
      exhale:(indices[next-1]+1-indices[out])/hz,
      period:(indices[next]-indices[start])/hz
    }
  })
}
