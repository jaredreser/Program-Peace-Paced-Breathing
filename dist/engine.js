// Time is measured from one monotonic start, never from a count of timer ticks.
export const presets = [
  ['Easy Pace', [4, 0, 6, 0], 'A steady start with a slightly longer exhale.'],
  ['Beginner Pace', [5, 0, 7, 0], 'Five breaths every minute, with no holds.'],
  ['Intermediate Pace', [7, 0, 9, 0], 'A slower, continuous rhythm.'],
  ['Advanced Pace', [12, 0, 14, 0], 'Long intervals for experienced users.'],
  ['Before Sleep', [4, 0, 8, 0], 'A gentle inhale and an extended exhale.'],
  ['Box Breathing', [4, 4, 4, 4], 'Four equally timed phases.'],
  ['4-7-8 Breathing', [4, 7, 8, 0], 'A pause before a long exhale.'],
  ['Equal Breathing', [5, 0, 5, 0], 'Even time for breathing in and out.'],
  ['Gentle Pace', [3, 0, 4, 0], 'Shorter intervals with no pauses.'],
  ['Custom', null, 'Adjust any of the four intervals.']
]
export const labels = ['Inhale', 'Inhale hold', 'Exhale', 'Exhale hold']
export const defaults = {times:[4,0,6,0], preset:0, duration:300, cycles:null}
export const preferences = {sound:true, cue:'Chime', volume:45, vibrate:false, motion:true, theme:'Light', wake:true, style:'Wave'}
export const fmt = n => Number(n.toFixed(1)).toString()
export const clock = seconds => {
  const n = Math.max(0, Math.ceil(seconds))
  return [Math.floor(n / 60), n % 60].map(v=> String(v).padStart(2,'0')).join(':')
}
export function durationLabel(sec){
  const total = Math.floor(sec)
  if (!total && sec > 0) return '<1 sec'
  return [total >= 60 && Math.floor(total/60)+' min', (total%60 || total < 60) && total%60+' sec'].filter(Boolean).join(' ')
}
export const patternMs = times => times.reduce((sum, t) => sum + Math.round(t*1000),0)
export const totalMs = config => config.cycles ? patternMs(config.times)*config.cycles : Math.round(config.duration*1000)
export const rate = times => fmt(60000 / patternMs(times))

export function position(times, milliseconds) {
  const cycle = patternMs(times)
  const breaths = Math.floor(milliseconds / cycle)
  let t = milliseconds % cycle
  for (let i=0; i<times.length; i++){
    const length = Math.round(times[i] * 1000)
    if (t < length) {
      const fraction = t / length
      const fill = [fraction,1,1-fraction,0][i]
      return {breaths, index:i, fill, fraction, remaining:Math.ceil((length-t)/1000), label:labels[i]}
    }
    t -= length
  }
  throw Error('Invalid breathing pattern')
}

export function validTimes(times){
  return Array.isArray(times)&&times.length===4&&times.every((v,i)=>Number.isFinite(v)&&v>=(i%2?0:1)&&v<=60&&Number.isInteger(v*10))
}

// Time spent on the two moving parts of a cycle, excluding both holds.
function activeParts(times, cursor){
  const outStart = patternMs(times.slice(0,2))
  return [Math.min(cursor,times[0]*1000), Math.min(Math.max(0,cursor-outStart),times[2]*1000)]
}

