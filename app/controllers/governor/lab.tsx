import { clientEntry, css, on, type Handle, type SerializableProps } from 'remix/ui'

import { ControlChart } from '../../ui/control-chart.tsx'
import {
  DraftingButton,
  FieldSlider,
  FONT_STACK,
  Panel,
  Readout,
  SheetHeader,
  T,
} from '../../ui/shell.tsx'
import { StillView, StripChart } from './instruments.tsx'
import {
  BATCH_TICKS,
  CALM_AMBIENT,
  DEFAULT_CONDITIONS,
  DT,
  SETPOINT,
  SHIFT_SECONDS,
  SHIFT_TICKS,
  Shift,
  naturalLimits,
  runUntouched,
  type Conditions,
  type GovernorSettings,
  type Ledger,
  type Mode,
} from './still.ts'

interface GovernorLabProps extends SerializableProps {}

const SPEEDS = [1, 4] as const
const NUDGES = [-5, -1, 1, 5] as const

export const GovernorLab = clientEntry(
  '/assets/app/controllers/governor/lab.tsx#GovernorLab',
  function GovernorLab(handle: Handle<GovernorLabProps>) {
    let limits = naturalLimits()
    let conditions: Conditions = { ...DEFAULT_CONDITIONS }
    let mode: Mode = 'hands'
    // Mediocre on purpose. Finding a better gain is the exercise.
    let settings: GovernorSettings = { gain: 0.15, deadband: 0 }
    let governorSpeed: (typeof SPEEDS)[number] = 1
    let shift = new Shift(conditions)
    let running = false
    // Best shifts under the current conditions, and the control for them.
    let best: Record<Mode, Ledger | null> = { hands: null, governor: null }
    let untouched: Ledger | null = null

    let pending = 0
    let lastFrame: number | null = null

    if (typeof requestAnimationFrame !== 'undefined') {
      let frameId = requestAnimationFrame(function tick(now) {
        if (handle.signal.aborted) return
        if (running && lastFrame != null) {
          let speed = mode === 'governor' ? governorSpeed : 1
          pending += (Math.min(now - lastFrame, 250) / 1000) * speed
          let advanced = false
          while (pending >= DT && !shift.done) {
            shift.step(mode === 'governor' ? settings : undefined)
            pending -= DT
            advanced = true
          }
          if (shift.done) finish()
          if (advanced) handle.update()
        }
        lastFrame = now
        frameId = requestAnimationFrame(tick)
      })
      handle.signal.addEventListener('abort', () => cancelAnimationFrame(frameId))
    }

    function finish() {
      running = false
      let ledger = shift.ledger()
      let previous = best[mode]
      if (!previous || ledger.net > previous.net) best[mode] = ledger
      untouched ??= runUntouched(conditions).ledger()
    }

    function restart() {
      shift = new Shift(conditions)
      running = false
      pending = 0
      handle.update()
    }

    function setConditions(patch: Partial<Conditions>) {
      conditions = { ...conditions, ...patch }
      // Scores only compare within identical conditions.
      best = { hands: null, governor: null }
      untouched = null
      restart()
    }

    function setMode(next: Mode) {
      mode = next
      restart()
    }

    function toggleRun() {
      if (shift.done) shift = new Shift(conditions)
      running = !running
      pending = 0
      handle.update()
    }

    function setBurner(value: number) {
      shift.burner = Math.max(0, Math.min(100, value))
      handle.update()
    }

    return () => {
      let ledger = shift.ledger()
      let batches = shift.batches()
      let started = shift.ticks > 0
      let governed = mode === 'governor'
      let outside = batches.filter((b) => b > limits.ucl || b < limits.lcl).length

      return (
        <article mix={pageStyle}>
          <SheetHeader
            fig="Fig. 8.0 — Closed loop"
            title="The Governor"
            subtitle="You are the stillman. Keep the needle in the band and gasoline runs to the tank. Run hot and the cut drains to slop; run cold and it never leaves the still. The burner answers late, and the gauge jitters. Work a shift by hand, then bolt on a governor."
          />

          <div mix={twoColStyle}>
            <div mix={columnStyle}>
              <Panel label="Fig. 8.1 — Gasoline still" padding={20}>
                <div mix={benchStyle}>
                  <StillView
                    reading={shift.reading}
                    burner={shift.burner}
                    cold={shift.ambient() < CALM_AMBIENT - 5}
                    ledger={ledger}
                  />
                  <div>
                    <Choices
                      label="Who runs the burner"
                      options={[
                        ['hands', 'Hands'],
                        ['governor', 'Governor'],
                      ]}
                      value={mode}
                      onChoose={(v) => setMode(v as Mode)}
                    />
                    <div mix={runRowStyle}>
                      <DraftingButton primary onClick={toggleRun}>
                        {running
                          ? '‖ Pause'
                          : shift.done
                            ? '▶ Run again'
                            : started
                              ? '▶ Resume'
                              : '▶ Start shift'}
                      </DraftingButton>
                      <DraftingButton onClick={restart} disabled={!started}>
                        Reset
                      </DraftingButton>
                    </div>
                    {governed ? (
                      <div key="governor">
                        <FieldSlider
                          label="Gain"
                          unit="%/°F"
                          value={settings.gain}
                          min={0}
                          max={1.2}
                          step={0.05}
                          format={(v) => v.toFixed(2)}
                          onChange={(gain) => {
                            settings = { ...settings, gain }
                            handle.update()
                          }}
                        />
                        <FieldSlider
                          label="Deadband"
                          unit="°F"
                          value={settings.deadband}
                          min={0}
                          max={30}
                          onChange={(deadband) => {
                            settings = { ...settings, deadband }
                            handle.update()
                          }}
                        />
                        <Choices
                          label="Clock speed"
                          options={SPEEDS.map((v) => [String(v), `${v}×`])}
                          value={String(governorSpeed)}
                          onChoose={(v) => {
                            governorSpeed = v === '4' ? 4 : 1
                            handle.update()
                          }}
                        />
                      </div>
                    ) : (
                      <div key="hands">
                        <FieldSlider
                          label="Burner"
                          unit="%"
                          value={Math.round(shift.burner)}
                          min={0}
                          max={100}
                          onChange={setBurner}
                        />
                        <div mix={nudgeRowStyle}>
                          {NUDGES.map((n) => (
                            <button
                              key={`nudge-${n}`}
                              type="button"
                              aria-label={`Burner ${n > 0 ? 'up' : 'down'} ${Math.abs(n)} percent`}
                              mix={[choiceStyle, on('click', () => setBurner(shift.burner + n))]}
                            >
                              {n > 0 ? `+${n}` : `−${-n}`}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <Readout k="Clock" v={`${shift.seconds.toFixed(0)} / ${SHIFT_SECONDS}s`} />
                    <Readout k="Net this shift" v={dollars(ledger.net)} accent />
                    <p mix={noteStyle}>
                      {governed
                        ? 'Gain is how hard it pushes back per degree of error. Deadband is the error it agrees to ignore.'
                        : 'Drag the burner or nudge it. The still feels each move late.'}
                    </p>
                  </div>
                </div>
              </Panel>

              <Panel label="Fig. 8.2 — Strip chart" padding={20}>
                <StripChart trace={shift.trace} snaps={shift.snaps} />
              </Panel>

              <Panel label="Fig. 8.3 — Control chart of the cut" padding={20}>
                <ControlChart
                  title={`Mean temperature per ${BATCH_TICKS * DT}s batch`}
                  points={batches}
                  cl={limits.cl}
                  ucl={limits.ucl}
                  lcl={limits.lcl}
                  yMin={Math.min(SETPOINT - 20, ...batches.map((b) => b - 4))}
                  yMax={Math.max(SETPOINT + 20, ...batches.map((b) => b + 4))}
                  xLabel="Batch"
                  width={760}
                />
                <p mix={noteStyle}>
                  Limits show what this still does in calm weather with nobody touching it.{' '}
                  {batches.length > 0 &&
                    `${outside} of ${batches.length} batches outside so far.`}
                </p>
              </Panel>
            </div>

            <aside mix={columnStyle}>
              <Panel label="Shift ledger" padding={16}>
                <LedgerTable
                  hands={best.hands}
                  governor={best.governor}
                  untouched={untouched}
                />
                <p mix={noteStyle} aria-live="polite">
                  {verdict(best.hands, best.governor, untouched)}
                </p>
              </Panel>

              <Panel label="Conditions" padding={16}>
                <Choices
                  label="Weather"
                  options={[
                    ['calm', 'Calm'],
                    ['coldSnap', 'Cold snaps'],
                  ]}
                  value={conditions.weather}
                  onChoose={(v) => setConditions({ weather: v as Conditions['weather'] })}
                />
                <FieldSlider
                  label="Burner lag"
                  unit="s"
                  value={conditions.lag}
                  min={0}
                  max={3}
                  step={0.2}
                  format={(v) => v.toFixed(1)}
                  onChange={(lag) => setConditions({ lag })}
                />
                <FieldSlider
                  label="Gauge noise"
                  unit="°F"
                  value={conditions.gaugeNoise}
                  min={0}
                  max={15}
                  onChange={(gaugeNoise) => setConditions({ gaugeNoise })}
                />
                <DraftingButton
                  full
                  onClick={() => setConditions({ seed: Math.floor(Math.random() * 10_000) })}
                >
                  Draw a new shift
                </DraftingButton>
                <p mix={noteStyle}>
                  Shift no. {conditions.seed}. Every operator gets the same weather and the same
                  jitter, so changing anything here clears the ledger.
                </p>
              </Panel>

              <Panel label="Drafting note" padding={16}>
                <p mix={plainNoteStyle}>
                  Try it in this order. Calm, by hand: the best move is to leave the knob alone.
                  Cold snaps, by hand: now you must act, through a burner that answers late. Then
                  the governor: raise the gain until it holds the band, and keep going until it
                  rings.
                </p>
                <p mix={noteStyle}>
                  Last, turn up the gauge noise. A deadband stops the governor chasing jitter in
                  calm weather, and costs you when the cold is real. Nothing here is free; the
                  loop is just quicker and steadier than you are.
                </p>
              </Panel>
            </aside>
          </div>
        </article>
      )
    }
  },
)

function dollars(value: number): string {
  let rounded = Math.round(value)
  return rounded < 0 ? `−$${-rounded}` : `$${rounded}`
}

function verdict(hands: Ledger | null, governor: Ledger | null, untouched: Ledger | null): string {
  if (!untouched) return 'Finish a shift to open the ledger.'
  if (hands && governor) {
    let gap = Math.round(governor.net - hands.net)
    if (gap > 5) return `The governor beat your best shift by ${dollars(gap)}. It never looks away.`
    if (gap < -5) return `Your hands are ahead by ${dollars(-gap)}. The governor can be tuned. Can you?`
    return 'Too close to call.'
  }
  let gap = Math.round((hands ?? governor!).net - untouched.net)
  let who = hands ? 'You' : 'The governor'
  if (gap < -5) return `${who} earned ${dollars(-gap)} less than leaving the burner alone. The corrections were the variation.`
  if (gap > 5) return `${who} earned ${dollars(gap)} more than leaving the burner alone.${hands ? ' Now let the governor try the same shift.' : ''}`
  return `${who} matched an untouched burner. In calm weather there is nothing to win.`
}

function LedgerTable(
  handle: Handle<{ hands: Ledger | null; governor: Ledger | null; untouched: Ledger | null }>,
) {
  return () => {
    let { hands, governor, untouched } = handle.props
    let rows: [string, (l: Ledger) => string][] = [
      ['Net', (l) => dollars(l.net)],
      ['In band', (l) => `${Math.round((l.good / SHIFT_TICKS) * 100)}%`],
      ['Slop, gal', (l) => String(l.slop)],
      ['Unboiled, gal', (l) => String(l.under)],
      ['Fuel', (l) => dollars(l.fuelCost)],
      ['Spread', (l) => `±${l.spread.toFixed(1)}°`],
    ]
    return (
      <table mix={tableStyle}>
        <thead>
          <tr>
            <th scope="col">Best</th>
            <th scope="col">Hands</th>
            <th scope="col">Gov.</th>
            <th scope="col">Nobody</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, format]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {[hands, governor, untouched].map((l, i) => (
                <td key={`c-${i}`}>{l ? format(l) : '—'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    )
  }
}

function Choices(
  handle: Handle<{
    label: string
    options: readonly (readonly [string, string])[]
    value: string
    onChoose: (value: string) => void
  }>,
) {
  return () => {
    let { label, options, value, onChoose } = handle.props
    return (
      <div role="group" aria-label={label} mix={choiceGroupStyle}>
        <div mix={choiceLabelStyle}>{label}</div>
        <div mix={choiceRowStyle}>
          {options.map(([id, text]) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === value ? 'true' : 'false'}
              mix={[id === value ? choiceActiveStyle : choiceStyle, on('click', () => onChoose(id))]}
            >
              {text}
            </button>
          ))}
        </div>
      </div>
    )
  }
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const pageStyle = css({ display: 'flex', flexDirection: 'column', gap: '28px' })

const twoColStyle = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) 340px',
  gap: '24px',
  alignItems: 'flex-start',
  '@media (max-width: 1100px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
})

const columnStyle = css({ display: 'flex', flexDirection: 'column', gap: '20px', minWidth: 0 })

const benchStyle = css({
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1.5fr) minmax(260px, 1fr)',
  gap: '24px',
  alignItems: 'center',
  '@media (max-width: 720px)': { gridTemplateColumns: 'minmax(0, 1fr)' },
})

const nudgeRowStyle = css({
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: '6px',
  marginBottom: '14px',
})

const runRowStyle = css({
  display: 'grid',
  gridTemplateColumns: '1.6fr 1fr',
  gap: '6px',
  marginBottom: '12px',
})

const choiceBase = {
  appearance: 'none',
  flex: 1,
  fontFamily: FONT_STACK,
  fontSize: '12px',
  fontWeight: 700,
  letterSpacing: '0.06em',
  padding: '9px 6px',
  border: `1px solid ${T.ink}`,
  cursor: 'pointer',
  touchAction: 'manipulation',
  '&:focus-visible': { outline: `2px solid ${T.accent}`, outlineOffset: '2px' },
} as const

const choiceStyle = css({
  ...choiceBase,
  background: 'transparent',
  color: T.ink,
  '&:hover': { background: T.panelStrong },
})
const choiceActiveStyle = css({ ...choiceBase, background: T.ink, color: T.paper })
const choiceGroupStyle = css({ marginBottom: '14px' })
const choiceRowStyle = css({ display: 'flex', gap: '6px' })
const choiceLabelStyle = css({
  fontSize: '11px',
  letterSpacing: '0.06em',
  textTransform: 'uppercase',
  opacity: 0.7,
  marginBottom: '6px',
})

const plainNoteStyle = css({ margin: 0, fontSize: '11px', lineHeight: 1.55 })
const noteStyle = css({ margin: '10px 0 0', fontSize: '11px', lineHeight: 1.55 })

const tableStyle = css({
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: '11px',
  '& th, & td': { padding: '6px 0', textAlign: 'right', borderTop: `1px dashed ${T.ink}` },
  '& thead th': { borderTop: 'none' },
  '& th:first-child': { textAlign: 'left', fontWeight: 400 },
  '& tbody tr:first-child td': { fontWeight: 700, color: T.accent },
})
