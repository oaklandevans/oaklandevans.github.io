import { forwardFromYaw, v3, wrapAngle } from '../../shared/vec3'
import type { Vec3 } from '../../shared/vec3'
import { World } from './world'
import { initialEagle, stepFlight } from './flight'
import { checkContact } from './collision'
import type { Contact } from './collision'
import { BONUS, newScore, stepScore } from './scoring'
import type { BonusKind, ScoreState } from './scoring'
import { arrivalEstimate, ceilingAt, stageAtTime } from './stages'
import type { StageDef, StageN } from './stages'
import type { EagleState, FlightInput } from './types'
import { CRUISE_MS, RUN_SECONDS } from './constants'

export type RunPhase = 'flying' | 'crashed' | 'landing' | 'finished'

export interface RunState {
  phase: RunPhase
  /** Run clock, starting at startTime. */
  t: number
  timeLeft: number
  stage: StageDef
  eagle: EagleState
  score: number
  /** Distance along the canyon. */
  s: number
  finishS: number | null
  /** Landing progress, 0…1. */
  landing: number
  glanceTimer: number
}

export type RunEvent =
  | { type: 'flap' }
  | { type: 'glance'; side: -1 | 1 }
  | { type: 'crash'; what: Contact['what'] }
  | { type: 'bonus'; kind: BonusKind; points: number }
  | { type: 'stage'; n: StageN }
  | { type: 'finishLine' }
  | { type: 'landed' }

const SUBSTEP = 1 / 120
const MAX_DT = 0.05
const GLANCE_KICK = 25 * (Math.PI / 180)
const GLANCE_SLOW = 0.85
const GLANCE_IMMUNE_S = 0.5
const LANDING_MAX_S = 6
const LANDING_MIN_S = 2
/** The eagle stands this far above the top of the nest's pinnacle. */
const PERCH_M = 1
const LAND_SPEED = 4

interface Landing {
  p0: Vec3
  v0: Vec3
  p1: Vec3
  v1: Vec3
  duration: number
  elapsed: number
}

function velocityOf(e: EagleState): Vec3 {
  const f = forwardFromYaw(e.heading)
  const h = e.speed * Math.cos(e.pitch)
  return v3(f.x * h, e.speed * Math.sin(e.pitch), f.z * h)
}

/** Cubic Hermite position and velocity at u ∈ [0, 1] over a curve lasting T seconds. */
function hermite(l: Landing, u: number): { p: Vec3; v: Vec3 } {
  const T = l.duration
  const u2 = u * u
  const u3 = u2 * u
  const h00 = 2 * u3 - 3 * u2 + 1
  const h10 = u3 - 2 * u2 + u
  const h01 = -2 * u3 + 3 * u2
  const h11 = u3 - u2
  const d00 = 6 * u2 - 6 * u
  const d10 = 3 * u2 - 4 * u + 1
  const d01 = -6 * u2 + 6 * u
  const d11 = 3 * u2 - 2 * u
  const axis = (k: 'x' | 'y' | 'z'): [number, number] => [
    h00 * l.p0[k] + h10 * T * l.v0[k] + h01 * l.p1[k] + h11 * T * l.v1[k],
    (d00 * l.p0[k] + d10 * T * l.v0[k] + d01 * l.p1[k] + d11 * T * l.v1[k]) / T
  ]
  const [px, vx] = axis('x')
  const [py, vy] = axis('y')
  const [pz, vz] = axis('z')
  return { p: v3(px, py, pz), v: v3(vx, vy, vz) }
}

/** One run from the start to the nest: the fixed-step simulation the page drives each frame. */
export class EagleRun {
  readonly seed: number
  readonly world: World
  private readonly startTime: number
  private readonly collisions: boolean
  private readonly st: RunState
  private score: ScoreState = newScore()
  private carry = 0
  private landingCurve: Landing | null = null

  constructor(opts: { seed: number; startTime?: number; collisions?: boolean }) {
    this.seed = opts.seed
    this.startTime = opts.startTime ?? 0
    this.collisions = opts.collisions ?? true
    const t = this.startTime
    const eagle = initialEagle()
    eagle.pos.y = Math.min(eagle.pos.y, ceilingAt(t).hard - 40)
    this.st = {
      phase: 'flying',
      t,
      timeLeft: Math.max(0, RUN_SECONDS - t),
      stage: stageAtTime(t),
      eagle,
      score: 0,
      s: 0,
      finishS: null,
      landing: 0,
      glanceTimer: 0
    }
    this.world = new World(this.seed, (s) => arrivalEstimate(s, this.st.s, this.st.t, this.startTime))
    this.st.finishS = this.world.path.finishS
  }

  getState(): Readonly<RunState> {
    return this.st
  }

