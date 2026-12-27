import { after, describe, it } from 'node:test'
import * as assert from 'node:assert/strict'

import { assets } from '../app/assets.ts'
import { router } from '../app/router.ts'
import { routes } from '../app/routes.ts'

const ORIGIN = 'http://localhost'

async function get(href: string): Promise<{ status: number; body: string }> {
  let response = await router.fetch(new Request(ORIGIN + href))
  let body = await response.text()
  return { status: response.status, body }
}

describe('router', () => {
  // The asset server watches files, which keeps the process alive until closed.
  after(() => assets.close())

  it('GET / returns the lab index', async () => {
    let { status, body } = await get(routes.home.href())
    assert.equal(status, 200)
    assert.match(body, /Efficiency Lab/)
    assert.match(body, /Catalog of sheets/)
    assert.match(body, /Red Bead/)
    assert.match(body, /Shewhart/)
    assert.match(body, /Pin Factory/)
  })

  it('GET /red-beads renders the simulator', async () => {
    let { status, body } = await get(routes.redBeads.href())
    assert.equal(status, 200)
    assert.match(body, /Red Bead Experiment/)
    assert.match(body, /Run round/i)
    assert.match(body, /willing workers/i)
  })

  it('GET /shewhart renders the sandbox', async () => {
    let { status, body } = await get(routes.shewhart.href())
    assert.equal(status, 200)
    assert.match(body, /Shewhart Sandbox/)
    assert.match(body, /Western Electric/)
    assert.match(body, /Mean shift/)
  })

  it('GET /pin-factory renders the factory floor', async () => {
    let { status, body } = await get(routes.pinFactory.href())
    assert.equal(status, 200)
    assert.match(body, /Pin Factory/)
    assert.match(body, /Cut/)
    assert.match(body, /Straighten/)
    assert.match(body, /Sharpen/)
    assert.match(body, /Head/)
    assert.match(body, /Paint/)
    assert.match(body, /Pause/)
  })

  it('GET /batch-vs-flow renders both pipelines', async () => {
    let { status, body } = await get(routes.batchVsFlow.href())
    assert.equal(status, 200)
    assert.match(body, /Batch vs\. Flow/)
    assert.match(body, /Batch line/)
    assert.match(body, /Flow line/)
    assert.match(body, /Batch size/)
  })

  it('GET /bessemer renders the steel-mill lab', async () => {
    let { status, body } = await get(routes.bessemer.href())
    assert.equal(status, 200)
    assert.match(body, /Bessemer Cost Collapse/)
    assert.match(body, /Puddling/)
    assert.match(body, /Bessemer/)
    assert.match(body, /Open hearth/)
    assert.match(body, /1850/)
    assert.match(body, /1910/)
  })

  it('GET /wrights-law renders the learning-curve lab', async () => {
    let { status, body } = await get(routes.wrightsLaw.href())
    assert.equal(status, 200)
    assert.match(body, /WL-007/)
    assert.match(body, /Learning rate/i)
  })

  it('GET /governor renders the still', async () => {
    let { status, body } = await get(routes.governor.href())
    assert.equal(status, 200)
    assert.match(body, /GV-008/)
    assert.match(body, /Start shift/)
    assert.match(body, /Shift ledger/)
  })

  it('GET /unknown returns 404', async () => {
    let response = await router.fetch(new Request(ORIGIN + '/does-not-exist'))
    assert.equal(response.status, 404)
  })

  it('asset URL serves the entry script', async () => {
    let response = await router.fetch(
      new Request(ORIGIN + '/assets/app/assets/entry.ts'),
    )
    assert.equal(response.status, 200)
    let body = await response.text()
    assert.match(body, /run\(/)
  })
})
