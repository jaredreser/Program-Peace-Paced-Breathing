import { validTimes, fmt, rate } from './engine.js'
import { balanceView } from './balance.js'
import { icon } from './icons.js'

const ages={'':'Optional',adult:'Adult (18 or older)',young:'Child or teen (under 18)'}
const genders={'':'Prefer not to say',woman:'Woman',man:'Man',nonbinary:'Nonbinary',other:'Another gender'}
const units={metric:'cm and kg',us:'ft, in and lb'}
const goals={
  start:'Try a longer exhale',
  shorter:'4 in, 6 out feels too slow',
  equal:'I prefer an even rhythm',
  slower:'Ready for a slower pace',
  natural:'Use my own rhythm',
  extend:'My sample + ½ s out'
}

const positive=(n,max)=>Number.isFinite(n) && n>0 && n<=max
function choice(values,key,fallback=''){
  return typeof key==='string' && Object.hasOwn(values,key)?key:fallback
}
export function profileData(data,preferredUnits='metric'){
  const age=choice(ages,data?.age)
  return {
    age,gender:choice(genders,data?.gender),units:choice(units,data?.units,preferredUnits),
    goal:age==='adult'?choice(goals,data?.goal,'start'):'start',
    cm:positive(data?.cm,305)?data.cm:null,
    kg:positive(data?.kg,700)?data.kg:null
  }
}

const tenth=n=>Math.round(n*10)/10
const lbKg=.45359237
export function fieldsFor({cm,kg},unit){
  if(unit==='metric') return {cm:cm?tenth(cm):'',kg:kg?tenth(kg):''}
  const height=tenth(cm/2.54)
  return {ft:cm?Math.floor(height/12):'',inch:cm?tenth(height%12):'',lb:kg?tenth(kg/lbKg):''}
}
export function measurements(fields,unit){
  if(unit==='metric') return {cm:fields.cm===''?null:+fields.cm,kg:fields.kg===''?null:+fields.kg}
  return {
    cm:fields.ft==='' && fields.inch===''?null:(+fields.ft*12 + +fields.inch)*2.54,
    kg:fields.lb===''?null:+fields.lb*lbKg
  }
}

// These are practice choices, not formulas for physiology. Gender, height
// and weight do not determine the length of either phase.
export function practicePlan(age,goal,sample){
  if(age!=='adult') return null
  if(goal==='natural' || goal==='extend'){
    if(!Number.isSafeInteger(sample?.count) || sample.count<2) return null
    const times=[tenth(sample.inhale),0,tenth(sample.exhale),0]
    if(!validTimes(times)) return null
    if(goal==='extend'){
      if(sample.exhale>sample.inhale || times[2]>59.5) return null
      times[2]=tenth(times[2]+.5)
      return {times,note:'Your inhale stays the same. Try half a second more on the way out only if that feels easy. There’s no target ratio to reach.'}
    }
    return {times,note:'Try these averages only if the sample felt comfortable. Quiet gaps are not added as holds.'}
  }
  const patterns={
    start:[[4,0,6,0],'Try an easy breath in and let it out gently. If it feels too long, shorten both phases.'],
    shorter:[[3,0,4,0],'Try shorter phases or follow your own rhythm. You never need to slow down to match the guide.'],
    equal:[[5,0,5,0],'Give both phases the same time. An even rhythm is fine if you find it comfortable.'],
    slower:[[5,0,7,0],'Only try this slower rhythm if 4 seconds in and 6 out already feel easy. Return to a faster pace whenever you like.']
  }
  const [times,note]=patterns[choice(goals,goal,'start')]
  return {times,note}
}

const field=(id,name,options,value)=>`<label for="${id}">${name}</label>
  <span class="select"><select id="${id}">${Object.entries(options).map(([key,text])=>
    `<option value="${key}" ${value===key?'selected':''}>${text}</option>`).join('')}</select>${icon('down',17)}</span>`

function sizeFields(unit,data){
  const values=fieldsFor(data,unit)
  const numeric=(key,label,min,max,step='any')=>`<label>${label}
    <input type="number" inputmode="${step==='1'?'numeric':'decimal'}" name="${key}" min="${min}" max="${max}" step="${step}" value="${values[key]}"></label>`
  return unit==='metric'?numeric('cm','Height (cm)',1,305)+numeric('kg','Weight (kg)',.1,700):
    numeric('ft','Height (ft)',0,10,1)+numeric('inch','Inches',0,11.99)+numeric('lb','Weight (lb)',.3,1543.2)
}

