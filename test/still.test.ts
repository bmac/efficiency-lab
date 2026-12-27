import { describe, it } from 'node:test'
import * as assert from 'node:assert/strict'

import {
  BAND,
  BIAS,
  CALM_AMBIENT,
  DEFAULT_CONDITIONS,
  SETPOINT,
  SHIFT_SECONDS,
  SHIFT_TICKS,
  Shift,
  ambientAt,
  coldSnaps,
  governorBurner,
  gradeOf,
  naturalLimits,
  runGovernor,
  runUntouched,
  type Conditions,
} from '../app/controllers/governor/still.ts'
import { mean } from '../app/stats.ts'

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1)
const TUNED = { gain: 0.5, deadband: 0 }

function averageNet(run: (conditions: Conditions) => Shift, patch: Partial<Conditions>): number {
  return mean(SEEDS.map((seed) => run({ ...DEFAULT_CONDITIONS, ...patch, seed }).ledger().net))
}

interface Hand {
  /** Seconds between corrections. */
  every: number
  /** Burner % added per °F of error seen. */
  push: number
  /** Extra burner % per °F the error has grown since the last look. */
  anticipate: number
  /** Errors this small are left alone. */
  ignore: number
}

// A person at the knob: reads the needle half a second late, averages out some
// jitter, and nudges the burner from wherever it already is.
function runHand(conditions: Conditions, hand: Hand): Shift {
  let shift = new Shift(conditions)
  let previous = 0
  while (!shift.done) {
    if (shift.ticks > 4 && shift.ticks % Math.round(hand.every * 10) === 0) {
      let seen = shift.trace.slice(Math.max(0, shift.ticks - 9), shift.ticks - 4)
      let error = SETPOINT - mean(seen.map((p) => p.reading))
      if (Math.abs(error) > hand.ignore) {
        let move = hand.push * error + hand.anticipate * (error - previous)
        shift.burner = Math.min(100, Math.max(0, shift.burner + move))
      }
      previous = error
    }
    shift.step()
  }
  return shift
}

describe('governorBurner', () => {
  let settings = { gain: 0.5, deadband: 4 }

  it('pushes against the error in proportion to the gain', () => {
    assert.equal(governorBurner(SETPOINT - 10, settings), BIAS + 5)
    assert.equal(governorBurner(SETPOINT + 10, settings), BIAS - 5)
  })

  it('ignores errors inside the deadband', () => {
    assert.equal(governorBurner(SETPOINT - 4, settings), BIAS)
  })

  it('stays within the valve travel', () => {
    assert.equal(governorBurner(0, settings), 100)
    assert.equal(governorBurner(1000, settings), 0)
  })
})

describe('grading', () => {
  it('includes the band edges', () => {
    assert.equal(gradeOf(SETPOINT + BAND), 'good')
    assert.equal(gradeOf(SETPOINT - BAND), 'good')
    assert.equal(gradeOf(SETPOINT + BAND + 0.1), 'slop')
    assert.equal(gradeOf(SETPOINT - BAND - 0.1), 'under')
  })
})

describe('Shift', () => {
  it('replays exactly for the same conditions', () => {
    let a = runGovernor(DEFAULT_CONDITIONS, TUNED)
    let b = runGovernor(DEFAULT_CONDITIONS, TUNED)
    assert.deepEqual(a.trace, b.trace)
  })

  it('stops at the end of the shift with every gallon graded', () => {
    let shift = runUntouched(DEFAULT_CONDITIONS)
    shift.step()
    assert.equal(shift.ticks, SHIFT_TICKS)
    let { good, slop, under } = shift.ledger()
    assert.equal(good + slop + under, SHIFT_TICKS)
  })

  it('feels a burner change only after the lag', () => {
    let conditions = { ...DEFAULT_CONDITIONS, lag: 1 }
    let still = new Shift(conditions)
    let moved = new Shift(conditions)
    moved.burner = 100
    for (let i = 0; i < 10; i++) {
      still.step()
      moved.step()
    }
    assert.equal(moved.temp, still.temp)
    still.step()
    moved.step()
    assert.ok(moved.temp > still.temp)
  })

  it('schedules cold snaps inside the shift and returns to calm between them', () => {
    for (let seed of SEEDS) {
      let snaps = coldSnaps(seed)
      assert.equal(snaps.length, 2)
      assert.ok(snaps[1].end < SHIFT_SECONDS)
      assert.equal(ambientAt(0, snaps), CALM_AMBIENT)
      assert.equal(ambientAt(snaps[1].start, snaps), CALM_AMBIENT)
      assert.ok(ambientAt(snaps[0].start + 3, snaps) < CALM_AMBIENT - 30)
    }
  })
})

