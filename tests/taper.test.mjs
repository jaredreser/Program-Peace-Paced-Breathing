import { test } from 'node:test'
import assert from 'node:assert/strict'
import { SoundFrames, framesPerSecond as hz } from '../dist/breath-signal.js'
import { analyzeBreaths } from '../dist/breath-analysis.js'
import { reportView, suggestedTimes } from '../dist/sample-report.js'
import { LiveWindow } from '../dist/live-feedback.js'

function near(actual,target,tolerance=.16){
  assert(Math.abs(actual-target)<tolerance,`${actual} expected near ${target}`)
}

// A steady level through the inhale, then a stronger onset fading back to,
// below or above that level. A low-pass carrier simulates a resonant mic.
// Exercise the live FFT, not a hand-drawn list of expected detections.
function airflow({rate=16000,duration=30,pace=[2,0,3,0],gain=5,tail=.08,bass=0,
                  exponential=false,attack=.001,variation=0,delay=0}={}){
  const frames=[]
  const meter=new SoundFrames(rate,f=>frames.push(f))
  const [inhale,gap,exhale,rest]=pace
  const period=inhale+gap+exhale+rest
  let seed=90287, low=0,mid=0,high=0
  function random(){
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/2147483648-1
  }
  const pcm=new Float32Array(duration*rate)
  for(let i=0;i<pcm.length;i++){
    const t=i/rate-delay
    const phase=t%period
    const fraction=(phase-inhale-gap)/exhale
    const decay=exponential ? tail**fraction : 1-fraction*(1-tail)
    const level=t<0 ? 0 : phase<inhale ? 1+variation*Math.sin(3.5*t) :
      fraction>=0 && fraction<1 ? gain*decay*Math.min(1,fraction*exhale/attack) : 0
    const x=random()
    low=.87*low+.13*x
    mid=.95*mid+.05*low
    high=.97*high+.03*mid
    const carrier=(1-bass)*x+bass*8*high
    pcm[i]=.00025*random()+.018*level*carrier
  }
  for(let i=0;i<pcm.length;i+=128) meter.push(pcm.subarray(i,i+128))
  return frames
}

test('the sample report distinguishes a slower rate from a proportionally longer exhale',()=>{
  for(const [pace,ratio,difference,rate] of [
    [[4,0,6,0],'1 : 1.50','Exhale 50% longer',6],
    [[5,0,7,0],'1 : 1.40','Exhale 40% longer',5],
    [[5,0,5,0],'1 : 1.00','About equal',6]
  ]){
    const result=analyzeBreaths(airflow({pace,duration:60}))
    const view=reportView(result)
    assert.ok(view.includes(ratio))
    assert.ok(view.includes(difference))
    near(result.stats.rate,rate)
    assert.deepEqual(suggestedTimes(result),pace)
  }
})

test('a resonant close microphone with a clear taper is not rejected as room noise',()=>{
  for(const rate of [16000,44100,48000]){
    const f=airflow({bass:.99,rate})
    if(rate===16000) assert(f.filter(v=>v.tone>.65).length>f.length*.24)
    const r=analyzeBreaths(f,4.6)
    assert.equal(r.method,'taper')
    assert(!r.checked)
    assert.equal(r.stats.count,5)
    near(r.stats.inhale,2)
    near(r.stats.exhale,3)
    near(r.stats.rate,12,.25)
    assert.deepEqual(analyzeBreaths(f,2).cycles,r.cycles)
    assert(reportView(r).includes('Adjust on waveform'))
  }
})

test('live sound timing is independent of the guide through repeated overlapping windows',()=>{
  const input=airflow({duration:30,pace:[2,0,3,0]})
  const live=new LiveWindow()
  for(let i=0;i<5;i++){
    for(const frame of input) live.push(frame,(live.time%(10*hz))/(10*hz))
    assert.ok(live.frames.length<=60*hz)
    assert.equal(live.guide.length,30*hz)
    assert.ok(live.stats)
    near(live.stats.inhale,2)
    near(live.stats.exhale,3)
    near(live.stats.rate,12)
    const traces=live.paths()
    for(const path of Object.values(traces)){
      assert.ok(path.length>100)
      assert.doesNotMatch(path,/NaN|Infinity/)
    }
  }
  live.reset()
  assert.deepEqual(live.paths(),{guide:'',estimate:'',sound:''})
  assert.equal(live.stats,null)
})

