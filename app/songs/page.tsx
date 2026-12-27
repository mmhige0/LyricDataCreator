import type { Metadata } from 'next'
import { AppHeader } from '@/components/AppHeader'
import { PORTAL_ORIGIN } from '@/lib/site'
import { SongsTable } from './SongsTable'

export const metadata: Metadata = {
  alternates: { canonical: '/songs/' },
}

export default function SongsPage() {
  return (
    <div className="min-h-screen page-shell">
      <AppHeader title="Song Typing Theater" titleHref={PORTAL_ORIGIN} />
      <div className="max-w-[1400px] mx-auto px-4 lg:px-8 py-8 space-y-6">
        <SongsTable />
      </div>
    </div>
  )
}