  step(input: FlightInput, dt: number): RunEvent[] {
    const events: RunEvent[] = []
    if (this.over()) return events
    this.world.update(this.st.s)
    this.st.finishS = this.world.path.finishS
    this.carry += Math.min(Math.max(dt, 0), MAX_DT)
    while (this.carry >= SUBSTEP - 1e-12) {
      this.carry -= SUBSTEP
      if (this.st.phase === 'flying') this.fly(input, events)
      else if (this.st.phase === 'landing') this.land(events)
      if (this.over()) {
        this.carry = 0
        break
      }
    }
    return events
  }

  private over(): boolean {
    return this.st.phase === 'crashed' || this.st.phase === 'finished'
  }

  private fly(input: FlightInput, events: RunEvent[]): void {
    const st = this.st
    const { path } = this.world
    const env = {
      cruise: CRUISE_MS[st.stage.n - 1],
      ceiling: ceilingAt(st.t),
      pathHeading: path.sample(st.s).heading,
      updraft: this.world.updraftAt(st.eagle.pos),
      inWaterfall: this.world.inWaterfall(st.eagle.pos)
    }
    st.eagle = stepFlight(st.eagle, input, env, SUBSTEP)
    if (st.eagle.flapTimer === 0) events.push({ type: 'flap' })
    st.s = path.nearest(st.eagle.pos.x, st.eagle.pos.z, st.s).s
    st.t += SUBSTEP
    st.timeLeft = Math.max(0, RUN_SECONDS - st.t)
    st.glanceTimer = Math.max(0, st.glanceTimer - SUBSTEP)

    if (this.collisions) {
      const hit = checkContact(st.eagle, this.world)
      if (hit?.kind === 'solid') {
        st.phase = 'crashed'
        events.push({ type: 'crash', what: hit.what })
        return
      }
      if (hit && st.glanceTimer <= 0) {
        const side = hit.side ?? 1
        // The wing that clipped something is knocked up: a left-wing hit rolls the eagle right.
        st.eagle = { ...st.eagle, bank: st.eagle.bank - side * GLANCE_KICK, speed: st.eagle.speed * GLANCE_SLOW }
        st.glanceTimer = GLANCE_IMMUNE_S
        events.push({ type: 'glance', side })
      }
    }

    const scored = stepScore(this.score, st.eagle, this.world, st.s, SUBSTEP)
    this.score = scored.score
    st.score = this.score.total
    for (const b of scored.bonuses) events.push({ type: 'bonus', ...b })

    const stage = stageAtTime(st.t)
    if (stage.n !== st.stage.n) {
      st.stage = stage
      events.push({ type: 'stage', n: stage.n })
    }

    if (st.finishS !== null && st.s >= st.finishS) {
      st.phase = 'landing'
      st.landing = 0
      events.push({ type: 'finishLine' })
      this.startLanding()
    }
  }

  private startLanding(): void {
    const e = this.st.eagle
    // The path is grown 1.2 km ahead, so the nest 300 m past the finish always exists by now.
    const nest = this.world.nest as Vec3
    const p1 = v3(nest.x, nest.y + PERCH_M, nest.z)
    const dir = forwardFromYaw(this.world.path.sample(this.st.finishS as number).heading)
    const dist = Math.hypot(p1.x - e.pos.x, p1.y - e.pos.y, p1.z - e.pos.z)
    const duration = Math.max(LANDING_MIN_S, Math.min(LANDING_MAX_S, dist / Math.max(e.speed, 1)))
    this.landingCurve = { p0: { ...e.pos }, v0: velocityOf(e), p1, v1: v3(dir.x * LAND_SPEED, 0, dir.z * LAND_SPEED), duration, elapsed: 0 }
  }

  private land(events: RunEvent[]): void {
    const st = this.st
    const l = this.landingCurve as Landing
    l.elapsed = Math.min(l.duration, l.elapsed + SUBSTEP)
    st.t += SUBSTEP
    st.timeLeft = Math.max(0, RUN_SECONDS - st.t)
    const u = l.elapsed / l.duration
    st.landing = u
    const { p, v } = hermite(l, u)
    const horiz = Math.hypot(v.x, v.z)
    const e = st.eagle
    const heading = horiz > 0.01 ? e.heading + wrapAngle(Math.atan2(-v.x, -v.z) - e.heading) : e.heading
    st.eagle = {
      ...e,
      pos: p,
      heading,
      pitch: Math.atan2(v.y, horiz),
      bank: e.bank * Math.exp(-3 * SUBSTEP),
      speed: Math.hypot(horiz, v.y),
      liftVy: 0,
      wingFold: Math.max(0, e.wingFold - 4 * SUBSTEP)
    }
    st.s = this.world.path.nearest(p.x, p.z, st.s).s
    if (u >= 1) {
      st.phase = 'finished'
      st.landing = 1
      this.score = { ...this.score, total: this.score.total + BONUS.finish }
      st.score = this.score.total
      events.push({ type: 'landed' }, { type: 'bonus', kind: 'finish', points: BONUS.finish })
    }
  }
}