export function paceDialog({modal,dialog,profile,sample,fromSample,editing,inSession,onSave,onClear,onUse,onNatural}){
  const find=id=>dialog.querySelector('#'+id)
  const available=practicePlan('adult','natural',sample)
  const options={...goals}
  if(available) options.natural=fromSample?'Match this sample':'Match last saved sample'
  else delete options.natural
  if(!practicePlan('adult','extend',sample)) delete options.extend
  const initialGoal=available && fromSample?'natural':choice(options,profile.goal,'start')
  let currentUnits=profile.units, sizes={cm:profile.cm,kg:profile.kg}, plan
  modal(editing?'Practice profile':'Find my pace',`
    <form id="paceForm" autocomplete="off">
      ${field('ageBand','Age group',ages,profile.age)}
      <div id="comfort">
        ${field('paceGoal','What feels comfortable?',options,initialGoal)}
        <p class="profile-hint" id="sampleHint"></p>
      </div>
      <div id="suggestion" aria-live="polite"></div>
      <div id="practiceActions">
        <button type="button" class="${editing?'secondary':'primary'}" data-action="usePlan"></button>
        <p class="profile-hint">Try a few gentle breaths. Stop if you feel dizzy or short of breath.</p>
      </div>
      <details id="profileDetails" ${editing?'open':''}>
        <summary>Optional profile · Gender, height &amp; weight</summary>
        <p class="profile-hint">Age group and comfort guide the suggestions. Gender, height and weight are for your reference. Research hasn’t established exact breathing times from these details.</p>
        ${field('profileGender','Gender',genders,profile.gender)}
        ${field('profileUnits','Units',units,currentUnits)}
        <div id="sizeFields">${sizeFields(currentUnits,sizes)}</div>
      </details>
      <p class="profile-hint privacy-tip">${icon('lock',16)}<span>Choose Save profile to remember these details in this browser. Anyone using it can see them. Profile details stay out of exports.</span></p>
      <div class="profile-actions">
        <button class="${editing?'primary':'secondary'}" type="submit">Save profile</button>
        <button class="link" type="button" data-action="clearProfile">Clear profile</button>
      </div>
      <p class="profile-hint" role="status" id="profileStatus"></p>
    </form>`,key=>{
    if(key==='usePlan' && !inSession){
      if(find('ageBand').value==='young') onNatural()
      else if(plan) onUse(plan.times)
    }
    if(key==='clearProfile') onClear()
  },'pace-dialog')
  const form=find('paceForm')
  if(editing) form.append(find('suggestion'),find('practiceActions'))
  const use=form.querySelector('[data-action="usePlan"]')
  const message=find('profileStatus')
  function update(){
    const age=find('ageBand').value
    const adult=age==='adult'
    find('comfort').hidden=!adult
    plan=practicePlan(age,find('paceGoal').value,sample)
    find('sampleHint').textContent=available?
      (fromSample?'This sample':'Latest saved sample')+' · '+fmt(sample.inhale)+' s in, '+fmt(sample.exhale)+' s out':
      sample?'Matching needs at least two breaths and phases of 1 to 60 seconds.':
      'Save a sample of two or more comfortable breaths to add your own pace.'
    find('suggestion').innerHTML=plan?
      `${balanceView({inhale:plan.times[0],exhale:plan.times[2]},'Inhale to exhale')}
       <p class="plan-rate">${rate(plan.times)} breaths/min · No holds</p><p>${plan.note}</p>`:
      age==='young'?'<strong>Take your time</strong><p>Practice with a trusted adult. Imagine smelling a flower and gently blowing a bubble. Follow your own rhythm without counting seconds or holding your breath.</p>':
      '<strong>Start with your natural rhythm</strong><p>Choose an age group to see practice ideas. You can try them without saving a profile.</p>'
    find('practiceActions').hidden=inSession || !age
    use.textContent=adult?'Use this pace':'Try without a timer'
  }
  function readSizes(){
    const container=find('sizeFields')
    const fields={}
    for(const el of container.querySelectorAll('input')){
      el.setCustomValidity('')
      if(!el.reportValidity()) return false
      fields[el.name]=el.value
    }
    const values=measurements(fields,currentUnits)
    // Preserve unrounded values across unit switches when a field is unchanged.
    const old=fieldsFor(sizes,currentUnits)
    for(const [key,controls] of Object.entries(currentUnits==='metric'?{cm:['cm'],kg:['kg']}:{cm:['ft','inch'],kg:['lb']})){
      if(controls.every(name=>fields[name]===String(old[name]))) values[key]=sizes[key]
      if(values[key]!==null && !positive(values[key],key==='cm'?305:700)){
        const el=container.querySelector('[name="'+controls[0]+'"]')
        el.setCustomValidity('Enter a positive '+(key==='cm'?'height':'weight')+' within range or leave it blank.')
        el.reportValidity()
        return false
      }
    }
    sizes=values
    return true
  }
  find('profileUnits').onchange=e=>{
    if(!readSizes()){e.target.value=currentUnits;return}
    currentUnits=e.target.value
    find('sizeFields').innerHTML=sizeFields(currentUnits,sizes)
  }
  find('ageBand').onchange=find('paceGoal').onchange=update
  form.oninput=()=>{
    message.textContent=''
    for(const input of find('sizeFields').querySelectorAll('input')) input.setCustomValidity('')
  }
  form.addEventListener('invalid',()=>{find('profileDetails').open=true},true)
  form.onsubmit=e=>{
    e.preventDefault()
    if(!readSizes()) return
    const data=profileData({age:find('ageBand').value,goal:find('paceGoal').value,gender:find('profileGender').value,units:currentUnits,...sizes})
    message.textContent=onSave(data)?'Profile saved in this browser.':'Couldn’t save. Check your browser’s storage settings.'
  }
  update()
}
