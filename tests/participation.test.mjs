import { test } from 'node:test'
import assert from 'node:assert/strict'
import { challengeState, checkIn, pathway, challengeView } from '../dist/challenge.js'
import { nextPace, responseName, coachCard } from '../dist/coach.js'
import { localDay, shiftedDay, validTimes } from '../dist/engine.js'
import { exercises } from '../dist/exercises.js'

const start=new Date(2026,1,23,13)
const date=n=>localDay(shiftedDay(start,n))
const blank={start:date(0),manual:[]}
const complete=n=>({date:date(n),complete:true,breaths:3})
test('only one challenge credit for a date with repeated sessions or manual check-ins',()=>{
  const records=[complete(-1),complete(0),complete(0),{...complete(2),complete:false},{...complete(3),breaths:0},complete(7)]
  const data={...blank,manual:[date(0),date(0),date(1),'bad',date(7)]}
  const state=challengeState(data,records,shiftedDay(start,4))
  assert.deepEqual(state.dates,[date(0),date(1)])
  assert.equal(state.day,3)
  assert.equal(state.done,false)
  const changed=challengeState(checkIn(state),records,shiftedDay(start,4))
  assert.equal(changed.done,true)
  assert.equal(changed.count,3)
  assert.equal(changed.day,3)
  const back=challengeState(checkIn(changed),records,shiftedDay(start,4))
  assert.deepEqual(back.dates,state.dates)
  assert.equal(challengeState(null,records),null)
  assert.equal(challengeState({start:'2026-02-30'},records),null)
  assert.equal(challengeState({start:'<img>'},records),null)
})

test('all 30 prompts lead to real exercises, badges persist across breaks and caps hold',()=>{
  assert.equal(pathway.length,30)
  assert.equal(new Set(pathway.map(p=>p[1])).size,30)
  for(const [id] of pathway) assert(exercises.some(e=>e.id===id))
  const records=[]
  for(let i=1;i<=30;i++){
    const n=(i-1)*2
    const when=shiftedDay(start,n)
    const state=challengeState(blank,records,when)
    assert.equal(state.count,i-1)
    assert.equal(state.day,i)
    assert.ok(state.exercise)
    assert.equal(state.finished,false)
    records.push(complete(n))
    const after=challengeState(blank,records,when)
    assert.ok(after.done)
    assert.equal(after.count,i)
    assert.equal(!!after.badge,[1,7,14,21,30].includes(i))
    assert.equal(after.finished,i===30)
  }
  const done=challengeState(blank,[...records,complete(61)],shiftedDay(start,62))
  assert.equal(done.count,30)
  assert.ok(done.finished)
  assert.ok(challengeView(done,false,false).includes('All five badges'))
  assert.equal(challengeState(blank,records.slice(1),shiftedDay(start,62)).count,29)
})

test('untimed options stay available, no duplicate guided starts during a session',()=>{
  const state=challengeState(blank,[],start)
  assert.match(challengeView(state,true,false),/Practice together/)
  assert.match(challengeView(state,false,false),/Using the Metronome/)
  assert.doesNotMatch(challengeView(state,false,true),/data-challenge="today"/)
  assert.doesNotMatch(challengeView(challengeState(blank,[complete(0)],start),false,false),/data-challenge="check"/)
})

const rated=(feel,times=[4,0,6,0],end=10)=>({end,feel,times,breaths:8})
test('pace suggestions require explicit ratings and never derive from exercise targets',()=>{
  const records=[rated('bad'),rated('constructor'),rated(undefined),{...rated('fast'),exercise:'0.0'},{...rated('slow'),breaths:0}]
  assert.equal(nextPace(records),null)
  assert.equal(responseName({feel:'<img>'}),'')
  assert.equal(coachCard(null,[4,0,6,0]),'')
  const repeat=nextPace([rated('good')])
  assert.deepEqual(repeat.times,[4,0,6,0])
  assert.equal(coachCard(repeat,[4,0,6,0]),'')
})

test('a prior comfortable pace wins when it is close and in the requested direction',()=>{
  const last=rated('fast')
  const history=[rated('good',[4.2,0,6.2,0],3),last,rated('good',[3.5,0,5,0],7)]
  const snapshot=JSON.stringify(history)
  assert.deepEqual(nextPace(history).times,[4.2,0,6.2,0])
  assert.equal(JSON.stringify(history),snapshot)
  assert.deepEqual(nextPace([last]).times,[4.5,0,6.5,0])
  assert.deepEqual(nextPace([rated('slow')]).times,[3.5,0,5.5,0])
  assert.deepEqual(nextPace([rated('slow',[4,1,6,1])]).times,[4,0,6,0])
  assert.equal(nextPace([rated('fast',[4,1,6,1])]).times,null)
})

test('the coach does not progressively lengthen an already slow guide or go below one second',()=>{
  for(const t of [[5,0,7,0],[12,0,14,0],[60,0,60,0]]) assert.equal(nextPace([rated('fast',t)]).times,null)
  assert.equal(nextPace([rated('slow',[1,0,1,0])]).times,null)
  for(let i=10;i<=63;i++){
    for(const feel of ['fast','slow','good']){
      const plan=nextPace([rated(feel,[i/10,0,(i+4)/10,0])])
      if(plan.times) assert.ok(validTimes(plan.times))
    }
  }
})