// The claims the sheet makes. If a tuning change breaks one of these, the lab
// is teaching something its own model does not show.
describe('what the lab teaches', () => {
  it('calm weather needs no touching: fiddling widens the spread and costs money', () => {
    let untouched = averageNet(runUntouched, {})
    let fiddled = averageNet(
      (c) => runHand(c, { every: 1, push: 0.15, anticipate: 0, ignore: 0 }),
      {},
    )
    assert.ok(untouched > 470, `untouched earned ${untouched}`)
    assert.ok(fiddled < untouched * 0.5, `fiddling earned ${fiddled} vs ${untouched}`)
  })

  it('leaving the burner alone fails in a cold snap', () => {
    let untouched = averageNet(runUntouched, { weather: 'coldSnap' })
    let governed = averageNet((c) => runGovernor(c, TUNED), { weather: 'coldSnap' })
    assert.ok(governed > untouched * 1.5, `${governed} vs ${untouched}`)
  })

  it('a tuned governor beats the best simulated hand in a cold snap', () => {
    let governed = averageNet((c) => runGovernor(c, TUNED), { weather: 'coldSnap' })
    let best = -Infinity
    for (let every of [0.5, 1, 1.5]) {
      for (let push of [0.02, 0.05, 0.1, 0.2]) {
        for (let anticipate of [0, 0.15, 0.3, 0.45]) {
          for (let ignore of [0, 4, 8]) {
            let hand = { every, push, anticipate, ignore }
            best = Math.max(best, averageNet((c) => runHand(c, hand), { weather: 'coldSnap' }))
          }
        }
      }
    }
    assert.ok(governed > best * 1.15, `governor ${governed} vs best hand ${best}`)
  })

  it('gain has a middle: timid drifts out of band, aggressive rings', () => {
    let net = (gain: number) =>
      averageNet((c) => runGovernor(c, { gain, deadband: 0 }), { weather: 'coldSnap' })
    let tuned = net(0.5)
    assert.ok(tuned > net(0.15) * 1.25)
    assert.ok(tuned > net(1.1) * 2)
  })

  it('a deadband steadies a jittery gauge in calm weather', () => {
    let net = (deadband: number) =>
      averageNet((c) => runGovernor(c, { gain: 0.5, deadband }), { gaugeNoise: 14 })
    assert.ok(net(20) > net(0) * 1.15, `${net(20)} vs ${net(0)}`)
  })

  it('a deadband is not free: with a clean gauge it costs money in a cold snap', () => {
    let net = (deadband: number) =>
      averageNet((c) => runGovernor(c, { gain: 0.5, deadband }), { weather: 'coldSnap' })
    assert.ok(net(20) < net(0) * 0.95, `${net(20)} vs ${net(0)}`)
  })

  it('an untouched calm shift stays inside its own control limits', () => {
    let limits = naturalLimits()
    let outside = SEEDS.flatMap((seed) =>
      runUntouched({ ...DEFAULT_CONDITIONS, seed }).batches(),
    ).filter((b) => b > limits.ucl || b < limits.lcl)
    assert.ok(outside.length <= 4, `${outside.length} of 400 batches outside`)
  })
})
