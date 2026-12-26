import { createRouter } from 'remix/fetch-router'

import { assets } from './assets.ts'
import { batchVsFlow } from './controllers/batch-vs-flow/controller.tsx'
import { bessemer } from './controllers/bessemer/controller.tsx'
import { cheapestTon } from './controllers/cheapest-ton/controller.tsx'
import { favicon } from './controllers/favicon.tsx'
import { governor } from './controllers/governor/controller.tsx'
import { home } from './controllers/home.tsx'
import { pinFactory } from './controllers/pin-factory/controller.tsx'
import { redBeads } from './controllers/red-beads/controller.tsx'
import { shewhart } from './controllers/shewhart/controller.tsx'
import { wrightsLaw } from './controllers/wrights-law/controller.tsx'
import { routes } from './routes.ts'

export const router = createRouter()

router.get(routes.assets, async ({ request }) => {
  let response = await assets.fetch(request)
  return response ?? new Response('Not Found', { status: 404 })
})

router.map(routes.favicon, favicon)
router.map(routes.home, home)
router.map(routes.redBeads, redBeads)
router.map(routes.shewhart, shewhart)
router.map(routes.pinFactory, pinFactory)
router.map(routes.batchVsFlow, batchVsFlow)
router.map(routes.bessemer, bessemer)
router.map(routes.cheapestTon, cheapestTon)
router.map(routes.wrightsLaw, wrightsLaw)
router.map(routes.governor, governor)
