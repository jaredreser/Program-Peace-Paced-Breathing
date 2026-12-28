import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, presets, patternMs, Session, stats, validTimes } from '../dist/engine.js'
import { guidePoint } from '../dist/guide.js'

const close = (actual,expected) => assert.ok(Math.abs(actual-expected)<1e-7,actual+' expected '+expected)
const box = {times:[4,4,4,4],duration:300,cycles:null,preset:5}

test('live adjustment preserves the guided position through each of the four phases',()=>{
  for(let index=0; index<4; index++) {
    const s=new Session(box,100)
    const now=100 + 32000 + index*4000 + 1000
    const before=s.snapshot(now)
    const point=guidePoint(s.times,before.cursor)
    const times=[...s.times]
    times[index]=8
    const after=s.retime(times,now)
    assert.equal(after.index,index)
    assert.equal(after.fraction,.25)
    assert.equal(after.remaining,6)
    assert.equal(after.breaths,2)
    assert.equal(after.elapsed,before.elapsed)
    assert.equal(after.progress,before.progress)
    assert.equal(guidePoint(s.times,after.cursor).y,point.y)
    assert.equal(guidePoint(s.times,after.cursor).fill,point.fill)
    assert.equal(s.snapshot(now+5999).index,index)
    assert.equal(s.snapshot(now+6000).index,(index+1)%4)
    assert.equal(s.snapshot(now+6000).breaths,index===3?3:2)
    assert.equal(s.total,300000)
    assert.deepEqual(box.times,[4,4,4,4])
  }
})

test('editing a preceding or upcoming phase does not move the current phase',()=>{
  const s=new Session(defaults,0)
  const at=36750
  const before=s.snapshot(at)
  assert.equal(before.index,2)
  for(const next of [[1,12,6,4],[60,0,6,12.7],[6,20,6,0],[6,20,6,2]]) {
    const state=s.retime(next,at)
    assert.equal(state.index,2)
    assert.equal(state.breaths,3)
    close(state.fraction,before.fraction)
  }
  assert.equal(s.snapshot(40000).index,3)
  assert.equal(s.snapshot(42000).breaths,4)
  assert.equal(s.snapshot(48000).index,1)
  assert.equal(s.snapshot(68000).index,2)
})

test('both holds can be introduced, resized, skipped, and removed while active',()=>{
  const s=new Session(defaults,0)
  s.retime([4,5,6,5],1000)
  assert.equal(s.snapshot(4000).index,1)
  const inhaleEnd=s.retime([4,0,6,5],5500)
  assert.equal(inhaleEnd.index,2)
  assert.equal(inhaleEnd.fraction,0)
  assert.equal(inhaleEnd.breaths,0)
  assert.equal(s.snapshot(11500).index,3)
  const short=s.retime([4,0,6,.5],15500)
  assert.equal(short.index,3)
  close(short.fraction,.8)
  const exhaleEnd=s.retime(defaults.times,15500)
  assert.equal(exhaleEnd.index,0)
  assert.equal(exhaleEnd.fraction,0)
  assert.equal(exhaleEnd.breaths,1)
  assert.equal(s.snapshot(25500).breaths,2)
})

test('fixed-time long practice counts real cycles without retroactively applying new settings',()=>{
  const s=new Session(defaults,0)
  const a=s.retime([8,1,10,1],62000)
  assert.equal(a.remaining,4)
  assert.equal(s.total,300000)
  assert.equal(s.snapshot(78000).breaths,7)
  assert.equal(s.snapshot(77999).breaths,6)
  const log=s.record(600000,new Date())
  assert.equal(log.ms,300000)
  assert.equal(log.breaths,18)
  assert.equal(log.complete,true)
  assert.equal(log.name,'Custom')
  assert.deepEqual(log.initialTimes,defaults.times)
  assert.deepEqual(log.times,[8,1,10,1])
  assert.equal(stats([log]).all.breaths,18)
})

