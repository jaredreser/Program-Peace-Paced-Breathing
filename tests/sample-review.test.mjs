import { test } from 'node:test'
import assert from 'node:assert/strict'
import { timingMarkers, markedBreaths } from '../dist/sample-review.js'
import { reportView, suggestedTimes } from '../dist/sample-report.js'

const report={duration:10,trace:Array.from({length:250},(_,i)=>(i%25)/25)}
const continuous=[
  {start:0,inhale:2,outStart:2,exhale:3,period:5},
  {start:5,inhale:2,outStart:7,exhale:3,period:5}
]

test('moving one shared transition adjusts just the adjoining phases',()=>{
  const {marks,read}=timingMarkers(continuous)
  assert.equal(marks.length,5)
  assert.deepEqual(read(),continuous)
  marks[1].at=2.5
  assert.deepEqual(read()[0],{start:0,inhale:2.5,outStart:2.5,exhale:2.5,period:5})
  marks[2].at=5.5
  assert.deepEqual(read(),[
    {start:0,inhale:2.5,outStart:2.5,exhale:3,period:5.5},
    {start:5.5,inhale:1.5,outStart:7,exhale:3,period:4.5}
  ])
  assert.equal(continuous[0].inhale,2)
  assert.equal(continuous[1].start,5)
})

test('review preserves pauses, skipped stretches and an unknown final cycle length',()=>{
  const cycles=[
    {start:0,inhale:2,outStart:3,exhale:3,period:8},
    {start:14,inhale:3,outStart:18,exhale:2,period:null}
  ]
  const {marks,read}=timingMarkers(cycles)
  assert.deepEqual(read(),cycles)
  assert.deepEqual(marks.map(m=>m.at),[0,2,3,6,8,14,17,18,20])
  marks[2].at=2.5
  assert.deepEqual(read()[0],{start:0,inhale:2,outStart:2.5,exhale:3.5,period:8})
  assert.deepEqual(read()[1],cycles[1])
})

test('manual waveform marks produce estimates without claiming tap-only capture',()=>{
  const data=markedBreaths(report,[0,2,5,7,10])
  assert.deepEqual(data.cycles,continuous)
  assert.equal(data.trace,report.trace)
  assert.equal(data.stats.rate,12)
  assert.deepEqual(suggestedTimes(data),[2,0,3,0])
  const html=reportView(data)
  assert(html.includes('Marked on waveform'))
  assert(html.includes('Microphone off'))
  assert(!html.includes('No microphone was used'))
  assert(!html.includes('Restore estimate'))
  assert.equal(markedBreaths(report,[0,2]),null)
  assert.equal(markedBreaths(report,[0,2,5,7]),null)
  assert.equal(markedBreaths(report,[0,2,11]),null)
  assert.equal(markedBreaths(report,[0,2,5,7,11]),null)
  assert.equal(markedBreaths(report,[-1,2,5]),null)
  assert.equal(markedBreaths(report,[0,NaN,5]),null)
  assert.equal(markedBreaths(report,[0,2,2.3]),null)
  assert.equal(markedBreaths(report,[0,2,2.4]).stats.count,1)
  assert.equal(suggestedTimes(markedBreaths(report,[0,2,5])),null)
})
