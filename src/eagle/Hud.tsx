import type { ReactElement } from 'react'

export interface Popup {
  id: number
  text: string
}

export interface HudData {
  timeLeft: number
  score: number
  /** 0…1 */
  stamina: number
}

export const formatClock = (seconds: number): string => {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

const ARC_R = 16
const ARC_LEN = 2 * Math.PI * ARC_R

/** Time left, score, a stamina ring for flapping, and short-lived bonus popups. */
export default function Hud({ data, popups }: { data: HudData; popups: readonly Popup[] }): ReactElement {
  const stamina = Math.max(0, Math.min(1, data.stamina))
  return (
    <div className="ec-hud" aria-live="off">
      <div className="ec-hud-time" aria-label="Time left">
        {formatClock(data.timeLeft)}
      </div>
      <div className="ec-hud-score" aria-label="Score">
        {data.score.toLocaleString('en-US')}
      </div>
      <svg className="ec-hud-stamina" viewBox="0 0 40 40" role="img" aria-label={`Stamina ${Math.round(stamina * 100)}%`}>
        <circle cx="20" cy="20" r={ARC_R} className="ec-arc-bg" />
        <circle
          cx="20"
          cy="20"
          r={ARC_R}
          className={`ec-arc ${stamina < 0.18 ? 'low' : ''}`}
          strokeDasharray={`${ARC_LEN * stamina} ${ARC_LEN}`}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <div className="ec-popups">
        {popups.map((p) => (
          <div key={p.id} className="ec-popup">
            {p.text}
          </div>
        ))}
      </div>
    </div>
  )
}
