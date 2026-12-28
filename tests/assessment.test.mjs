import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tappedReport } from '../dist/sample-report.js'
import { sampleStats } from '../dist/breath-analysis.js'
import { observation,readSamples,sameSample,naturalSample,rateOf } from '../dist/balance.js'
import { makePair,pairedSamples,storePair,hasPair,removeSample,comparisonTable,comparisonHeadline,breathOverlay,practiceChoices,delta } from '../dist/assessment.js'
import { dailyTrends,plotPoints } from '../dist/trends.js'
import { defaults,localDay,shiftedDay } from '../dist/engine.js'

const today=new Date(2026,11,28,12)
const at=(i=0)=>shiftedDay(today,i).getTime()
const taps=(day,seconds)=>observation(tappedReport(seconds,seconds.at(-1)),at(day))
const before=taps(-1,[0,2,5,7,10,12,15])
const after=taps(0,[0,3,10,13,20,23,30])
const pair=makePair(before,after,300000)
const near=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' expected '+b)

test('tap observations and a comparison retain timing aggregates only',()=>{
  assert.deepEqual(before,{end:at(-1),inhale:2,exhale:3,count:3,method:'tap',duration:15,period:5,intervals:3,variability:0})
  const rows=storePair([],pair)
  assert.equal(rows.length,2)
  assert.deepEqual(pairedSamples(rows),[pair])
  assert.equal(rows[0].beforeEnd,at(-1))
  assert.equal(rows[0].practiceMs,300000)
  assert.equal(rows.filter(naturalSample).length,1)
  assert.ok(hasPair(rows,pair))
  const html=comparisonTable(pair)
  for(const text of ['5 min guided practice','−6.0','+1.0 s','+4.0 s','1 : 1.50','1 : 2.33','+0.83']) assert(html.includes(text),text)
  assert.ok(!html.includes('NaN'))
  assert.equal(delta(1.0001,1.0002),'Same')
  assert.equal(delta(undefined,5),'—')
})

test('one measured pair does not manufacture a cycle rate or variation',()=>{
  const cycles=[{start:0,inhale:3,outStart:3.2,exhale:5,period:null}]
  const data={method:'taper',duration:10,cycles,stats:sampleStats(cycles),trace:[.1,.2],raw:'private'}
  const row=observation(data,at(0))
  assert.equal(rateOf(row),null)
  assert(!('trace' in row || 'raw' in row || 'variability' in row))
  const view=comparisonTable(makePair(before,row,0))
  for(const text of ['different methods','fewer than three breaths','Untimed practice','Rate needs two inhale starts','—']) assert.ok(view.includes(text))
})

test('the overlay uses mean phase time on one seconds axis, independent of rate and gaps',()=>{
  const markup=breathOverlay(before,after)
  assert.ok(markup.includes('L400 94.00'))
  assert.ok(markup.includes('L800 94.00'))
  assert.ok(markup.includes('L160 10.00'))
  assert.ok(markup.includes('L240 10.00'))
  assert.equal(markup,breathOverlay({...before,period:6},{...after,period:16}))
  assert.match(comparisonHeadline(before,after),/6 fewer breaths per minute/)
  assert.match(comparisonHeadline(after,before),/6 more breaths per minute/)
  assert.match(comparisonHeadline(before,before),/Similar breathing rates/)
  assert.match(comparisonHeadline({...before,period:null},after),/4 s longer/)
})

test('a corrected first sample or retaken second sample updates one pair without overwriting other days',()=>{
  const old=taps(-7,[0,3,7])
  const first=storePair([old,before],pair)
  const correction=makePair({...before,exhale:3.1},{...after,end:at(0)+44,method:'adjusted'},60000)
  const rows=storePair(first,correction)
  assert.equal(rows.length,3)
  assert.ok(hasPair(rows,correction))
  assert.ok(!hasPair(rows,pair))
  assert.deepEqual(storePair(rows,correction),rows)
  assert.deepEqual(removeSample(rows,correction.before.end),[old])
  assert.deepEqual(removeSample(rows,correction.after.end),[old])
  assert.deepEqual(removeSample(rows,old.end),[correction.after,correction.before])
  assert.equal(makePair(after,before,0),null)
  assert.equal(makePair(before,before,0),null)
  assert.equal(makePair(before,after,Infinity),null)
  assert.equal(makePair(null,after,0),null)
})

