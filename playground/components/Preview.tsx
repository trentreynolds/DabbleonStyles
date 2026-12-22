import { ComponentsTab } from './preview/ComponentsTab'
import { PageTab } from './preview/PageTab'
import { TypeTab } from './preview/TypeTab'

/** The sample pages. The studio puts the styles being tried on them from outside. */
export function Preview({ show }: { show: string }) {
  return show === 'components' ? <ComponentsTab /> : show === 'type' ? <TypeTab /> : <PageTab />
}