test('a cycle target follows the new pace with no extra cycles or backwards progress',()=>{
  const s=new Session({...defaults,cycles:3},0)
  const point = s.snapshot(12000)
  const after=s.retime([8,0,10,0],12000)
  assert.equal(s.total,44000)
  assert.equal(after.progress,point.progress)
  assert.equal(after.breaths,1)
  assert.equal(after.remaining,4)
  assert.equal(s.snapshot(26000).breaths,2)
  const before=s.snapshot(29000)
  const fast=s.retime([1,0,1,0],29000)
  assert.equal(fast.progress,before.progress)
  assert.equal(s.total,30625)
  assert.equal(s.snapshot(30624).breaths,2)
  const log=s.record(30625,new Date())
  assert.equal(log.breaths,3)
  assert.equal(log.complete,true)
  assert.equal(log.ms,30625)
})

test('removing the final hold completes the last requested cycle immediately',()=>{
  const s=new Session({...box,cycles:1},0)
  const end=s.retime([4,4,4,0],13000)
  assert.ok(end.complete)
  assert.equal(end.progress,1)
  assert.equal(end.breaths,1)
  assert.equal(s.total,13000)
  assert.equal(s.record(16000,new Date()).ms,13000)
  s.retime([4,4,4,4],16500)
  assert.equal(s.total,13000)
})

test('editing a paused session excludes all paused time even at a fractional target',()=>{
  const s=new Session({...defaults,cycles:1},0)
  s.pause(1234.6)
  const a=s.retime([3.1,0,1.2,0],70000)
  const b=s.snapshot(82000)
  assert.deepEqual(a,b)
  assert.equal(a.elapsed,1234.6)
  assert.equal(s.paused,true)
  s.resume(90000)
  const finish=90000 + s.total - s.accumulated
  assert.equal(s.snapshot(finish-1).breaths,0)
  const log=s.record(finish+1,new Date())
  assert.equal(log.breaths,1)
  assert.ok(log.complete)
  assert.equal(log.ms,Math.floor(1234.6 + 3100*(1-1234.6/4000) + 1200))
})

test('an exercise retains its identity, length, and completion credit after changes',()=>{
  const s=new Session({...defaults,duration:120},0,{id:'3.4'})
  s.retime([6,2,5,1],11000)
  s.retime(defaults.times,13000)
  assert.equal(s.originalPace,true)
  const early=s.record(22000,new Date())
  const finished=s.record(120000,new Date())
  const metrics=stats([early,finished]).all
  assert.equal(metrics.exerciseMs,142000)
  assert.equal(metrics.completed['3.4'],1)
  assert.deepEqual(finished.initialTimes,defaults.times)
})

test('repeated edits at every preset preserve completed breaths and do not restart a phase',()=>{
  for(const [preset,[,pattern]] of presets.entries()){
    if(!pattern) continue
    const s=new Session({...defaults,times:pattern,preset,cycles:500},0)
    let now=patternMs(pattern)*7+8
    for(let i=1;i<=600;i++){
      const t=[...s.times]
      const index=i%4
      t[index]=Math.max(i/10,index%2?0:1)
      now+=17.2
      const before=s.snapshot(now)
      const after=s.retime(t,now)
      assert.equal(after.index,before.index)
      assert.equal(after.breaths,before.breaths)
      close(after.fraction,before.fraction)
      close(after.progress,before.progress)
    }
    assert.equal(s.snapshot(s.total-1).breaths,499)
    assert.equal(s.record(s.total,new Date()).breaths,500)
  }
})
test('invalid timing inputs cannot corrupt an active session',()=>{
  const s=new Session(defaults,0)
  for(const times of [[0,1,1,0],[1,-1,1,0],[1,2,0,3],[1,1,1,60.1],[4,0,2.02,5],[NaN,1,2,3],null]){
    assert.equal(validTimes(times),false)
    assert.throws(()=>s.retime(times,1000),RangeError)
  }
  assert.equal(s.snapshot(1000).remaining,3)
})
