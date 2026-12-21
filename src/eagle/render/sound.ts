import type { RunEvent, RunState } from '../engine/run'
import type { World } from '../engine/world'
import { mixLevels } from './soundMix'

/** A recorded cry, used if present (CC0, listed in public/eagle/CREDITS.md); otherwise one is synthesized. */
const CRY_URL = '/eagle/sound/eagle-cry.mp3'
/** How quickly the continuous sounds follow the flight, seconds. */
const FOLLOW_S = 0.15

interface Loop {
  gain: GainNode
  filter?: BiquadFilterNode
}

/**
 * Eagle Canyon's sound, all Web Audio: wind that rises with speed, the river below, waterfalls and
 * power-line hum as you near them, and short sounds for flaps, glances, crashes and the eagle's cry.
 */
export class EagleSound {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private noise: AudioBuffer | null = null
  private wind: Loop | null = null
  private river: Loop | null = null
  private waterfall: Loop | null = null
  private hum: Loop | null = null
  private cryBuffer: AudioBuffer | null = null
  private _muted = false

  get muted(): boolean {
    return this._muted
  }

  set muted(on: boolean) {
    this._muted = on
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.05)
  }

  /** Must be called from a user gesture (a key press or tap) for browsers to allow audio. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const ctx = new Ctor()
    this.ctx = ctx
    this.master = ctx.createGain()
    this.master.gain.value = this._muted ? 0 : 1
    this.master.connect(ctx.destination)

    // Two seconds of white noise, looped by every continuous sound at a different offset.
    const len = ctx.sampleRate * 2
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1

    this.wind = this.noiseLoop('bandpass', 300, 0.8, 0)
    this.river = this.noiseLoop('lowpass', 480, 0.7, 0.6)
    this.waterfall = this.noiseLoop('lowpass', 1300, 0.5, 1.2)
    this.hum = this.humLoop()
    void this.loadCry()
  }

  private noiseLoop(type: BiquadFilterType, freq: number, q: number, offset: number): Loop | null {
    const ctx = this.ctx
    if (!ctx || !this.noise || !this.master) return null
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = type
    filter.frequency.value = freq
    filter.Q.value = q
    const gain = ctx.createGain()
    gain.gain.value = 0
    src.connect(filter).connect(gain).connect(this.master)
    src.start(0, offset)
    return { gain, filter }
  }

  /** Mains hum: 60 Hz with its 120 Hz overtone. */
  private humLoop(): Loop | null {
    const ctx = this.ctx
    if (!ctx || !this.master) return null
    const gain = ctx.createGain()
    gain.gain.value = 0
    for (const [f, v] of [
      [60, 1],
      [120, 0.5]
    ] as const) {
      const osc = ctx.createOscillator()
      osc.frequency.value = f
      const g = ctx.createGain()
      g.gain.value = v
      osc.connect(g).connect(gain)
      osc.start()
    }
    gain.connect(this.master)
    return { gain }
  }

  private async loadCry(): Promise<void> {
    const ctx = this.ctx
    if (!ctx) return
    try {
      const res = await fetch(CRY_URL)
      // A missing file can come back as the site's HTML page; only real audio is decoded.
      if (!res.ok || !(res.headers.get('content-type') ?? '').startsWith('audio/')) return
      this.cryBuffer = await ctx.decodeAudioData(await res.arrayBuffer())
    } catch {
      // No recording: the synthesized cry is used.
    }
  }

  /** Follow the flight: wind with speed, the river with height, waterfalls and cables with distance. */
  update(state: Readonly<RunState>, world: World): void {
    const ctx = this.ctx
    if (!ctx) return
    const e = state.eagle
    const flying = state.phase === 'flying' || state.phase === 'landing'
    const m = mixLevels({
      speed: e.speed,
      altitude: e.pos.y - world.terrain.waterLevel,
      waterfallDist: world.nearestWaterfallDist(e.pos),
      cableDist: world.nearestCableDist(e.pos)
    })
    const t = ctx.currentTime
    const set = (loop: Loop | null, gain: number): void => {
      loop?.gain.gain.setTargetAtTime(gain, t, FOLLOW_S)
    }
    set(this.wind, flying ? m.wind.gain : 0)
    this.wind?.filter?.frequency.setTargetAtTime(m.wind.freq, t, FOLLOW_S)
    set(this.river, m.river)
    set(this.waterfall, m.waterfall)
    set(this.hum, m.hum)
  }

  play(events: readonly RunEvent[]): void {
    if (!this.ctx) return
    for (const ev of events) {
      switch (ev.type) {
        case 'flap':
          this.whoosh()
          break
        case 'glance':
          this.tone(130, 55, 0.14, 'sine', 0.35)
          this.burst(0.12, 700, 0.12)
          break
        case 'crash':
          this.tone(95, 30, 0.6, 'sine', 0.6)
          this.burst(0.7, 900, 0.4)
          break
        case 'finishLine':
          this.cry()
          break
        default:
          break
      }
    }
  }

  /** The eagle's cry: the recording if there is one, else a thin whistled yelp. */
  cry(): void {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    if (this.cryBuffer) {
      const src = ctx.createBufferSource()
      src.buffer = this.cryBuffer
      const g = ctx.createGain()
      g.gain.value = 0.5
      src.connect(g).connect(this.master)
      src.start()
      return
    }
    // Two descending, slightly wavering whistles: "kee-ahh".
    const t0 = ctx.currentTime
    for (const [start, dur, from, peak, to] of [
      [0, 0.32, 2300, 3100, 2500],
      [0.36, 0.55, 2900, 3000, 1700]
    ] as const) {
      const t = t0 + start
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(from, t)
      osc.frequency.linearRampToValueAtTime(peak, t + dur * 0.25)
      osc.frequency.exponentialRampToValueAtTime(to, t + dur)
      const vib = ctx.createOscillator()
      vib.frequency.value = 38
      const vibDepth = ctx.createGain()
      vibDepth.gain.value = 60
      vib.connect(vibDepth).connect(osc.frequency)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(g).connect(this.master)
      osc.start(t)
      vib.start(t)
      osc.stop(t + dur)
      vib.stop(t + dur)
    }
  }

  /** A wingbeat: a quick swell of filtered noise sweeping upward. */
  private whoosh(): void {
    const ctx = this.ctx
    if (!ctx || !this.noise || !this.master) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'bandpass'
    f.Q.value = 1.2
    f.frequency.setValueAtTime(350, t)
    f.frequency.exponentialRampToValueAtTime(1100, t + 0.25)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.08)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random())
    src.stop(t + 0.26)
  }

  private tone(from: number, to: number, dur: number, type: OscillatorType, vol: number): void {
    const ctx = this.ctx
    if (!ctx || !this.master) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur)
    gain.gain.setValueAtTime(vol, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(this.master)
    osc.start(t)
    osc.stop(t + dur)
  }

  private burst(dur: number, freq: number, vol: number): void {
    const ctx = this.ctx
    if (!ctx || !this.noise || !this.master) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(freq, t)
    f.frequency.exponentialRampToValueAtTime(80, t + dur)
    const g = ctx.createGain()
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random())
    src.stop(t + dur)
  }

  dispose(): void {
    void this.ctx?.close()
    this.ctx = null
    this.master = null
  }
}
