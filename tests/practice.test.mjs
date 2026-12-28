import {test} from 'node:test'
import assert from 'node:assert/strict'
import {profileData,fieldsFor,measurements,practicePlan} from '../dist/practice.js'
import {validTimes,rate} from '../dist/engine.js'

test('age is optional and no adult suggestions are assigned to children or unknown groups',()=>{
  for(const age of ['young','','unknown',null,undefined]) for(const goal of ['start','shorter','slower','equal','natural','extend']){
    const profile=profileData({age,goal,gender:'man',cm:199,kg:119})
    assert.equal(practicePlan(profile.age,goal,{count:5,inhale:3,exhale:4}),null)
  }
})

test('adult comfort selections are independent of gender, height and weight',()=>{
  for(const [goal,times,rpm] of [
    ['start',[4,0,6,0],'6'],['slower',[5,0,7,0],'5'],
    ['shorter',[3,0,4,0],'8.6'],['equal',[5,0,5,0],'6']
  ]){
    for(const input of [{},{gender:'woman',cm:155,kg:52},{gender:'man',cm:198,kg:110},{gender:'nonbinary',cm:165,kg:95}]){
      const profile=profileData({age:'adult',goal,...input})
      const plan=practicePlan(profile.age,profile.goal)
      assert.deepEqual(plan.times,times)
      assert.equal(rate(plan.times),rpm)
      assert.ok(validTimes(plan.times))
    }
  }
})

test('matching a sample needs at least two supported pairs and never adds holds',()=>{
  assert.deepEqual(practicePlan('adult','natural',{inhale:2.13,exhale:2.49,count:3}).times,[2.1,0,2.5,0])
  for(const sample of [undefined,{count:1,inhale:4,exhale:6},{count:2,inhale:.5,exhale:2},{count:2,inhale:1.8,exhale:61}]){
    assert.equal(practicePlan('adult','natural',sample),null)
    assert.equal(practicePlan('adult','extend',sample),null)
  }
})

test('optional half-second exhale extension respects existing timing and guide limits',()=>{
  const shorter={count:5,inhale:3.11,exhale:2.61}
  assert.deepEqual(practicePlan('adult','extend',shorter).times,[3.1,0,3.1,0])
  assert.deepEqual(practicePlan('adult','extend',{...shorter,exhale:3.11}).times,[3.1,0,3.6,0])
  assert.equal(practicePlan('adult','extend',{...shorter,exhale:4}),null)
  assert.equal(practicePlan('adult','extend',{...shorter,inhale:60,exhale:60}),null)
  assert.equal(shorter.exhale,2.61)
})

test('measurements are optional and convert accurately between US and metric units',()=>{
  const values=measurements({ft:'5',inch:'10',lb:'185'},'us')
  assert.equal(values.cm,177.8)
  assert.ok(Math.abs(values.kg-83.91458845)<1e-7)
  assert.deepEqual(fieldsFor(values,'metric'),{cm:177.8,kg:83.9})
  assert.deepEqual(fieldsFor(values,'us'),{ft:5,inch:10,lb:185})
  assert.deepEqual(measurements({cm:'174',kg:'60.1'},'metric'),{cm:174,kg:60.1})
  assert.deepEqual(measurements({ft:'6',inch:'',lb:''},'us'),{cm:182.88,kg:null})
  assert.deepEqual(fieldsFor({cm:182.86,kg:70},'us'),{ft:6,inch:0,lb:154.3})
  for(const unit of ['metric','us']){
    const blank={cm:null,kg:null}
    assert.deepEqual(measurements(fieldsFor(blank,unit),unit),blank)
  }
})

test('privacy and corrupted local data do not introduce extra or executable fields',()=>{
  const blank=profileData(undefined)
  assert.deepEqual(blank,{age:'',units:'metric',gender:'',goal:'start',cm:null,kg:null})
  assert.equal(profileData(null,'us').units,'us')
  assert.deepEqual(profileData({age:'__proto__',units:'<svg/>',goal:'slower',gender:'constructor',cm:-1,kg:Infinity,name:'Someone',dob:'2000'}),blank)
  assert.deepEqual(profileData({age:'young',goal:'slower',gender:'woman',cm:151,kg:45}),{...blank,age:'young',gender:'woman',cm:151,kg:45})
})
