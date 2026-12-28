import {combine, naturalSample} from './balance.js'
import {channel,delta} from './assessment.js'
import {localDay,shiftedDay} from './engine.js'
import {icon} from './icons.js'

// Use local calendar days, even across daylight saving changes. Use the time
// from one inhale onset to the next for rate, never the sum of audible parts.
export function dailyTrends(rows,{days=30,method='all'}={},today=new Date()){
  const since=days?localDay(shiftedDay(today,1-days)):''
  const until=localDay(today)
  const groups=new Map()
  for(const row of rows){
    if(!naturalSample(row) || (method!=='all' && channel(row)!==method)) continue
    const day=localDay(new Date(row.end))
    if(day<since || day>until) continue
    if(!groups.has(day)) groups.set(day,[])
    groups.get(day).push(row)
  }
  return [...groups.keys()].sort().map(day=>{
    const list=groups.get(day)
    const stats=combine(list)
    let intervals=0,seconds=0,variationWeight=0,variation=0
    for(const row of list){
      if(row.intervals && row.period){
        intervals+=row.intervals
        seconds+=row.period*row.intervals
        if(Number.isFinite(row.variability)){
          variationWeight+=row.intervals
          variation+=row.variability*row.intervals
        }
      }
    }
    return {...stats,day,samples:list.length,ratio:stats.exhale/stats.inhale,
      rate:intervals?60*intervals/seconds:null,variation:variationWeight?variation/variationWeight:null,
      intervals,variationWeight}
  })
}

