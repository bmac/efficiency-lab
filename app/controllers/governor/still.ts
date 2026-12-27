import { mean, mulberry32, sampleStandardNormal } from '../../stats.ts'

// A gasoline still as a first-order thermal process with a transport delay:
//
//   temp' = HEAT_GAIN · burner(t − lag) − LOSS · (temp − ambient) + noise
//
// The operator (a hand or a governor) sees the gauge, never the true
// temperature. The cut is graded on the true temperature.

export const DT = 0.1
export const SHIFT_SECONDS = 60
export const SHIFT_TICKS = Math.round(SHIFT_SECONDS / DT)

export const SETPOINT = 400
export const BAND = 12
export const CALM_AMBIENT = 60

/** Burner opening (%) that holds the setpoint in calm weather. */
export const BIAS = 50

const LOSS = 0.25
const HEAT_GAIN = (LOSS * (SETPOINT - CALM_AMBIENT)) / BIAS
const PROCESS_NOISE = 0.7
/** The gauge needle jitters to a new error this often, in ticks. */
const GAUGE_HOLD_TICKS = 5

const GOOD_VALUE = 1
const SLOP_COST = 0.6
const FUEL_COST_PER_PCT = 0.004

/** Ticks averaged into one point on the control chart. */
export const BATCH_TICKS = 30

export type Weather = 'calm' | 'coldSnap'
export type Mode = 'hands' | 'governor'
export type Grade = 'good' | 'slop' | 'under'

/** Everything about a shift that the operator does not control. */
export interface Conditions {
  weather: Weather
  /** Seconds between moving the burner and the still feeling it. */
  lag: number
  /** Standard deviation of gauge error, in °F. */
  gaugeNoise: number
  seed: number
}

export interface GovernorSettings {
  /** Burner % moved per °F of error. */
  gain: number
  /** Errors this small (°F) are ignored. */
  deadband: number
}

export const DEFAULT_CONDITIONS: Conditions = {
  weather: 'calm',
  lag: 1.2,
  gaugeNoise: 3,
  seed: 1868,
}

export interface Snap {
  start: number
  end: number
  /** Change in ambient temperature at full strength, in °F. */
  depth: number
}

const SNAP_RAMP_SECONDS = 2

/** Two cold snaps per shift. Timing and depth depend only on the seed. */
export function coldSnaps(seed: number): Snap[] {
  let rand = mulberry32(seed ^ 0x5eed)
  let first = 8 + rand() * 5
  let second = 34 + rand() * 6
  return [first, second].map((start) => ({
    start,
    end: start + 11 + rand() * 4,
    depth: -(38 + rand() * 12),
  }))
}

export function ambientAt(seconds: number, snaps: readonly Snap[]): number {
  let ambient = CALM_AMBIENT
  for (let s of snaps) {
    let rise = clamp((seconds - s.start) / SNAP_RAMP_SECONDS, 0, 1)
    let fall = clamp((seconds - s.end) / SNAP_RAMP_SECONDS, 0, 1)
    ambient += s.depth * (rise - fall)
  }
  return ambient
}

export function governorBurner(reading: number, settings: GovernorSettings): number {
  let error = SETPOINT - reading
  if (Math.abs(error) <= settings.deadband) return BIAS
  return clamp(BIAS + settings.gain * error, 0, 100)
}

export function gradeOf(temp: number): Grade {
  if (temp > SETPOINT + BAND) return 'slop'
  if (temp < SETPOINT - BAND) return 'under'
  return 'good'
}

export interface TracePoint {
  temp: number
  reading: number
  burner: number
}

export interface Ledger {
  good: number
  slop: number
  under: number
  fuelCost: number
  net: number
  /** Standard deviation of the true temperature around the setpoint, in °F. */
  spread: number
}

export class Shift {
  readonly conditions: Conditions
  readonly snaps: readonly Snap[]
  readonly trace: TracePoint[] = []
  burner = BIAS
  temp = SETPOINT
  reading = SETPOINT

  private processRand: () => number
  private gaugeRand: () => number
  private gaugeError = 0
  private grades: Record<Grade, number> = { good: 0, slop: 0, under: 0 }
  private fuelPct = 0
  private squaredError = 0

  constructor(conditions: Conditions) {
    this.conditions = conditions
    this.snaps = conditions.weather === 'coldSnap' ? coldSnaps(conditions.seed) : []
    // Separate streams, drawn on a fixed schedule: every operator working the
    // same conditions faces exactly the same noise.
    this.processRand = mulberry32(conditions.seed)
    this.gaugeRand = mulberry32(conditions.seed ^ 0x6a06e)
  }

  get ticks(): number {
    return this.trace.length
  }

  get seconds(): number {
    return this.ticks * DT
  }

  get done(): boolean {
    return this.ticks >= SHIFT_TICKS
  }

  ambient(): number {
    return ambientAt(this.seconds, this.snaps)
  }

  /** Advance one tick. With settings the governor sets the burner first. */
  step(governor?: GovernorSettings): void {
    if (this.done) return
    if (governor) this.burner = governorBurner(this.reading, governor)

    let delay = Math.round(this.conditions.lag / DT)
    let felt =
      delay === 0 ? this.burner : (this.trace[this.ticks - delay]?.burner ?? BIAS)
    this.temp +=
      DT * (HEAT_GAIN * felt - LOSS * (this.temp - this.ambient())) +
      PROCESS_NOISE * sampleStandardNormal(this.processRand)

    if (this.ticks % GAUGE_HOLD_TICKS === 0) {
      this.gaugeError = this.conditions.gaugeNoise * sampleStandardNormal(this.gaugeRand)
    }
    this.reading = this.temp + this.gaugeError

    this.grades[gradeOf(this.temp)]++
    this.fuelPct += this.burner
    this.squaredError += (this.temp - SETPOINT) ** 2
    this.trace.push({ temp: this.temp, reading: this.reading, burner: this.burner })
  }

  /** One gallon is drawn per tick. */
  ledger(): Ledger {
    let { good, slop, under } = this.grades
    let fuelCost = this.fuelPct * FUEL_COST_PER_PCT
    return {
      good,
      slop,
      under,
      fuelCost,
      net: good * GOOD_VALUE - slop * SLOP_COST - fuelCost,
      spread: this.ticks ? Math.sqrt(this.squaredError / this.ticks) : 0,
    }
  }

  /** Mean true temperature of each completed batch. */
  batches(): number[] {
    let result: number[] = []
    for (let i = BATCH_TICKS; i <= this.ticks; i += BATCH_TICKS) {
      result.push(mean(this.trace.slice(i - BATCH_TICKS, i).map((p) => p.temp)))
    }
    return result
  }
}

export function runGovernor(conditions: Conditions, settings: GovernorSettings): Shift {
  let shift = new Shift(conditions)
  while (!shift.done) shift.step(settings)
  return shift
}

/** A shift where nobody touches the burner. */
export function runUntouched(conditions: Conditions): Shift {
  let shift = new Shift(conditions)
  while (!shift.done) shift.step()
  return shift
}

export interface Limits {
  cl: number
  ucl: number
  lcl: number
}

/** What the still does left alone in calm weather, pooled over many shifts. */
export function naturalLimits(): Limits {
  let batches: number[] = []
  for (let seed = 1; seed <= 40; seed++) {
    batches.push(...runUntouched({ ...DEFAULT_CONDITIONS, seed }).batches())
  }
  let sigma = Math.sqrt(mean(batches.map((b) => (b - SETPOINT) ** 2)))
  return { cl: SETPOINT, ucl: SETPOINT + 3 * sigma, lcl: SETPOINT - 3 * sigma }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}
