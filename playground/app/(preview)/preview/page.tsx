import { Preview } from '../../../components/Preview'

export default async function PreviewPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  return <Preview show={(await searchParams).show ?? 'page'} />
}
