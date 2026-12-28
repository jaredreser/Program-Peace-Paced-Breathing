import { patternMs, position } from './engine.js'

// One period per breath. Holds consume real horizontal space in the trace.
export const period = 408
export const amplitude = 76
const yAt = fill => amplitude * Math.cos(Math.PI * fill)
const round = n => Number(n.toFixed(3))

export function wavePath(times) {
  const cycle = patternMs(times)
  let path = 'M' + (-2*period) + ' ' + amplitude
  for (let n=-2; n<3; n++) {
    let offset=0
    for (const [index,seconds] of times.entries()) {
      const duration = Math.round(seconds*1000)
      if (!duration) continue
      // Sample each half-cosine independently so even short phases stay smooth.
      const samples = index%2 ? 1 : 64
      for(let j=1; j<=samples; j++) {
        const f = j / samples
        const fill = [f,1,1-f,0][index]
        const x = period * (n + (offset + duration*f)/cycle)
        path += 'L' + round(x) + ' ' + round(yAt(fill))
      }
      offset += duration
    }
  }
  return path
}

export function guidePoint(times,elapsed) {
  const cycle=patternMs(times)
  const {fill} = position(times,elapsed)
  return {
    offset: round(-period*(elapsed%cycle)/cycle),
    y: round(yAt(fill)),
    fill
  }
}

export function createGuide(panel) {
  const trace=panel.querySelector('#trace')
  const color=panel.querySelector('#traceColor')
  const curve=panel.querySelector('#waveCurve')
  const shade=panel.querySelector('#waveShade')
  const marker=panel.querySelector('#marker')
  const meter=panel.querySelector('#meterLevel')
  const mini=document.querySelector('#mini .meter')
  let lastTimes=''
  function prepare(times) {
    const key=times.join('/')
    if(key===lastTimes) return
    lastTimes=key
    const path=wavePath(times)
    trace.setAttribute('d',path)
    shade.setAttribute('d',path+'V104H'+(-2*period)+'Z')
  }
  function update(times,elapsed=null){
    prepare(times)
    const still = elapsed===null || document.documentElement.dataset.motion==='off'
    const time = still ? times[0]*500 : elapsed
    const {offset,y,fill} = guidePoint(times,time)
    const shift = 'translate('+offset+' 0)'
    curve.setAttribute('transform',shift)
    color.setAttribute('gradientTransform','translate('+(-offset)+' 0)')
    marker.style.top=(50+y/2)+'%'
    meter.style.transform='scaleY('+fill+')'
    mini.style.setProperty('--fill',fill)
  }
  return {update}
}
