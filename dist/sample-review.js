import { icon } from './icons.js'
import { sampleStats } from './breath-analysis.js'
import { graph, phaseBlocks, tappedReport } from './sample-report.js'

const time=t=>t.toFixed(1)+' s'
const round=t=>Math.round(t*10)/10
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value))

// Two phases sharing a boundary must move together. Explicit quiet gaps and
// incomplete final cycles keep separate endpoints when editing an estimate.
export function timingMarkers(cycles){
  const marks=[]
  const mark=(at,label,active=false)=>{
    const last=marks.at(-1)
    if(last && Math.abs(last.at-at)<.001){
      last.label=label
      return last
    }
    const point={at,label,active}
    marks.push(point)
    return point
  }
  const pairs=cycles.map((c,i)=>{
    const name='Breath '+(i+1)+' · '
    const start=mark(c.start,name+'Inhale starts')
    const inEnd=mark(c.start+c.inhale,name+'Inhale ends',true)
    const out=mark(c.outStart,name+'Exhale starts')
    const outEnd=mark(c.outStart+c.exhale,name+'Exhale ends',true)
    const end=c.period ? mark(c.start+c.period,name+'Next inhale') : null
    return {start,inEnd,out,outEnd,end}
  })
  function read(){
    return pairs.map(({start,inEnd,out,outEnd,end})=>({
      start:start.at,inhale:inEnd.at-start.at,outStart:out.at,
      exhale:outEnd.at-out.at,period:end?end.at-start.at:null
    }))
  }
  return {marks,read}
}

export function markedBreaths(report,marks){
  if(marks.length%2===0 || marks.some(t=>!Number.isFinite(t) || t<0 || t>report.duration)) return null
  const data=tappedReport(marks,report.duration)
  if(data.error) return null
  const {cycles,stats,duration}=data
  return {cycles,stats,duration,trace:report.trace,method:'marked'}
}

const prompts={
  few:'We couldn’t find a complete pair automatically.',
  flat:'The sound level changed very little.',
  loud:'Parts of the signal were clipped.',
  quiet:'The microphone picked up very little sound.',
  unclear:'Some changes of direction were hard to separate.'
}

function layout(report){
  const {duration,error}=report
  const heading=error?'Review your waveform':'Adjust your timings'
  const help=error?(prompts[error]||prompts.unclear)+' You can still mark a breath here, from one inhale through the exhale to the next inhale.':
    'Choose a transition and move the line to adjust it. You can also mark a new set of breaths.'
  return `<section class="panel sample-card wave-review">
    <div class="sample-head"><h1 tabindex="-1">${heading}</h1><p class="muted">${help}</p></div>
    <div class="review-select">
      <label for="turnSelect">Transition</label>
      <select id="turnSelect"></select>
    </div>
    <p class="review-prompt" role="status"></p>
    ${graph(report)}
    <div class="wave-seek">
      <button class="secondary" data-edit="minus" aria-label="Move earlier by 0.1 seconds">${icon('minus',18)}</button>
      <input id="waveTime" type="range" min="0" max="${duration}" step="0.1" aria-label="Position on waveform">
      <button class="secondary" data-edit="plus" aria-label="Move later by 0.1 seconds">${icon('plus',18)}</button>
    </div>
    <div class="wave-info">
      <output id="cursorTime" for="waveTime"></output>
      <span class="muted">Tap the wave or move the slider.</span>
    </div>
    <div class="actions wave-actions">
      <button class="secondary" data-edit="undo">Undo</button>
      <button class="primary" data-edit="mark"></button>
      <button class="primary" data-edit="use">${icon('check')}Use timings</button>
    </div>
    <div class="review-links">
      ${error?`<button class="link" data-sample="reset">${icon('reset',17)}New sample</button>
        <button class="link" data-sample="manual">${icon('touch',17)}Tap instead</button>`:
        `<button class="link" data-sample="back">Back to report</button>
        <button class="link" data-edit="clear">Mark from scratch</button>`}
    </div>
  </section>
  <p class="sample-privacy">${icon('lock',17)}<span>Microphone off. No audio saved. This waveform clears when you leave.</span></p>`
}

