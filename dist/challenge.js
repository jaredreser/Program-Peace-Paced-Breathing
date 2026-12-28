import { localDay } from './engine.js'
import { exercises } from './exercises.js'
import { drawing } from './illustrations.js'
import { icon } from './icons.js'

// Each day revisits a Program Peace exercise with a different point of attention.
export const pathway=[
  ['0.0','Meet your rhythm','Notice how a breath feels before you follow the guide.'],
  ['3.3','An easy beginning','Let your shoulders rest as the next breath starts.'],
  ['3.4','The turn','Notice the moment an inhale gives way to an exhale.'],
  ['1.1','A quiet hum','Try a soft hum on the way out. Stop while it still feels easy.'],
  ['4.2','A wider view','See what is at the edges of your vision without straining.'],
  ['4.6','Release your brow','Notice what happens to your forehead as you breathe out.'],
  ['0.0','One week in','Try the same pace you used at the start. How does it feel today?'],
  ['3.3','An even inhale','Notice the beginning, middle and end of a comfortable inhale.'],
  ['1.1','Find a gentle note','Let your lips touch lightly as you hum at a comfortable pitch.'],
  ['3.4','Leave room','Notice natural pauses without trying to make them longer.'],
  ['4.2','Rest your gaze','Let your gaze settle on a familiar object. Blink when you want to.'],
  ['4.9','Look up','Try a short phrase with your chin level and jaw loose.'],
  ['4.6','Let the effort go','Release the muscles between your eyebrows after a small frown.'],
  ['0.0','Check in','Notice your breathing before and after a familiar practice.'],
  ['4.10','An easy connection','Practice a soft glance with a willing partner or a mirror.'],
  ['1.1','Less volume','Try a quieter hum. Rest your voice between sounds.'],
  ['3.3','Gentle airflow','Notice where you feel the air coming in most clearly.'],
  ['4.9','Pause in conversation','Let a natural breath come before your next sentence.'],
  ['4.2','A relaxed face','Keep your eyes comfortable while noticing your jaw and cheeks.'],
  ['3.4','Smooth transitions','Observe one full breath without trying to perfect it.'],
  ['0.0','Return to your pace','Try a pace that felt comfortable on a previous day.'],
  ['4.10','Listen with ease','Notice your breath as you listen, with no need to hold a gaze.'],
  ['3.3','Quiet shoulders','Let the breath arrive without lifting your shoulders deliberately.'],
  ['4.6','After the expression','Notice how your forehead settles between expressions.'],
  ['1.1','Sound and silence','Alternate a soft hum with an ordinary, quiet breath.'],
  ['4.9','A comfortable voice','Say a familiar sentence and rest before running out of air.'],
  ['4.10','A friendly glance','Practice looking away and returning at your own pace.'],
  ['3.4','An unhurried turn','Allow the next inhale to begin when it feels natural.'],
  ['4.2','Take it with you','Try a relaxed gaze in a different quiet spot.'],
  ['0.0','Look back','Compare how practice feels now with your first day. Choose one habit to keep.']
]
const awards=[
  [1,'First breath','lungs'],[7,'Rhythm','metronome'],[14,'Awareness','flower'],
  [21,'Consistency','stopwatch'],[30,'Program Peace','bubbles']
]
const isDay=d=>typeof d==='string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && localDay(new Date(d+'T12:00:00'))===d
export function challengeState(data,records,date=new Date()){
  const today=localDay(date)
  if(!isDay(data?.start)) return null
  const valid=day=>isDay(day) && day>=data.start && day<=today
  const manual=Array.isArray(data.manual)?[...new Set(data.manual.filter(valid))]:[]
  const guided=new Set(records.filter(r=>r.complete && r.breaths && valid(r.date)).map(r=>r.date))
  const dates=[...new Set([...manual,...guided])].sort().slice(0,30)
  const count=dates.length
  const done=dates.includes(today)
  const finished=count===30
  const day=finished?30:count+(done?0:1)
  const [id,title,prompt]=pathway[day-1]
  const exercise=exercises.find(ex=>ex.id===id)
  const badge=awards.find(([at])=>count===at)?.[1]
  return {start:data.start,manual,dates,day,count,today,done,finished,title,prompt,exercise,badge,
    timed:guided.has(today),checked:manual.includes(today)}
}
export function checkIn(state){
  const {start,manual,today,checked}=state
  return {start,manual:checked?manual.filter(d=>d!==today):[...manual,today]}
}
const action=(key,label,style='primary')=>`<button class="${style}" data-challenge="${key}">${label}</button>`
export function challengeLink(state){
  return `<a href="#exercises" data-challenge-link class="challenge-link">
    ${icon('star',19)}<span>${!state?'Explore the 30-day challenge':state.finished?'30-day challenge complete':`Day ${state.day} · ${state.title}${state.done?' · Done':''}`}</span>${icon('down',16)}</a>`
}
export function challengeView(state,young,inSession){
  if(!state) return `<section class="panel challenge-intro" id="challenge">
    ${drawing('flower')}<div><h2>30 days of Program Peace</h2>
      <p>A new focus for each practice day. Earn five illustrated badges as you go. Take days off whenever you like.</p>
      <p class="challenge-fine">Join to track your practice in this browser. Today’s completed sessions count.</p>
    </div>${action('join','Join challenge')}</section>`
  const {day,title,prompt,exercise,dates,count,finished,done,timed,checked}=state
  const showPlan=!finished && !done
  return `<section class="panel challenge" id="challenge">
    <div class="heading"><h2>30 days of Program Peace</h2><b>${count} / 30 days</b></div>
    <div class="challenge-feature">
      <div class="challenge-text">
        <div class="coach-kicker">${finished?'Challenge complete':done?'Day '+day+' complete':'Day '+day+' · '+(young?'At your own pace':exercise.category)}</div>
        <h3>${finished?'You practiced on 30 days':title}</h3>
        <p>${finished?'All five badges are yours. Revisit a favorite exercise or look back at your progress.':
          done?'You’ve earned today’s credit. Come back another day for the next practice.':
          young?'Practice with a trusted adult. Imagine smelling a flower and blowing a bubble at your own pace.':prompt}</p>
        ${showPlan && !inSession?action('today',young?'Practice together':icon('play',17)+exercise.name):''}
        ${finished?'<a class="secondary" href="#progress">View progress</a>':''}
      </div>
      <ol class="challenge-grid" aria-label="Practice days">${pathway.map((_,i)=>`<li
        class="${i<count?'earned':''}" ${showPlan&&day===i+1?'aria-current="step"':''}
        aria-label="Day ${i+1}${dates[i]?', practiced '+dates[i]:''}" title="${dates[i]||'Day '+(i+1)}">${i+1}</li>`).join('')}</ol>
    </div>
    <div class="award-shelf">${awards.map(([at,label,motif])=>`<div class="${count>=at?'earned':''}">
      ${drawing(motif)}<b>${label}</b><small>${count>=at?'Earned · ':''}Day ${at}</small></div>`).join('')}</div>
    <p class="challenge-fine">One credit per day. Finish a guided session with at least one cycle or mark an untimed practice. You can skip days without losing your place.</p>
    <div class="challenge-links">
      ${!timed && (!finished||checked)?action('check',checked?'Undo today’s check-in':'I practiced without a timer','link'):''}
      ${action('leave','Leave challenge','link')}
    </div>
  </section>`
}
