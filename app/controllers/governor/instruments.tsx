import { css, type Handle } from 'remix/ui'

import { T } from '../../ui/shell.tsx'
import {
  BAND,
  DT,
  SETPOINT,
  SHIFT_SECONDS,
  SHIFT_TICKS,
  type Ledger,
  type Snap,
  type TracePoint,
} from './still.ts'

// ---------------------------------------------------------------------------
// The still: burner, vessel, gauge, and the two tanks it runs into.
// ---------------------------------------------------------------------------

const DIAL = { x: 240, y: 104, r: 72, span: 60 }

function dialPoint(temp: number, radius: number): [number, number] {
  let frac = Math.max(-1, Math.min(1, (temp - SETPOINT) / DIAL.span))
  let angle = frac * (Math.PI * 0.7)
  return [DIAL.x + radius * Math.sin(angle), DIAL.y - radius * Math.cos(angle)]
}

function dialArc(from: number, to: number, radius: number): string {
  let [x1, y1] = dialPoint(from, radius)
  let [x2, y2] = dialPoint(to, radius)
  let large = to - from > DIAL.span * 1.43 ? 1 : 0
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${radius} ${radius} 0 ${large} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`
}

export function StillView(
  handle: Handle<{ reading: number; burner: number; cold: boolean; ledger: Ledger }>,
) {
  return () => {
    let { reading, burner, cold, ledger } = handle.props
    let [nx, ny] = dialPoint(reading, DIAL.r - 14)
    let flame = 8 + burner * 0.42
    let base = 268

    return (
      <svg
        viewBox="0 0 480 300"
        mix={svgStyle}
        role="img"
        aria-label={`Gauge reads ${Math.round(reading)} degrees, burner at ${Math.round(burner)} percent`}
      >
        {/* Vessel and firebox */}
        <path d="M 150 216 V 30 Q 150 12 168 12 H 312 Q 330 12 330 30 V 216 Z" fill={T.panel} stroke={T.ink} stroke-width="1.4" />
        <path d="M 162 216 V 274 H 318 V 216" fill="none" stroke={T.ink} stroke-width="1.4" />
        <g>
          {[200, 240, 280].map((x, i) => {
            let h = flame * (i === 1 ? 1 : 0.8)
            return (
              <path
                key={`flame-${x}`}
                d={`M ${x - 11} ${base} Q ${x - 13} ${base - h * 0.5} ${x} ${base - h} Q ${x + 13} ${base - h * 0.5} ${x + 11} ${base} Z`}
                fill={T.accent}
                opacity="0.85"
              />
            )
          })}
        </g>
        <text x="240" y="292" text-anchor="middle" mix={labelStyle}>
          BURNER {Math.round(burner)}%
        </text>

        {/* Gauge */}
        <circle cx={DIAL.x} cy={DIAL.y} r={DIAL.r + 8} fill={T.paperWarm} stroke={T.ink} stroke-width="1.2" />
        <path d={dialArc(SETPOINT - DIAL.span, SETPOINT + DIAL.span, DIAL.r)} fill="none" stroke={T.ink} stroke-width="1" opacity="0.5" />
        <path d={dialArc(SETPOINT - BAND, SETPOINT + BAND, DIAL.r - 4)} fill="none" stroke={T.ink} stroke-width="10" opacity="0.8" />
        <g>
          {[-60, -40, -20, 20, 40, 60].map((offset) => {
            let [x1, y1] = dialPoint(SETPOINT + offset, DIAL.r)
            let [x2, y2] = dialPoint(SETPOINT + offset, DIAL.r - 8)
            return <line key={`tick-${offset}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={T.ink} stroke-width="1" />
          })}
        </g>
        <line x1={DIAL.x} y1={DIAL.y} x2={nx} y2={ny} stroke={T.accent} stroke-width="3" />
        <circle cx={DIAL.x} cy={DIAL.y} r="5" fill={T.ink} />
        <text x={DIAL.x} y={DIAL.y + 42} text-anchor="middle" mix={readingStyle}>
          {Math.round(reading)}°F
        </text>
        <text x="240" y="205" text-anchor="middle" mix={labelStyle}>
          {cold ? 'COLD SNAP' : 'WEATHER CALM'}
        </text>

        {/* Outlets */}
        <path d="M 330 60 H 402 V 92" fill="none" stroke={T.ink} stroke-width="1.4" />
        <path d="M 150 60 H 78 V 92" fill="none" stroke={T.ink} stroke-width="1.4" />
        <Tank x={28} label="SLOP" gallons={ledger.slop} color={T.accent} />
        <Tank x={352} label="GASOLINE" gallons={ledger.good} color={T.inkSoft} />
      </svg>
    )
  }
}

function Tank(handle: Handle<{ x: number; label: string; gallons: number; color: string }>) {
  return () => {
    let { x, label, gallons, color } = handle.props
    let h = (gallons / SHIFT_TICKS) * 140
    return (
      <g>
        <rect x={x} y={232 - h} width="100" height={h} fill={color} opacity="0.75" />
        <rect x={x} y="92" width="100" height="140" fill="none" stroke={T.ink} stroke-width="1.4" />
        <text x={x + 50} y="252" text-anchor="middle" mix={labelStyle}>
          {label}
        </text>
        <text x={x + 50} y="270" text-anchor="middle" mix={labelStyle}>
          {gallons} gal
        </text>
      </g>
    )
  }
}

