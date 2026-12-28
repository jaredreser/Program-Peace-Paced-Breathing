import {test} from 'node:test'
import assert from 'node:assert/strict'
import {preferences, presets, patternMs, Session, defaults} from '../dist/engine.js'
import {guidePoint, wavePath, amplitude, period} from '../dist/guide.js'

const configurations = [
  ...presets.filter(([,times])=>times).map(([,times])=>times),
  [1,60,1,.1], [1.1,.7,19.9,12.5], [60,.1,1,60]
]

test('the initial preference is the sine wave',()=>{
  assert.equal(preferences.style,'Wave')
})

test('sine wave spans and flat holds match phase boundaries including zero holds',()=>{
  for(const times of configurations){
    let t=0
    for(const [i,duration] of times.entries()){
      if(!duration) continue
      const start=guidePoint(times,t)
      const middle=guidePoint(times,t+duration*500)
      const end=guidePoint(times,t+duration*1000)
      assert.equal(start.y,[amplitude,-amplitude,-amplitude,amplitude][i])
      assert.equal(end.y,[-amplitude,-amplitude,amplitude,amplitude][i])
      assert.equal(middle.fill,[.5,1,.5,0][i])
      if(i%2) assert.equal(start.y,middle.y)
      else assert.equal(middle.y,0)
      t+=Math.round(duration*1000)
    }
    assert.deepEqual(guidePoint(times,0),guidePoint(times,t))
  }
})

test('the fixed cursor tracks the actual rendered path including custom and long holds',()=>{
  for(const times of configurations){
    const path=wavePath(times)
    const points=path.slice(1).split('L').map(pair=>pair.split(' ').map(Number))
    assert.ok(points[0][0] <= -500 && points.at(-1)[0] >= period+500)
    assert.ok(points.every(([x,y])=>Number.isFinite(x)&&Math.abs(y)<=amplitude))
    const cycle=patternMs(times)
    let index=1
    for(let i=0;i<1001;i++){
      const {offset,y}=guidePoint(times,cycle*i/1001)
      const x=-offset
      while(points[index][0]<x) index++
      const [x0,y0]=points[index-1]
      const [x1,y1]=points[index]
      const interpolated=y0+(y1-y0)*(x-x0)/(x1-x0)
      assert.ok(Math.abs(interpolated-y)<.12, 'marker stays on trace for '+times)
    }
  }
})

test('the marker remains stationary during pauses, then resumes in sync',()=>{
  const session=new Session(defaults,10)
  session.pause(1800)
  const at = ms=>guidePoint(session.times,session.elapsed(ms))
  assert.deepEqual(at(1800),at(50000))
  session.resume(50000)
  assert.deepEqual(at(50000),guidePoint(session.times,1790))
  assert.deepEqual(at(50210),guidePoint(session.times,2000))
})
