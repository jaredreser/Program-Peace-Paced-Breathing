import {fmt,validTimes,patternMs,rate} from './engine.js'
import {icon} from './icons.js'

const responses={slow:'Too slow',good:'Comfortable',fast:'Too fast'}
export const responseName=r=>typeof r?.feel==='string' && Object.hasOwn(responses,r.feel)?responses[r.feel]:''
const active=t=>!t[1] && !t[3]
const modest=t=>active(t) && t[0]<=5 && t[2]<=7
const nearby=(a,b)=>[0,2].every(i=>Math.abs(a[i]-b[i])<=1)

// A suggestion always needs a deliberate rating. No change to the active
// session, no longer holds and no guesses from the user's body measurements.
export function nextPace(records){
  const rated=records.filter(r=>r.breaths>0 && !r.exercise && responseName(r) && validTimes(r.times))
    .sort((a,b)=>b.end-a.end)
  if(!rated.length) return null
  const {times,feel,end}=rated[0]
  const result=(plan,note)=>({times:plan,feel,end,note})
  if(feel==='good') return result([...times],'This was your last comfortable pace. Repeat it whenever you like.')
  if(!active(times)){
    if(feel==='slow') return result([times[0],0,times[2],0],'Try the same inhale and exhale without the holds.')
    return result(null,'Try changing the phase times by hand. You can skip the holds and breathe naturally whenever you like.')
  }
  const direction=feel==='slow'?-1:1
  const previous=rated.find(r=>r.feel==='good' && active(r.times) &&
    nearby(times,r.times) && (direction===-1 || modest(r.times)) &&
    (patternMs(r.times)-patternMs(times))*direction>0)
  if(previous) return result([...previous.times],'You marked this nearby rhythm comfortable in an earlier session.')
  // Avoid escalating the duration of an already slow pattern.
  if(direction>0 && !modest(times)) return result(null,'Try your natural rhythm. Change individual phases only if it feels easy.')
  const next=times.map((v,i)=>i%2?0:direction<0?Math.max(1,v-.5):Math.min(i===0?5:7,v+.5))
  const rounded=next.map(n=>Number(n.toFixed(1)))
  if(patternMs(rounded)===patternMs(times)) return result(null,'Take a break from the guide and follow your own rhythm. You can also set a different pace manually.')
  return result(rounded,feel==='slow'?'Try shortening each phase by up to half a second.':'Try lengthening each phase by up to half a second if comfortable.')
}

export function comfortPrompt(){
  return `<section class="comfort-check">
    <h3>How did the pace feel?</h3>
    <div class="comfort-actions" role="group" aria-label="Pace feedback">${Object.entries(responses).map(([k,v])=>
      `<button data-feel="${k}" aria-pressed="false">${v}</button>`).join('')}</div>
    <p class="coach-note" role="status">Optional · Save a choice with this session for a suggestion next time.</p>
  </section>`
}
export function planDescription(t){
  return fmt(t[0])+' s in · '+fmt(t[2])+' s out · '+rate(t)+' breaths/min'+
    (active(t)?' · No holds':' · Holds of '+fmt(t[1])+' s and '+fmt(t[3])+' s')
}
export function coachCard(plan,current){
  if(!plan || !plan.times || plan.times.every((v,i)=>v===current[i])) return ''
  return `<section class="panel coach-card">
    <div><div class="coach-kicker">${icon('wind',18)} Pace coach · For adults</div>
      <h3>${planDescription(plan.times)}</h3>
      <p>${plan.note}</p>
    </div>
    <div class="coach-actions"><button class="primary" id="applyCoach">Use this pace</button><button class="link" id="hideCoach">Dismiss</button></div>
  </section>`
}
