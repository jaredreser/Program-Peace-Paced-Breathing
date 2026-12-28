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

// Only these five fields can enter the sample log. The trace, raw data,
// individual transitions, microphone settings and profile stay out.
const methods={tap:'Taps',marked:'Marked',adjusted:'Adjusted',mic:'Microphone'}
export const sampleMethod=row=>methods[row.method]
export function sampleSummary(report,end){
  const {count,inhale,exhale}=report.stats
  const method=report.manual?'tap':['marked','adjusted'].includes(report.method)?report.method:'mic'
  return {end,count,inhale,exhale,method}
}
export function readSamples(data){
  if(!Array.isArray(data)) return []
  const rows=[]
  for(const row of data){
    if(!row || !Number.isSafeInteger(row.end) || row.end<=0 || row.end>8640000000000000 ||
       !Number.isSafeInteger(row.count) || row.count<1 || row.count>120 ||
       ![row.inhale,row.exhale].every(t=>Number.isFinite(t) && t>=.01 && t<=60) ||
       typeof row.method!=='string' || !Object.hasOwn(methods,row.method)) continue
    const {end,count,inhale,exhale,method}=row
    rows.push({end,count,inhale,exhale,method})
  }
  return rows.sort((a,b)=>b.end-a.end)
}
export function sameSample(a,b){
  return a && ['end','count','inhale','exhale','method'].every(k=>a[k]===b[k])
}
