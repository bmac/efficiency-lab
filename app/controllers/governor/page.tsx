import { Layout } from '../../ui/layout.tsx'
import { GovernorLab } from './lab.tsx'

export function GovernorPage() {
  return () => (
    <Layout title="The Governor — Efficiency Lab" slug="governor">
      <GovernorLab />
    </Layout>
  )
}