// The session clock measures real practice time. The guide clock measures
// position in the current pattern. An edit only resets the latter's origin.
export class Session {
  constructor(config, now, exercise = null) {
    this.initialPreset = config.preset
    this.initialTimes = [...config.times]
    this.times = [...config.times]
    this.name = presets[config.preset][0]
    this.cycles = config.cycles
    this.total = totalMs(config)
    this.started = now
    this.accumulated = 0
    this.exercise = exercise
    this.paused = false
    this.adjusted = false
    this.anchor = {elapsed:0, cursor:0, breaths:0, progress:0, done:[0,0], partial:[0,0]}
  }
  elapsed(now) {
    return Math.min(this.total, Math.max(0, this.accumulated + (this.paused ? 0 : now - this.started)))
  }
  pause(now) {
    this.accumulated = this.elapsed(now)
    this.paused = true
  }
  resume(now) {
    if (!this.paused) return
    this.started = now
    this.paused = false
  }
  snapshot(now) {
    const elapsed = this.elapsed(now)
    const complete = elapsed >= this.total
    const base = this.anchor
    const since = Math.max(0,elapsed - base.elapsed)
    const cycle = patternMs(this.times)
    // Remove sub-nanosecond noise from fractional phase changes at boundaries.
    const guideMs = complete && this.cycles
      ? (this.cycles - base.breaths)*cycle
      : Math.round((base.cursor + since)*1e6)/1e6
    const phase = position(this.times,guideMs)
    const progress = complete ? 1 :
      base.progress + (1-base.progress)*since/(this.total-base.elapsed)
    return {
      ...phase, elapsed, complete, progress, cursor:guideMs%cycle,
      breaths:base.breaths + phase.breaths
    }
  }
  // Only called on edits and when saving. Preserve actual guide time accrued
  // before an edit, even though the cursor moves to a new phase duration.
  phaseTime(state) {
    const base = this.anchor
    const cycles = state.breaths - base.breaths
    const start = activeParts(this.times,base.cursor)
    const end = activeParts(this.times,state.cursor)
    if(!cycles) return {
      done:base.done,
      partial:base.partial.map((t,i)=>t + end[i] - start[i])
    }
    return {
      done:base.done.map((t,i)=>t + base.partial[i] + cycles*this.times[i*2]*1000 - start[i]),
      partial:end
    }
  }
  retime(times, now) {
    if(!validTimes(times)) throw new RangeError('Invalid phase times')
    const state = this.snapshot(now)
    if(state.complete || this.times.every((n,i)=>n===times[i])) return state

    // Keep the fraction of this phase already followed. A zero-length hold
    // naturally lands at the start of the next phase, even across a cycle.
    const preceding = patternMs(times.slice(0,state.index))
    const length = Math.round(times[state.index]*1000)
    const cursor = preceding + length*state.fraction
    this.anchor = {elapsed:state.elapsed, cursor, breaths:state.breaths, progress:state.progress, ...this.phaseTime(state)}
    this.times = [...times]
    this.adjusted = true
    if(this.cycles) {
      const remaining = (this.cycles-state.breaths)*patternMs(times) - cursor
      this.total = state.elapsed + remaining
    }
    return this.snapshot(now)
  }
  get originalPace() {
    return this.times.every((t,i)=>t===this.initialTimes[i])
  }
  record(now, endDate) {
    const state = this.snapshot(now)
    const {elapsed,complete,breaths} = state
    return {
      end:endDate.getTime(), date:localDay(endDate), name:this.adjusted?'Custom':this.name,
      ms:Math.floor(elapsed), breaths, times:[...this.times],
      phaseMs:this.phaseTime(state).done.map(Math.round),
      ...(this.adjusted ? {initialTimes:[...this.initialTimes]} : {}),
      complete, exercise:this.exercise?.id || null
    }
  }
}
export const localDay = date => [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
export const shiftedDay = (d, offset) => new Date(d.getFullYear(),d.getMonth(),d.getDate()+offset,12)
export function summarize(items) {
  const total = {ms:0, breaths:0, sessions:items.length, exerciseMs:0, longest:[0,0,0,0], completed:{}}
  for(const r of items) {
    total.ms += r.ms
    total.breaths += r.breaths
    if (r.breaths) total.longest = total.longest.map((x,i)=>Math.max(x,r.times[i]))
    if(r.exercise) {
      total.exerciseMs += r.ms
      if(r.complete) total.completed[r.exercise] = (total.completed[r.exercise]||0)+1
    }
  }
  return total
}
export function stats(records, today = new Date()){
  const active = new Map()
  for(const r of records) active.set(r.date,(active.get(r.date)||0) + r.ms)
  const days = [...active.keys()].sort()
  let run = 0, longest = 0, last = null
  for (const day of days) {
    if(day > localDay(today)) continue
    const prev = localDay(shiftedDay(new Date(day+'T12:00:00'), -1))
    run = prev === last ? run+1 : 1
    longest = Math.max(run,longest)
    last = day
  }
  const streak = last && last >= localDay(shiftedDay(today,-1)) ? run : 0
  const week = Array.from({length:7},(_,i)=>{
    const day = shiftedDay(today,i-6)
    return {day, ms:active.get(localDay(day))||0}
  })
  const all = summarize(records)
  const totals = summarize(records.filter(r=>r.date === localDay(today)))
  const levels = [0, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]
  while(levels.at(-1) <= all.breaths) levels.push(levels.at(-1)*2)
  const level = levels.findIndex(n=>n>all.breaths)
  return {all,today:totals,streak,longest,week,level,goal:levels[level],base:levels[level-1]}
}