export function showReview(root,report,commit){
  const {duration,trace}=report
  root.innerHTML=layout(report)
  const card=root.querySelector('.wave-review')
  const find=q=>card.querySelector(q)
  const control=k=>find('[data-edit="'+k+'"]')
  const plot=find('.sample-plot')
  const slider=find('#waveTime')
  const select=find('#turnSelect')
  const cursor=document.createElement('div')
  cursor.className='wave-cursor'
  plot.append(cursor)
  const {marks,read}=timingMarkers(report.cycles||[])
  let editing=marks.length>0
  const added=[]
  let position=0,low=0,high=duration

  function move(t,initial=false){
    position=initial ? t : clamp(round(t),low,high)
    const pct=(100*position/duration)+'%'
    cursor.style.left=pct
    slider.value=position
    slider.style.setProperty('--pct',pct)
    slider.setAttribute('aria-valuetext',time(position))
    find('#cursorTime').textContent=time(position)
    control('minus').disabled=position<=low
    control('plus').disabled=position>=high
    if(editing){
      marks[select.selectedIndex].at=position
      find('.phase-blocks').innerHTML=phaseBlocks(read(),duration)
    }else{
      const needed=added.length===0 ? .8 : added.length%2 ? .4 : 0
      const tooClose=added.length && position-added.at(-1)<.4-1e-8
      control('mark').disabled=tooClose || duration-position<needed-1e-8
    }
  }
  function choose(){
    const i=select.selectedIndex
    const prev=marks[i-1],next=marks[i+1],mark=marks[i]
    low=prev ? prev.at+(mark.active ? .4 : 0) : 0
    high=next ? next.at-(next.active ? .4 : 0) : duration
    // Preserve sub-tenth precision until someone actually moves a marker.
    low=Math.min(mark.at,low)
    high=Math.max(mark.at,high)
    move(mark.at,true)
  }
  function refresh(at=0){
    find('.review-select').hidden=!editing
    find('.review-prompt').hidden=editing
    control('undo').hidden=editing
    control('mark').hidden=editing
    if(control('clear')) control('clear').hidden=!editing
    if(editing){
      select.innerHTML=marks.map(m=>'<option>'+m.label+'</option>').join('')
      select.selectedIndex=marks.findIndex(m=>m.label.endsWith('Exhale starts'))
      choose()
      return
    }
    const count=Math.max(0,Math.floor((added.length-1)/2))
    const next=added.length===0?'inhale':added.length%2?'exhale':'next inhale'
    const hint=count?count+' complete '+(count===1?'breath':'breaths')+'. ':''
    const finished=count && added.length%2===1 && duration-added.at(-1)<.8
    const instruction=finished?'Ready to use your timings.':'Move the line to the start of your '+next+'.'
    find('.review-prompt').textContent=hint+instruction
    control('mark').textContent='Mark '+next
    control('mark').hidden=!!finished
    control('undo').disabled=!added.length
    control('use').hidden=!count || added.length%2===0
    const blocks=[]
    for(let i=0;i+1<added.length;i+=2){
      const start=added[i],outStart=added[i+1]
      blocks.push({start,inhale:outStart-start,outStart,exhale:(added[i+2]??outStart)-outStart})
    }
    find('.phase-blocks').innerHTML=phaseBlocks(blocks,duration)
    low=0
    high=duration
    move(at)
  }
  select.onchange=choose
  slider.oninput=()=>move(Number(slider.value))
  plot.onclick=event=>{
    const {left,width}=plot.getBoundingClientRect()
    if(width) move((event.clientX-left)/width*duration)
  }
  control('minus').onclick=()=>move(position-.1)
  control('plus').onclick=()=>move(position+.1)
  control('clear')?.addEventListener('click',()=>{
    editing=false
    refresh()
    slider.focus({preventScroll:true})
  })
  control('mark').onclick=()=>{
    added.push(position)
    refresh(position)
    slider.focus({preventScroll:true})
  }
  control('undo').onclick=()=>refresh(added.pop())
  control('use').onclick=()=>{
    if(editing){
      const cycles=read()
      commit({cycles,duration,trace,stats:sampleStats(cycles),method:'adjusted'})
    }else{
      const result=markedBreaths(report,added)
      if(result) commit(result)
    }
  }
  refresh()
}
