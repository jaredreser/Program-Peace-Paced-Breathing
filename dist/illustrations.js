// Fine line drawings in the round frames from the book cover.
const metronome = `
  <path fill="currentColor" opacity=".065" stroke="none" d="M34 16H48L61 64H21Z"/>
  <path d="M21 64h40L48 16H34ZM24 54h34M23 58h36M26 64v2h4v-2m22 0v2h4v-2"/>
  <path d="m29 54 8-35h8l8 35zM41 21v27" stroke-width=".85"/>
  <path d="M38.8 24H43m-5 4h6m-6 4h6m-7 4h8m-8.5 4h9m-10 4h11" stroke-width=".8"/>
  <path d="M41 50 20 21" stroke-width="1.85"/>
  <path d="m24 31 5-4 6 8-5 4Z" fill="var(--medal)"/>
  <circle cx="41" cy="50" r="2.8" fill="var(--medal)"/>
  <path d="M19 17q4-4 9-4m-6 5q3-2 6-2" opacity=".6" stroke-width=".8"/>
`
const stopwatch = `
  <circle cx="40" cy="44" r="23"/>
  <circle cx="40" cy="44" r="20" stroke-width=".9"/>
  <path d="M36 21v-4h8v4m-9-4v-4h10v4Zm3-4v4m4-4v4m11 8 3-4 4 3-3 4m-2-8 6 5"/>
  ${Array.from({length:30},(_,i)=>`<path transform="rotate(${i*12} 40 44)" d="M40 26v${i%5?1.5:3}" stroke-width="${i%5?.8:1.25}"/>`).join('')}
  <path d="M40 44V31m0 13 10-6" stroke-width="2"/>
  <circle cx="40" cy="44" r="2" fill="currentColor"/>
  <path d="M40 51v7m-4-3.5h8" stroke-width=".8" opacity=".55"/>
`
const lungs = `
  <path d="M37.5 15v16c0 5-5 6-8 9m13.5-25v16c0 5 5 6 8 9M34 42l6-5 6 5" stroke-width="1.65"/>
  <path d="M37.5 16h5m-5 3h5m-5 3h5m-5 3h5m-5 3h5m-5 3h5m-5 3h5" stroke-width=".9"/>
  ${[false,true].map(mirror=>`<g transform="${mirror?'translate(80 0) scale(-1 1)':''}">
    <path d="M35 34c0-9-2-13-6-11-8 4-16 23-16 35 0 8 4 7 12 4l8-3c4-2 4-5 4-11l-1-7" fill="currentColor" fill-opacity=".055"/>
    <path d="M34 41q-5 1-9 11l-3 3m8-12 2 5-2 6m1-6 3 4m-6-7-5-1-4 2m4-2v-5l3-5m2 6-1-9m0 4 4-4m-6 18-4 1-3 4m3-4-2-2m4 6 1 3m-7 0 3-1m10-5 2 3m-4-8-2 5" stroke-width="1"/>
    <path d="M31 26q2 2 2 6M15 60q0-4 1-7m15 4-9 4m-2-23q3-7 6-10" opacity=".5" stroke-width=".85"/>
  </g>`).join('')}
`
const flower = `
  <path d="M40 39Q36 53 41 68M39 61Q27 60 23 48Q36 48 39 61ZM39 57Q45 43 57 44Q51 56 39 57Z"/>
  <circle cx="40" cy="29" r="6"/>
  ${Array.from({length:8},(_,i)=>`<path transform="rotate(${i*45} 40 29)" d="M37.5 23C24 7 56 7 42.5 23"/>`).join('')}
  <path d="M29 52l8 7m13-10-9 7" stroke-width=".8"/>`
const bubbles = `
  <path d="M12 44q6-5 13-3m-14 9q7-4 13-3m-9 9q6-4 10-4"/>
  ${[[39,46,13],[54,23,9],[60,42,4],[32,22,5],[56,56,3]].map(([x,y,r])=>`
    <g transform="translate(${x} ${y})"><circle r="${r}"/><path d="M${-r*.7} 0Q${-r*.7} ${-r*.7} 0 ${-r*.7}" stroke-width="1.2"/></g>`).join('')}`
const motifs = {metronome,stopwatch,lungs,flower,bubbles}
export const drawing = name => `<span class="medallion" aria-hidden="true">
  <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${motifs[name]}</svg></span>`
