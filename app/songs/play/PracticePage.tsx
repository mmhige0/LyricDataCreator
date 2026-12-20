'use client'

import useSWR from 'swr'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { loadSong } from '@/lib/songCatalog'
import { SongPlayer } from './SongPlayer'

export function PracticePage() {
  const id = useSearchParams().get('id') ?? ''
  const valid = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0
  const { data, error, isLoading } = useSWR(
    valid ? ['practice-song', Number(id)] as const : null,
    ([, songId]) => loadSong(songId),
    { revalidateOnFocus: false },
  )
  if (isLoading) return <p className="p-8 text-center">曲を読み込み中です...</p>
  if (!valid || error || !data) {
    return (
      <div className="p-8 text-center space-y-4">
        <p>曲を読み込めませんでした。</p>
        <Link className="underline" href="/songs/">曲一覧に戻る</Link>
      </div>
    )
  }
  return <SongPlayer key={data.id} song={data} />
}
