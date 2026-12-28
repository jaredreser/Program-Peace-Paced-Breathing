import {test} from 'node:test'
import assert from 'node:assert/strict'
import {SoundFrames,framesPerSecond as hz} from '../dist/breath-signal.js'
import {analyzeBreaths,sampleStats} from '../dist/breath-analysis.js'
import {reportView,suggestedTimes,tappedReport} from '../dist/sample-report.js'

const near=(actual,target,tolerance=.2)=>assert.ok(Math.abs(actual-target)<tolerance,`${actual} expected near ${target}`)

// Deterministic broadband noise, with independent durations for the two
// airflow sounds and the quiet gaps. No recorded microphone audio in tests.
function simulate({rate=16000,duration=30,pace=[2,0,3,0],noise=.00035,amplitude=.025,mode='air',block=128,hum=0}={}){
  const out=[]
  const signal=new SoundFrames(rate,f=>out.push(f))
  let seed=45478,filter=0
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/2147483648-1
  }
  const cycle=pace.reduce((a,b)=>a+b,0)
  const data=new Float32Array(rate*duration)
  for(let i=0;i<data.length;i++){
    const t=i/rate, phase=t%cycle
    const exhale=phase>=pace[0]+pace[1]
    const u=exhale ? (phase-pace[0]-pace[1])/pace[2] : phase/pace[0]
    const shape=u<=1 ? Math.sin(Math.PI*u)**1.3 : 0
    filter=.73*filter+.27*random()
    const carrier=mode==='tone'?Math.sin(2*Math.PI*720*t):exhale?filter:random()
    data[i]=noise*random()+amplitude*(exhale?1.7:1)*carrier*shape+hum*Math.sin(2*Math.PI*60*t)
  }
  for(let i=0;i<data.length;i+=block) signal.push(data.subarray(i,i+block))
  assert.equal(out.length,hz*duration)
  return out
}
test('frequency bands follow the input sample rate without keeping raw audio',()=>{
  for(const rate of [8000,16000,44100,48000]){
    const out=simulate({mode:'tone',rate,noise:0,duration:1,block:173})
    assert.equal(out.length,hz)
    const f=out.at(-1)
    assert.equal(f.bands.indexOf(Math.max(...f.bands)),3)
    assert.deepEqual(Object.keys(f).sort(),['bands','clip','level','tone'])
    assert(f.tone>.85)
  }
})
test('inhale and exhale means come from a real sound envelope at common device rates',()=>{
  for(const rate of [16000,44100,48000]){
    const frames=simulate({rate,block:rate===16000?2048:128})
    const r=analyzeBreaths(frames,2)
    assert(!r.error,r.error)
    assert(r.checked)
    near(r.stats.inhale,2)
    near(r.stats.exhale,3)
    near(r.stats.rate,12)
    near(r.stats.period,5)
    assert(r.stats.count>=5 && r.stats.count<=6)
    assert.equal(r.trace.length,750)
    near(r.stats.variability,0)
  }
})
test('longer inhale, low-frequency hum and incomplete ending do not reverse the phases',()=>{
  const r=analyzeBreaths(simulate({duration:30,pace:[3.5,0,2,0],hum:.05}))
  assert(!r.error,r.error)
  assert.equal(r.stats.count,5)
  near(r.stats.inhale,3.5)
  near(r.stats.exhale,2)
  near(r.stats.rate,60/5.5)
  assert(!r.checked)
})
test('quiet gaps affect the overall rate without becoming prescribed holds',()=>{
  const r=analyzeBreaths(simulate({pace:[1.5,1.8,2,1.7],duration:60}))
  assert(!r.error,r.error)
  near(r.stats.period,7,.12)
  near(r.stats.inhale,1.5,.26)
  near(r.stats.exhale,2,.26)
  assert.equal(suggestedTimes(r)[1],0)
  assert.equal(suggestedTimes(r)[3],0)
})
test('one-second quiet gaps stay out of the two active phase averages',()=>{
  const r=analyzeBreaths(simulate({pace:[2,1,3,1],duration:60}),3)
  assert(!r.error,r.error)
  near(r.stats.period,7)
  near(r.stats.inhale,2,.25)
  near(r.stats.exhale,3,.25)
})
test('a long continuous pattern can still have a quiet turn at each end',()=>{
  const r=analyzeBreaths(simulate({pace:[12,0,14,0],duration:60}))
  assert(!r.error,r.error)
  assert.equal(r.stats.count,2)
  near(r.stats.inhale,12,.4)
  near(r.stats.exhale,14,.4)
  near(r.stats.rate,60/26,.04)
})
test('a brief sample can show one complete pair without inventing a second pair',()=>{
  const r=analyzeBreaths(simulate({pace:[3,0,4,0],duration:10}),3)
  assert(!r.error,r.error)
  assert.equal(r.stats.count,1)
  assert.equal(r.stats.variability,null)
  assert.equal(suggestedTimes(r),null)
  assert(!reportView(r).includes('Average inhale'))
  assert(!reportView(r).includes('Use this pace'))
})
test('no invented times for short, silent, constant, clipped and pure-tone input',()=>{
  assert.equal(analyzeBreaths([]).error,'short')
  assert.equal(analyzeBreaths(simulate({duration:9})).error,'short')
  assert.equal(analyzeBreaths(simulate({noise:0,amplitude:0})).error,'quiet')
  for(const [settings,error] of [[{amplitude:0,noise:.02},'flat'],[{amplitude:3},'loud'],[{mode:'tone'},'unclear']]){
    const r=analyzeBreaths(simulate(settings))
    assert.equal(r.error,error)
    assert(!r.stats)
    assert.equal(r.trace.length,30*hz)
    assert(r.trace.every(v=>Number.isFinite(v) && v>=0 && v<=1))
  }
})
test('an optional tap can confirm a turn but never change or veto the measured times',()=>{
  const f=simulate()
  const handsFree=analyzeBreaths(f)
  for(const tap of [.5,2,4.8,9]){
    const r=analyzeBreaths(f,tap)
    assert(!r.error)
    assert.equal(r.checked,tap===2)
    assert.deepEqual(r.cycles,handsFree.cycles)
  }
})
test('silence before the first audible inhale stays uncounted',()=>{
  const f=simulate()
  const silence=simulate({duration:2,noise:0,amplitude:0})
  const r=analyzeBreaths([...silence,...f])
  assert(!r.error)
  near(r.cycles[0].start,2,.3)
  near(r.stats.inhale,2)
  near(r.stats.exhale,3)
  near(r.stats.rate,12)
})
test('manual tap results use only complete pairs and preserve real variation',()=>{
  const r=tappedReport([0,2,5,8,11,13,18,19],20)
  assert(r.manual)
  assert.equal(r.stats.count,3)
  near(r.stats.inhale,7/3,.001)
  near(r.stats.exhale,11/3,.001)
  near(r.stats.period,6,.001)
  near(r.stats.variability,Math.sqrt(2/3),.001)
  assert.deepEqual(suggestedTimes(r),[2.3,0,3.7,0])
  assert(reportView(r).includes('Manual taps'))
  assert.equal(tappedReport([0,5],8).error,'taps')
  assert.equal(tappedReport([0,.1,2],8).error,'taps')
})
test('no rate when a following inhale is unavailable, no silent clamping in the pacer',()=>{
  const s=sampleStats([{inhale:2,exhale:2,period:null}])
  assert.equal(s.rate,null)
  assert.equal(s.period,null)
  assert.deepEqual(s.inhaleRange,[2,2])
  assert.equal(suggestedTimes(tappedReport([0,.6,2.1,2.7,4],5)),null)
})
