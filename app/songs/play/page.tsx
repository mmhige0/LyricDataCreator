import { Suspense } from 'react'
import { PracticePage } from './PracticePage'

export default function Page() {
  return (
    <Suspense fallback={<p className="p-8 text-center">曲を読み込み中です...</p>}>
      <PracticePage />
    </Suspense>
  )
}