test('session length and the no-hold sample option respect eligibility and age',()=>{
  const initial=JSON.stringify(defaults)
  const {choices,html}=practiceChoices(before,defaults,false)
  assert.deepEqual(choices[1][1],[2,0,3,0])
  assert.ok(html.includes('value="5" checked'))
  const short=practiceChoices({...before,count:1},defaults,false)
  assert.ok(!short.html.includes('Match my sample'))
  const young=practiceChoices(before,defaults,true)
  assert.deepEqual(young.choices,[])
  assert.ok(!young.html.includes('breaths/min'))
  assert.match(young.html,/without a countdown/)
  assert.equal(JSON.stringify(defaults),initial)
})

test('invalid storage fields do not get inserted into statistics, the DOM or an export',()=>{
  const malformed={...after,raw:'<img>',intervals:7,period:0,variability:'script',duration:-1}
  const rows=readSamples([malformed,{...after,method:'tap'},null,{...before,kind:'after'},
    {...before,kind:'<script>'},{...before,kind:'other',extra:'secret'}])
  assert.equal(rows.length,2)
  assert.deepEqual(Object.keys(rows[0]).sort(),['count','end','exhale','inhale','method'])
  assert(!JSON.stringify(rows).includes('secret'))
  assert.equal(naturalSample(rows[1]),false)
  assert.equal(pairedSamples(rows).length,0)
  assert.ok(!sameSample(rows[0],after))
})

test('daily trends exclude guided or post-practice data and include older phase means without inventing rates',()=>{
  const legacy={end:at(-1)+10,count:1,inhale:6,exhale:7,method:'mic'}
  const other={...legacy,kind:'other',end:at(-1)+11}
  const rows=storePair([legacy,other],pair)
  const days=dailyTrends(rows,{},today)
  assert.equal(days.length,1)
  const d=days[0]
  assert.equal(d.day,localDay(new Date(at(-1))))
  assert.equal(d.samples,2)
  assert.equal(d.count,4)
  near(d.inhale,3)
  near(d.exhale,4)
  near(d.ratio,4/3)
  near(d.rate,12)
  near(d.variation,0)
  const mic=dailyTrends(rows,{method:'microphone'},today)[0]
  assert.equal(mic.count,1)
  assert.equal(mic.rate,null)
  assert.equal(mic.variation,null)
  const tap=dailyTrends(rows,{method:'taps'},today)[0]
  assert.equal(tap.samples,1)
  assert.equal(tap.count,3)
})

test('rate includes quiet intervals and weights the observed cycles, never the displayed average rates',()=>{
  const cycles=[{inhale:2,exhale:3,period:8},{inhale:2,exhale:3,period:10},{inhale:2,exhale:3,period:12},{inhale:2,exhale:3,period:null}]
  const measured=observation({duration:40,method:'taper',cycles,stats:sampleStats(cycles)},at(-1)+6000)
  const [day]=dailyTrends([before,measured],{},today)
  assert.equal(day.count,7)
  assert.equal(day.intervals,6)
  assert.equal(day.rate,8)
  near(day.variation,Math.sqrt(8/3)/2)
  assert.equal(day.variationWeight,6)
})

test('filters use local calendar dates including today and consecutive chart points are spaced by elapsed days',()=>{
  const today=new Date(2026,2,10,14)
  const rows=[0,-1,-2,-5,-6,-7,-29,-30,-90,1].map(d=>({...before,end:shiftedDay(today,d).getTime()}))
  assert.equal(dailyTrends(rows,{days:7},today).length,5)
  assert.equal(dailyTrends(rows,{days:30},today).length,7)
  assert.equal(dailyTrends(rows,{days:0},today).length,9)
  const points=dailyTrends(rows.slice(0,5),{days:7},today)
  const chart=plotPoints(points,['inhale','exhale'])
  assert.equal(chart.x.at(-1),100)
  assert.equal(chart.x[0],0)
  near(chart.x[1],100/6)
  assert.equal(chart.y.length,2)
  const single=plotPoints(points.slice(0,1),['variation'])
  assert.ok(single.top>single.bottom)
  assert.deepEqual(single.x,[50])
  assert.equal(plotPoints([],['inhale']),null)
})