// ---------------------------------------------------------------------------
// Strip chart: true temperature against what the gauge claimed.
// ---------------------------------------------------------------------------

const W = 720
const H = 230
const PAD = { left: 52, right: 12, top: 12, bottom: 26 }

export function StripChart(
  handle: Handle<{ trace: readonly TracePoint[]; snaps: readonly Snap[] }>,
) {
  return () => {
    let { trace, snaps } = handle.props
    let now = trace.length * DT
    let lo = SETPOINT - 40
    let hi = SETPOINT + 40
    for (let p of trace) {
      lo = Math.min(lo, p.temp, p.reading)
      hi = Math.max(hi, p.temp, p.reading)
    }
    let sx = (seconds: number) =>
      PAD.left + (seconds / SHIFT_SECONDS) * (W - PAD.left - PAD.right)
    let sy = (temp: number) =>
      PAD.top + ((hi - temp) / (hi - lo)) * (H - PAD.top - PAD.bottom)
    let path = (key: 'temp' | 'reading') =>
      trace
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${sx((i + 1) * DT).toFixed(1)} ${sy(p[key]).toFixed(1)}`)
        .join(' ')

    return (
      <div>
        <svg viewBox={`0 0 ${W} ${H}`} mix={svgStyle} role="img" aria-label="Still temperature over the shift">
          {/* Each list has its own <g>: keyed lists beside unkeyed siblings leave
              stale nodes behind when the chart redraws. */}
          <g>
            {snaps
              .filter((s) => s.start < now)
              .map((s, i) => (
                <g key={`snap-${i}`}>
                  <rect
                    x={sx(s.start)}
                    y={PAD.top}
                    width={sx(Math.min(s.end, now)) - sx(s.start)}
                    height={H - PAD.top - PAD.bottom}
                    fill={T.ink}
                    opacity="0.07"
                  />
                  <text x={sx(s.start) + 4} y={PAD.top + 12} mix={tickStyle}>
                    COLD SNAP
                  </text>
                </g>
              ))}
          </g>
          <rect
            x={PAD.left}
            y={sy(SETPOINT + BAND)}
            width={W - PAD.left - PAD.right}
            height={sy(SETPOINT - BAND) - sy(SETPOINT + BAND)}
            fill={T.inkSoft}
            opacity="0.2"
          />
          <g>
            {[SETPOINT - BAND, SETPOINT, SETPOINT + BAND].map((t) => (
              <g key={`y-${t}`}>
                <line x1={PAD.left} y1={sy(t)} x2={W - PAD.right} y2={sy(t)} stroke={T.ink} stroke-width="0.5" opacity="0.45" />
                {(t === SETPOINT || hi - lo < 160) && (
                  <text x={PAD.left - 6} y={sy(t) + 4} text-anchor="end" mix={tickStyle}>
                    {t}°
                  </text>
                )}
              </g>
            ))}
          </g>
          <g>
            {[0, 15, 30, 45, 60].map((s) => (
              <text
                key={`x-${s}`}
                x={sx(s)}
                y={H - 8}
                text-anchor={s === 60 ? 'end' : 'middle'}
                mix={tickStyle}
              >
                {s}s
              </text>
            ))}
          </g>
          <g>
            {trace.length > 1 && (
              <>
                <path d={path('reading')} fill="none" stroke={T.ink} stroke-width="0.8" opacity="0.4" />
                <path d={path('temp')} fill="none" stroke={T.accent} stroke-width="2" />
              </>
            )}
          </g>
        </svg>
        <div mix={legendStyle}>
          <span>
            <span mix={trueSwatchStyle} /> True temperature
          </span>
          <span>
            <span mix={gaugeSwatchStyle} /> Gauge reading
          </span>
          <span>
            <span mix={bandSwatchStyle} /> Quality band
          </span>
        </div>
      </div>
    )
  }
}

const svgStyle = css({ display: 'block', width: '100%', height: 'auto' })
const labelStyle = css({ fontSize: '12px', fontFamily: 'inherit', fill: T.ink, letterSpacing: '0.08em' })
const readingStyle = css({ fontSize: '18px', fontWeight: 700, fontFamily: 'inherit', fill: T.ink })
const tickStyle = css({
  fontSize: '11px',
  fontFamily: 'inherit',
  fill: T.ink,
  opacity: 0.7,
  // The chart scales down with the screen, so its labels scale up.
  '@media (max-width: 720px)': { fontSize: '20px' },
})

const legendStyle = css({
  display: 'flex',
  flexWrap: 'wrap',
  gap: '6px 18px',
  marginTop: '8px',
  fontSize: '10px',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
})
const swatchBase = {
  display: 'inline-block',
  width: '16px',
  marginRight: '4px',
  verticalAlign: 'middle',
} as const
const trueSwatchStyle = css({ ...swatchBase, borderTop: `2px solid ${T.accent}` })
const gaugeSwatchStyle = css({ ...swatchBase, borderTop: `1px solid ${T.ink}`, opacity: 0.5 })
const bandSwatchStyle = css({ ...swatchBase, height: '10px', background: T.inkSoft, opacity: 0.25 })
