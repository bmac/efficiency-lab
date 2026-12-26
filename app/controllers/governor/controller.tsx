import type { BuildAction } from 'remix/fetch-router'

import type { routes } from '../../routes.ts'
import { render } from '../../utils/render.tsx'
import { GovernorPage } from './page.tsx'

export const governor: BuildAction<'GET', typeof routes.governor> = {
  handler({ request }) {
    return render(<GovernorPage />, request)
  },
}
