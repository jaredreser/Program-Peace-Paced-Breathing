import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Session,defaults} from '../dist/engine.js'
import {combine,sessionSummary,ratio,comparison,sampleSummary,sameSample,readSamples} from '../dist/balance.js'
import {tappedReport,reportView} from '../dist/sample-report.js'

const save=(session,t)=>session.record(t,new Date(1700000000000))
const simple={...defaults,cycles:1}
const equal=(a,b,tolerance=1e-9)=>assert.ok(Math.abs(a-b)<=tolerance,a+' expected '+b)

test('ratios normalize the inhale first and percentages compare against inhale',()=>{
  assert.equal(ratio(4,6),'1 : 1.50')
  assert.equal(comparison(4,6),'Exhale 50% longer')
  assert.equal(ratio(5,7),'1 : 1.40')
  assert.equal(comparison(5,7),'Exhale 40% longer')
  assert.equal(ratio(4,3),'1 : 0.75')
  assert.equal(comparison(4,3),'Exhale 25% shorter')
  assert.equal(comparison(3,3.001),'About equal')
  assert.equal(comparison(4,4.5),'Exhale 13% longer')
})

test('taps, per-breath and summary all use the same orientation and unrounded inputs',()=>{
  const report=tappedReport([0,4,10,12,16],16)
  const text=reportView(report)
  assert.match(text,/Exhale 67% longer/)
  assert.ok(text.includes(ratio(3,5)))
  assert.ok(text.includes(ratio(4,6)))
  assert.ok(text.includes(ratio(2,4)))
  assert.match(text,/Use this pace/)
  const child=reportView(report,true)
  assert.doesNotMatch(child,/Use this pace|Find my pace/)
  assert.match(child,/Practice together/)
  assert.ok(child.includes(ratio(3,5)))
  const one=reportView(tappedReport([0,4,6],6))
  assert.match(one,/Exhale 50% shorter/)
  assert.match(one,/one complete breath/)
})

test('summary whitelists only the timing fields, corrects in place and ignores invalid storage',()=>{
  const report={...tappedReport([0,2,5,7,10],10),trace:[1,2],raw:[1,2],gender:'private'}
  const row=sampleSummary(report,400)
  assert.deepEqual(row,{end:400,count:2,inhale:2,exhale:3,method:'tap'})
  assert.ok(sameSample(row,sampleSummary(report,400)))
  assert.ok(!sameSample(row,{...row,exhale:2}))
  assert.equal(sampleSummary({...report,manual:false,method:'taper'},400).method,'mic')
  assert.equal(sampleSummary({...report,manual:false,method:'adjusted'},400).method,'adjusted')
  assert.equal(sampleSummary({...report,manual:false,method:'marked'},400).method,'marked')
  const later={...row,end:500}
  assert.deepEqual(readSamples([null,{...row,gender:'discard'},later,{...row,end:-1},
    {...row,method:'constructor'},{...row,method:'<script>'},{...row,count:NaN},{...row,exhale:Infinity},
    {...row,inhale:0},{...row,inhale:'4'},{...row,count:.5}]),[later,row])
  assert.deepEqual(readSamples({}),[])
})

test('history combines total durations per breath and never averages ratios',()=>{
  const avg=combine([{count:1,inhale:2,exhale:6},null,{count:3,inhale:4,exhale:4}])
  assert.deepEqual(avg,{count:4,inhale:3.5,exhale:4.5})
  assert.equal(ratio(avg.inhale,avg.exhale),'1 : 1.29')
  assert.equal(combine([null]),null)
  assert.equal(combine([]),null)
})

test('legacy timing can be inferred only for unedited sessions with full cycles',()=>{
  const old={breaths:4,times:[2,2,3,4]}
  assert.deepEqual(sessionSummary(old),{count:4,inhale:2,exhale:3})
  assert.equal(sessionSummary({...old,breaths:0}),null)
  assert.equal(sessionSummary({...old,initialTimes:defaults.times}),null)
  for(const phaseMs of [null,'bad',[1],[8000,0],[9000,62000],[Infinity,2],[9000,'6000']])
    assert.equal(sessionSummary({...old,ms:44000,phaseMs}),null)
})

test('session totals exclude both holds, partial breaths and time paused',()=>{
  const s=new Session({...defaults,times:[4,2,6,3]},0)
  s.pause(4000)
  s.resume(60000)
  assert.equal(sessionSummary(save(s,70000)),null)
  const r=save(s,98000) // 42 seconds of active practice and two full cycles
  assert.deepEqual(r.phaseMs,[8000,12000])
  assert.deepEqual(sessionSummary(r),{count:2,inhale:4,exhale:6})
})

test('multiple live edits retain completed time and the elapsed part of the current phase',()=>{
  const s=new Session({...simple,cycles:3},0)
  s.retime([8,0,10,0],12000) // first 4/6, then 2 seconds of a 4-second inhale
  s.retime([1,0,1,0],29000) // second 6/10, third 3s in and 5/8 of 1s left
  const second=save(s,29500)
  assert.deepEqual(second.phaseMs,[10000,16000])
  assert.deepEqual(save(s,30625).phaseMs,[13625,17000])
  const avg=sessionSummary(save(s,30625))
  equal(avg.inhale,13.625/3)
  equal(avg.exhale,17/3)
})

test('retiming exhale while paused and restoring a past phase keeps guided seconds',()=>{
  const s=new Session(simple,0)
  s.pause(7000)
  s.retime([1,4,2,1],50000)
  s.retime([8,0,8,0],51000)
  s.resume(70000)
  assert.deepEqual(save(s,74000).phaseMs,[4000,7000])
})

test('skipping a final hold closes the breath once, including edited phases only',()=>{
  const s=new Session({...simple,times:[4,4,4,4]},0)
  s.retime([4,0,4,4],6000)
  s.retime([3,0,8,4],8000)
  s.retime([3,0,8,0],13000)
  const r=save(s,54000)
  assert.equal(r.breaths,1)
  assert.deepEqual(r.phaseMs,[4000,6000])
  assert.deepEqual(sessionSummary(r),{count:1,inhale:4,exhale:6})
})

test('changing multiple phases in both directions never transforms previous breaths',()=>{
  const s=new Session({...defaults,cycles:45},0)
  let seed=705
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  let t=0,expected=[0,0],partial=[0,0]
  // Independent integrator advances to phase boundaries, or stops for an edit.
  while(!s.snapshot(t).complete){
    const state=s.snapshot(t)
    const untilChange=(1-state.fraction)*s.times[state.index]*1000
    const delta=Math.min(500+random()*5200,untilChange)
    if(state.index%2===0) partial[state.index/2]+=delta
    t+=delta
    if(Math.abs(t-s.total)<1e-5) t=s.total
    if(delta<untilChange){
      const times=Array.from({length:4},(_,i)=>Math.round((i%2?random()*3:1+random()*6)*10)/10)
      s.retime(times,t)
    }
    const row=save(s,t)
    if(row.breaths>state.breaths){
      expected=expected.map((ms,i)=>ms+partial[i])
      partial=[0,0]
    }
    row.phaseMs.forEach((ms,i)=>equal(ms,expected[i],.501))
    if(row.breaths) assert.ok(sessionSummary(row))
  }
  assert.equal(save(s,t).breaths,45)
})
