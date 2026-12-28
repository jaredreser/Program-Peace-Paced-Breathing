// A ratio always reads inhale first. Use the unrounded phase means, never
// a mean of per-breath ratios, which would overweight very short inhales.
export function ratio(inhale, exhale){
  return '1 : '+(exhale/inhale).toFixed(2)
}
export function comparison(inhale,exhale){
  const diff = Math.round(Math.abs(exhale/inhale - 1)*100 + 1e-9)
  if(!diff) return 'About equal'
  return 'Exhale '+diff+'% '+(exhale>inhale?'longer':'shorter')
}

export function balanceView({inhale,exhale}, title='Inhale to exhale'){
  const part=100*inhale/(inhale+exhale)
  return `<div class="balance">
    <div class="bal-title"><span>${title}</span><strong>${ratio(inhale,exhale)}</strong></div>
    <div class="bal-meter" aria-hidden="true"><i style="width:${part}%"></i></div>
    <div class="bal-values"><span>Inhale <b>${inhale.toFixed(1)} s</b></span><span>Exhale <b>${exhale.toFixed(1)} s</b></span></div>
    <p class="bal-difference">${comparison(inhale,exhale)}</p>
  </div>`
}

export function sessionSummary(r){
  if(!r.breaths) return null
  const count=r.breaths
  // Earlier sessions with an edit only saved the initial and final pattern.
  // Don't project the final settings backwards onto those cycles.
  if(r.phaseMs===undefined){
    return r.initialTimes ? null : {count,inhale:r.times[0],exhale:r.times[2]}
  }
  if(!Array.isArray(r.phaseMs) || r.phaseMs.length!==2 ||
     !r.phaseMs.every(t=>Number.isSafeInteger(t) && t>=1000*count && t<=60000*count) ||
     r.phaseMs[0]+r.phaseMs[1]>r.ms+2) return null
  return {count,inhale:r.phaseMs[0]/(1000*count),exhale:r.phaseMs[1]/(1000*count)}
}

export function combine(rows){
  let count=0,ins=0,outs=0
  for(const row of rows){
    if(!row) continue
    count+=row.count
    ins+=row.count*row.inhale
    outs+=row.count*row.exhale
  }
  return count?{count,inhale:ins/count,exhale:outs/count}:null
}

// Keep the five original fields readable. Optional interval statistics
// support longitudinal measurements without retaining individual events.
const methods={tap:'Taps',marked:'Marked',adjusted:'Adjusted',mic:'Microphone'}
export const sampleMethod=row=>methods[row.method]
export function sampleSummary(report,end){
  const {count,inhale,exhale}=report.stats
  const method=report.manual?'tap':['marked','adjusted'].includes(report.method)?report.method:'mic'
  return {end,count,inhale,exhale,method}
}
export const naturalSample=row=>!row.kind || row.kind==='before'
export const rateOf=row=>row.period?60/row.period:null
export function observation(report,end){
  const summary=sampleSummary(report,end)
  const intervals=report.cycles.filter(c=>c.period>0).length
  const {period,variability}=report.stats
  return {...summary,duration:report.duration,
    ...(intervals && period?{intervals,period}:{}),
    ...(Number.isFinite(variability)?{variability}:{})}
}
const timestamp=t=>Number.isSafeInteger(t) && t>0 && t<=8640000000000000
export function readSamples(data){
  if(!Array.isArray(data)) return []
  const rows=[]
  const seen=new Set()
  for(const row of data){
    if(!row || !timestamp(row.end) || seen.has(row.end) ||
       !Number.isSafeInteger(row.count) || row.count<1 || row.count>120 ||
       ![row.inhale,row.exhale].every(t=>Number.isFinite(t) && t>=.01 && t<=60) ||
       typeof row.method!=='string' || !Object.hasOwn(methods,row.method)) continue
    const {end,count,inhale,exhale,method}=row
    const item={end,count,inhale,exhale,method}
    if(row.kind!==undefined){
      if(!['before','after','other'].includes(row.kind)) continue
      item.kind=row.kind
    }
    if(row.kind==='after'){
      if(!timestamp(row.beforeEnd) || row.beforeEnd>=end ||
        !Number.isSafeInteger(row.practiceMs) || row.practiceMs<0 || row.practiceMs>10800000) continue
      item.beforeEnd=row.beforeEnd
      item.practiceMs=row.practiceMs
    }
    if(Number.isFinite(row.duration) && row.duration>0 && row.duration<=60.01) item.duration=row.duration
    if(Number.isSafeInteger(row.intervals) && row.intervals>0 && row.intervals<=count &&
       Number.isFinite(row.period) && row.period>=.4 && row.period<=60){
      item.intervals=row.intervals
      item.period=row.period
      if(row.intervals>=3 && Number.isFinite(row.variability) && row.variability>=0 && row.variability<=60)
        item.variability=row.variability
    }
    seen.add(end)
    rows.push(item)
  }
  return rows.sort((a,b)=>b.end-a.end)
}
export function sameSample(a,b){
  return a && ['end','count','inhale','exhale','method','kind','duration','intervals','period','variability','beforeEnd','practiceMs'].every(k=>a[k]===b[k])
}
