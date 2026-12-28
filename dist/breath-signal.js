// Each frame becomes a handful of sound levels. No PCM leaves this processor.
export const framesPerSecond = 25
const edges = [160,250,370,550,800,1100,1450,1900,2500,3200,4000,5000,6300,7800]
const db = power => 10*Math.log10(Math.max(1e-12,power))

// Short-time spectrum with a Hann window. Use the actual input sample rate on
// both phones and computers. Reuse the FFT buffers in the audio thread.
export class SoundFrames {
  constructor(rate,send){
    this.send=send
    this.rate=rate
    this.length=Math.round(rate/framesPerSecond)
    this.filled=0
    this.clipped=0
    const n=this.n=2**Math.ceil(Math.log2(this.length))
    this.re=new Float32Array(n)
    this.im=new Float32Array(n)
    this.window=Float32Array.from({length:this.length},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(this.length-1)))
    this.cos=Float32Array.from({length:n/2},(_,i)=>Math.cos(2*Math.PI*i/n))
    this.sin=Float32Array.from({length:n/2},(_,i)=>-Math.sin(2*Math.PI*i/n))
    this.order=new Uint32Array(n)
    for(let i=1;i<n;i++) this.order[i]=(this.order[i>>1]>>1)+(i%2 ? n/2 : 0)
    this.bins=edges.map(f=>Math.min(n/2,Math.round(f*n/rate)))
  }
  push(samples){
    for(let i=0;i<samples.length;i++){
      const x=samples[i]
      if(Math.abs(x)>=.995) this.clipped++
      this.re[this.order[this.filled]]=x*this.window[this.filled]
      if(++this.filled===this.length){
        this.send(this.spectrum())
        this.filled=this.clipped=0
        this.re.fill(0)
        this.im.fill(0)
      }
    }
  }
  spectrum(){
    const {re,im,n,cos,sin,bins}=this
    for(let width=2;width<=n;width*=2){
      const half=width/2, stride=n/width
      for(let k=0;k<n;k+=width){
        for(let j=0;j<half;j++){
          const a=k+j, b=a+half, z=j*stride
          const x=cos[z]*re[b]-sin[z]*im[b]
          const y=cos[z]*im[b]+sin[z]*re[b]
          re[b]=re[a]-x
          im[b]=im[a]-y
          re[a]+=x
          im[a]+=y
        }
      }
    }
    const scale=2/(n*this.length*.375)
    let sum=0, peak=0, previous=0, older=0
    const bands=[]
    for(let j=1;j<bins.length;j++){
      let power=0
      for(let k=bins[j-1];k<bins[j];k++){
        const v=re[k]*re[k]+im[k]*im[k]
        power+=v
        peak=Math.max(peak,older+previous+v)
        older=previous
        previous=v
      }
      bands.push(db(power*scale))
      sum+=power
    }
    return {bands,level:db(sum*scale),tone:sum?peak/sum:0,clip:this.clipped/this.length}
  }
}
