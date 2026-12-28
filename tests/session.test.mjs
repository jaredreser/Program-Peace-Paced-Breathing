import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaults, presets, position, Session, stats, patternMs, localDay, shiftedDay, totalMs, rate, clock, durationLabel } from '../dist/engine.js'

test('Easy Pace gives 30 full breaths in five minutes',()=>{
  assert.equal(totalMs(defaults),300000)
  assert.equal(rate(defaults.times),'6')
  const s=new Session(defaults,0)
  assert.equal(s.record(345678,new Date()).breaths,30)
  assert.equal(s.elapsed(345678),300000)
})
test('skips zero holds and keeps fill linear',()=>{
  for (const [ms,index,fill] of [[0,0,0],[2000,0,.5],[4000,2,1],[7000,2,.5],[10000,0,0]]){
    const p=position(defaults.times,ms)
    assert.equal(p.index,index)
    assert.equal(p.fill,fill)
  }
})
test('no accumulated timing drift for every pattern after 500 cycles',()=>{
  for (const times of [...presets.slice(0,-1).map(p=>p[1]),[1.3,.1,2.7,.9],[60,60,60,60]]){
    const end=patternMs(times)*500
    assert.equal(position(times,end).breaths,500)
    assert.equal(position(times,end-1).breaths,499)
    let time=end
    for (let i=0;i<4;i++){
      if(!times[i]) continue
      const p=position(times,time)
      assert.equal(p.index,i)
      assert.equal(p.remaining,Math.ceil(times[i]))
      assert.equal(p.fill,[0,1,1,0][i])
      time+=Math.round(times[i]*1000)
      assert.equal(position(times,time-1).remaining,1)
    }
  }
})
test('pause excludes inactive time across repeated interruptions',()=>{
  const s=new Session({...defaults,cycles:2},123)
  s.pause(4123)
  assert.equal(s.elapsed(99000),4000)
  s.resume(100000)
  assert.equal(s.elapsed(101000),5000)
  s.pause(106000)
  assert.equal(s.record(200000,new Date()).breaths,1)
  s.resume(250000)
  assert.equal(s.elapsed(260000),20000)
  assert.ok(s.record(260000,new Date()).complete)
})
test('partial cycles and short sessions retain only active time',()=>{
  const s=new Session({...defaults, duration:3},0)
  const r=s.record(3010,new Date())
  assert.equal(r.breaths,0)
  assert.equal(r.ms,3000)
  assert.ok(r.complete)
  assert.equal(durationLabel(60),'1 min')
  assert.equal(durationLabel(0),'0 sec')
  assert.equal(clock(59.8),'01:00')
})
test('streaks, milestones and the previous seven local dates',()=>{
  const now=new Date(2026,2,11,13)
  const sessions = [-11,-10,-9,-8,-5,-2,-1,-1,0].map(offset=>{
    const s=new Session({...defaults,cycles:1},0,{id:'4.2'})
    return s.record(10000,shiftedDay(now,offset))
  })
  const a=stats(sessions,now)
  assert.equal(a.all.sessions,9)
  assert.equal(a.today.sessions,1)
  assert.equal(a.all.completed['4.2'],9)
  assert.equal(a.all.exerciseMs,90000)
  assert.equal(a.level,1)
  assert.equal(a.goal,10)
  assert.equal(a.longest,4)
  assert.equal(a.streak,3)
  assert.deepEqual(a.week.map(x=>x.ms),[0,10000,0,0,10000,20000,10000])
  assert.equal(stats(sessions,shiftedDay(now,1)).streak,3)
  assert.equal(stats(sessions,shiftedDay(now,2)).streak,0)
  const more=[...sessions,{...sessions.at(-1),date:localDay(now),complete:false}]
  assert.equal(stats(more,now).level,2)
  assert.equal(stats(more,now).all.completed['4.2'],9)
  assert.equal(stats([],now).level,1)
  assert.equal(stats([],now).streak,0)
})
