import type { GameEvent } from '../engine/types'

/** Tiny synthesized sound effects via Web Audio — no audio files to ship. */
export class SoundFx {
  private ctx: AudioContext | null = null
  private noise: AudioBuffer | null = null
  private lastCannon = 0
  muted = false

  /** Must be called from a user gesture (e.g. the Start button) for browsers to allow audio. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume()
      return
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    this.ctx = new Ctor()
    const len = this.ctx.sampleRate
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  }

  play(events: readonly GameEvent[]): void {
    if (this.muted || !this.ctx) return
    for (const ev of events) {
      switch (ev.type) {
        case 'shot':
          if (ev.owner === 'player' && ev.kind === 'cannon') {
            if (this.ctx.currentTime - this.lastCannon > 0.07) {
              this.lastCannon = this.ctx.currentTime
              this.tone(180, 90, 0.06, 'square', 0.05)
            }
          } else if (ev.kind === 'missile') this.burst(0.5, 1800, 0.12)
          else if (ev.kind === 'rocket') this.burst(0.7, 900, 0.1)
          else this.tone(520, 260, 0.12, 'sawtooth', 0.025)
          break
        case 'explosion':
          this.burst(0.5 + ev.size * 0.3, 500, 0.35)
          break
        case 'hit':
          this.tone(90, 40, 0.15, 'square', 0.08)
          break
        case 'lock':
          this.tone(1300, 1300, 0.08, 'sine', 0.06)
          break
        case 'pickup':
          this.tone(600, 1200, 0.18, 'triangle', 0.08)
          break
        case 'islanderHit':
          this.tone(300, 150, 0.4, 'triangle', 0.08)
          break
        case 'checkpoint':
          this.tone(880, 1760, 0.22, 'sine', 0.07)
          break
        case 'convoy':
          if (ev.outcome === 'arrived') this.tone(660, 990, 0.3, 'triangle', 0.07)
          else this.tone(220, 70, 0.6, 'sawtooth', 0.06)
          break
        case 'breakdown':
          this.burst(0.35, 700, 0.1)
          this.tone(240, 60, 0.5, 'triangle', 0.08)
          break
        case 'crewAboard':
          this.tone(520, 780, 0.16, 'triangle', 0.08)
          this.tone(780, 1170, 0.34, 'triangle', 0.06)
          break
        case 'tower':
          if (ev.state === 'dark') this.tone(420, 40, 1.2, 'sawtooth', 0.07)
          else if (ev.state === 'warning') this.tone(740, 740, 0.5, 'square', 0.04)
          else this.tone(60, 480, 0.9, 'sawtooth', 0.07)
          break
        default:
          break
      }
    }
  }

  private tone(from: number, to: number, dur: number, type: OscillatorType, vol: number): void {
    const ctx = this.ctx
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, t)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur)
    gain.gain.setValueAtTime(vol, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(ctx.destination)
    osc.start(t)
    osc.stop(t + dur)
  }

  private burst(dur: number, cutoff: number, vol: number): void {
    const ctx = this.ctx
    if (!ctx || !this.noise) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(cutoff, t)
    filter.frequency.exponentialRampToValueAtTime(80, t + dur)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(vol, t)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(filter).connect(gain).connect(ctx.destination)
    src.start(t)
    src.stop(t + dur)
  }

  dispose(): void {
    void this.ctx?.close()
    this.ctx = null
  }
}
