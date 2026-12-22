import { Studio } from '../../components/Studio'
import { snapshot } from '../../lib/server/store'

// Always read the library on disk; Claude may have changed it since.
export const dynamic = 'force-dynamic'

export default function Home() {
  return <Studio initial={snapshot()} />
}