test('live estimates clear when the sound stops and do not follow guide-only input',()=>{
  const live=new LiveWindow()
  for(const frame of airflow({duration:20})) live.push(frame,0)
  assert.ok(live.stats)
  const silent={level:-120,clip:0,tone:0,bands:new Array(13).fill(-120)}
  for(let i=0;i<20*hz;i++) live.push(silent,i%100/100)
  assert.equal(live.stats,null)
  assert.equal(live.paths().estimate,'')
  assert.ok(live.paths().guide.length)
})

test('contiguous inhales survive the noise floor and two exhales never become one cycle',()=>{
  for(const settings of [
    {tail:.2},{tail:.4},{tail:.05,exponential:true},{gain:1.4,tail:.05},
    {gain:4,tail:.02,variation:.22,attack:.25},{delay:1.6}
  ]){
    const r=analyzeBreaths(airflow(settings))
    assert.equal(r.method,'taper',JSON.stringify(settings))
    near(r.stats.inhale,2)
    near(r.stats.exhale,3)
    near(r.stats.rate,12)
    near(r.cycles[0].start,settings.delay||0)
    assert(r.trace.length===hz*30)
    assert(r.cycles.length>=4)
  }
})

test('quiet gaps stay out of tapered phase lengths and remain in the cycle length',()=>{
  for(const [gap,rest] of [[.3,.4],[1,2],[0,.6],[.6,0]]){
    const r=analyzeBreaths(airflow({pace:[2,gap,3,rest]}))
    assert.equal(r.method,'taper')
    near(r.stats.inhale,2)
    near(r.stats.exhale,3)
    near(r.stats.period,5+gap+rest)
    near(r.cycles[0].outStart,2+gap)
  }
})

test('longer, varying and incomplete sample endings are measured independently',()=>{
  const slow=analyzeBreaths(airflow({duration:60,pace:[12,0,14,0]}))
  assert.equal(slow.stats.count,2)
  near(slow.stats.period,26)
  assert.deepEqual(suggestedTimes(slow),[12,0,14,0])
  const clip=airflow({duration:10,pace:[3,0,4,0]})
  const one=analyzeBreaths(clip)
  assert.equal(one.stats.count,1)
  near(one.stats.inhale,3)
  near(one.stats.exhale,4)
  assert(!suggestedTimes(one))
  const partial=analyzeBreaths(airflow({duration:10,pace:[4,0,9,0]}))
  assert(!partial.stats)
  assert.equal(partial.trace.length,hz*10)
  const varied=analyzeBreaths([...airflow({duration:10}),...clip,...airflow({duration:10})])
  assert(!varied.error)
  near(varied.cycles[2].inhale,3)
  near(varied.cycles[2].exhale,4)
})

test('a loud exhale cannot drown out a much softer, short inhale in the same cycle',()=>{
  for(const gain of [.03,.5]){
    const frames=[]
    const meter=new SoundFrames(16000,f=>frames.push(f))
    let seed=83127
    const noise=()=>{
      seed=(Math.imul(1664525,seed)+1013904223)>>>0
      return seed/2147483648-1
    }
    meter.push(Float32Array.from({length:16000*30},(_,i)=>{
      const phase=((i/16000)%1.6)/.8
      const airflow=Math.sin((phase%1)*Math.PI)**.6
      return noise()*.0001+(phase>1?gain:.0028)*airflow*noise()
    }))
    const r=analyzeBreaths(frames)
    assert(!r.error)
    assert.equal(r.stats.count,18)
    near(r.stats.inhale,.8)
    near(r.stats.exhale,.8)
    near(r.stats.rate,37.5,.3)
  }
})

test('a complete slow breath stays usable even in a shorter window',()=>{
  const r=analyzeBreaths(airflow({duration:30,pace:[12,0,14,0]}))
  assert.equal(r.stats.count,1)
  near(r.stats.inhale,12)
  near(r.stats.exhale,14)
  assert.equal(suggestedTimes(r),null)
})

test('a gradual attack on a resonant mic does not split a long exhale or count the cut-off one',()=>{
  const r=analyzeBreaths(airflow({pace:[4,0,6,0],bass:.99,variation:.22,attack:.15,tail:.025,exponential:true}))
  assert.equal(r.stats.count,2)
  near(r.stats.inhale,4,.2)
  near(r.stats.exhale,6,.2)
  near(r.stats.rate,6)
})
