// Brief, non-musical cues synthesized on the device. No network or mic needed.
let audio
let ringing
export function unlock(){
  try {
    const Context = window.AudioContext || window.webkitAudioContext
    if(Context) {
      audio ??= new Context()
      if(audio.state === 'suspended') audio.resume().catch(()=>{})
    }
    return !!audio
  } catch { return false }
}
export function silence(){
  try{ringing?.stop()}catch{}
  if(window.speechSynthesis?.speaking) speechSynthesis.cancel()
}
export function cue(index, prefs, preview=false){
  silence()
  if(prefs.vibrate && !preview && navigator.vibrate) navigator.vibrate(index===0 ? 110 : [65,80,65])
  if(!prefs.sound && !preview) return
  if(prefs.cue==='Voice' && window.speechSynthesis){
    const speech = new SpeechSynthesisUtterance(['Inhale','Hold','Exhale','Hold','Session complete'][index])
    speech.lang='en-US'
    speech.volume=prefs.volume/100
    speech.rate=.87
    speechSynthesis.speak(speech)
  }else if(audio){
    const t=audio.currentTime, gain=audio.createGain()
    const length = index===1||index===3 ? .36 : 1.1
    const source = audio.createOscillator()
    const frequency = [590,490,390,490,740][index]
    source.frequency.setValueAtTime(frequency,t)
    if(prefs.cue==='Glide') source.frequency.exponentialRampToValueAtTime(frequency*(index===0?1.6:index===2?.64:1),t+length*.8)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(prefs.volume*.0022,t+.048)
    gain.gain.exponentialRampToValueAtTime(.0001,t+length)
    source.connect(gain).connect(audio.destination)
    source.start(t)
    source.stop(t+length+.01)
    source.onended=()=>{source.disconnect();gain.disconnect()}
    ringing=source
  }
}