const metrics={
  lengths:{name:'In & out',keys:['inhale','exhale'],labels:['Inhale','Exhale'],unit:' s',digits:1,
    note:'Phase averages give each sampled breath equal weight. Taps and manual marks can include pauses.'},
  rate:{name:'Breaths/min',keys:['rate'],labels:['Breaths per minute'],unit:'',digits:1,
    note:'Rate uses the time between consecutive inhales, including quiet gaps. Older samples without cycle lengths are left out.'},
  ratio:{name:'Ratio',keys:['ratio'],labels:['Inhale to exhale'],unit:'',digits:2,
    note:'Exhale time divided by inhale time. A ratio of 1 to 1.50 means you breathed out for 50% longer than you breathed in.'},
  variation:{name:'Variation',keys:['variation'],labels:['Cycle variation'],unit:' s',digits:2,
    note:'How much cycle lengths vary within a sample. Each sample needs three timed cycles. Daily values average their standard deviations, weighted by timed cycles.'}
}
const dayLabel=day=>new Date(day+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
const dayNumber=day=>Date.parse(day+'T00:00:00Z')/86400000
export function plotPoints(days,keys){
  if(!days.length) return null
  const times=days.map(r=>dayNumber(r.day))
  let min=Infinity,max=-Infinity
  for(const d of days) for(const k of keys){
    min=Math.min(min,d[k])
    max=Math.max(max,d[k])
  }
  const room=Math.max((max-min)*.2,max*.09,.1)
  const bottom=Math.max(0,Math.floor((min-room)*10)/10)
  const top=Math.ceil((max+room)*10)/10
  const span=times.at(-1)-times[0]
  const x=times.map(t=>span?100*(t-times[0])/span:50)
  const y=keys.map(key=>days.map(d=>100*(top-d[key])/(top-bottom)))
  return {top,bottom,x,y,times}
}
function plot(chart,highlight){
  const {top,bottom,x,y,times}=chart
  const tag=v=>Number(v.toFixed(2))
  const path=points=>{
    const line=[],gaps=[]
    for(let i=1;i<x.length;i++){
      const output=times[i]-times[i-1]>1?gaps:line
      output.push(`M${tag(x[i-1])} ${tag(points[i-1])}L${tag(x[i])} ${tag(points[i])}`)
    }
    return `<path d="${line.join('')}"/><path stroke-dasharray="4 5" d="${gaps.join('')}"/>`
  }
  return `<div class="trend-chart" aria-hidden="true">
    <div class="trend-axis">${[top,(top+bottom)/2,bottom].map(v=>`<span>${tag(v)}</span>`).join('')}</div>
    <div class="trend-plot">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" fill="none">
        ${y.map((points,i)=>`<g class="series-${i}">${path(points)}</g>`).join('')}
      </svg>
      <span class="day-line" style="left:${x[highlight]}%"></span>
      ${y.map((points,n)=>points.map((v,i)=>`<i class="series-${n}${highlight===i?' current':''}" style="left:${x[i]}%;top:${v}%"></i>`).join('')).join('')}
    </div>
  </div>`
}
const option=(key,name,current)=>`<option value="${key}" ${key===current?'selected':''}>${name}</option>`
const value=(row,k,metric)=>(k==='ratio'?'1 : ':'')+row[k].toFixed(metric.digits)+metric.unit
export function renderTrends(root,rows,selection){
  const all=rows.filter(naturalSample)
  if(!all.length){
    root.innerHTML=`<div class="empty-trend"><div><h2>Natural breathing over time</h2>
      <p>Save a natural sample or a before &amp; after comparison to start your chart.</p></div>
      <a class="secondary" href="#sample">${icon('mic',19)}Take a sample</a></div>`
    return
  }
  const {days,method,metric:key}=selection
  const groups=dailyTrends(all,selection)
  const metric=metrics[key]
  const {keys,labels,digits,unit}=metric
  const series=groups.filter(d=>keys.every(k=>Number.isFinite(d[k])))
  const chart=plotPoints(series,keys)
  root.innerHTML=`<div class="trend-heading"><div><h2>Natural breathing over time</h2>
    <p>Natural and before samples only. Guided and after readings stay separate.</p></div>
    <div class="trend-filters">
      <select aria-label="Trend time range" id="trendRange">${[7,30,90,365,0].map(n=>option(n,n?n+' days':'All time',days)).join('')}</select>
      <select aria-label="Sample method" id="trendMethod">${[['all','All methods'],['microphone','Microphone'],['taps','Taps']].map(([k,v])=>option(k,v,method)).join('')}</select>
    </div></div>
    <div class="metric-tabs" role="group" aria-label="Measurement">${Object.entries(metrics).map(([k,m])=>
      `<button data-trend="${k}" aria-pressed="${k===key}">${m.name}</button>`).join('')}</div>
    ${!series.length?`<div class="no-series">${groups.length?'These samples don’t have enough cycle data for this measure.':'No natural samples match these filters.'} <a href="#sample" class="sample-inline">Take a sample</a></div>`:
    `<div id="trendDisplay"></div>
      <div class="trend-control">
        <button class="circle" id="trendPrev" aria-label="Previous sample day">${icon('down',19)}</button>
        <div id="trendReading" aria-live="polite"></div>
        <button class="circle" id="trendNext" aria-label="Next sample day">${icon('down',19)}</button>
      </div>`}
    <p class="trend-foot">${metric.note} ${series.length<=1?'Save a sample on another day to see changes.':'Dashes bridge days without readings.'}</p>
    ${series.length?`<details class="day-table"><summary>View daily readings (${series.length})</summary>
      <div class="table-scroll"><table><thead><tr><th scope="col">Date</th>${labels.map(t=>`<th scope="col">${t}</th>`).join('')}</tr></thead>
      <tbody>${series.slice().reverse().map(d=>`<tr><th scope="row">${dayLabel(d.day)}</th>${keys.map(k=>`<td>${value(d,k,metric)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`:''}`
  const find=id=>root.querySelector('#'+id)
  function refresh(id){
    renderTrends(root,rows,selection)
    root.querySelector(id).focus({preventScroll:true})
  }
  find('trendRange').onchange=e=>{selection.days=Number(e.target.value);refresh('#trendRange')}
  find('trendMethod').onchange=e=>{selection.method=e.target.value;refresh('#trendMethod')}
  for(const b of root.querySelectorAll('[data-trend]')){
    b.onclick=()=>{selection.metric=b.dataset.trend;refresh('[data-trend="'+selection.metric+'"]')}
  }
  if(!chart) return
  let index=series.length-1
  function select(n){
    index=Math.max(0,Math.min(n,series.length-1))
    const point=series[index]
    const first=series[0]
    const last=series.at(-1)
    find('trendDisplay').innerHTML=`<div class="trend-values">
      ${keys.map((k,i)=>`<div><span class="series-${i}">${labels[i]}</span><strong>${value(point,k,metric)}</strong>
        ${index?`<small>${delta(first[k],point[k],digits,unit)} vs ${dayLabel(first.day)}</small>`:''}</div>`).join('')}
      </div>
      ${plot(chart,index)}
      <div class="date-ticks">${series.length===1?'<span></span>':''}<span>${dayLabel(first.day)}</span><span>${series.length>1?dayLabel(last.day):''}</span></div>`
    const nCycles=key==='variation'?point.variationWeight:key==='rate'?point.intervals:null
    const note=nCycles?nCycles+' timed '+(nCycles===1?'cycle':'cycles'):
      point.samples+(point.samples===1?' sample':' samples')+' · '+point.count+(point.count===1?' breath':' breaths')
    find('trendReading').innerHTML=`<b>${dayLabel(point.day)}</b><small>${note}</small>
      <span class="sr">${keys.map((k,i)=>labels[i]+' '+value(point,k,metric)).join(', ')}</span>`
    find('trendPrev').disabled=index===0
    find('trendNext').disabled=index===series.length-1
    root.querySelector('.trend-plot').onclick=e=>{
      const box=e.currentTarget.getBoundingClientRect()
      const x=100*(e.clientX-box.left)/box.width
      const nearest=chart.x.reduce((best,pos,i)=>Math.abs(pos-x)<Math.abs(chart.x[best]-x)?i:best,0)
      select(nearest)
    }
  }
  find('trendPrev').onclick=()=>select(index-1)
  find('trendNext').onclick=()=>select(index+1)
  select(index)
}
