import React from 'react'
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Play, Pause, Rewind, FastForward, ChevronLeft, ChevronRight, SkipBack, Volume2, VolumeX, Music2 } from "lucide-react"
import { formatTime } from "@/lib/timeUtils"
import type { YouTubePlayer } from '@/lib/types'

interface YouTubeVideoSectionProps {
  youtubeUrl: string
  setYoutubeUrl: (url: string) => void
  videoId: string
  player: YouTubePlayer | null
  isPlaying: boolean
  currentTime: number
  duration: number
  playbackRate: number
  volume: number
  isMuted: boolean
  isLoadingVideo: boolean
  isYouTubeAPIReady: boolean
  loadYouTubeVideo: () => void
  togglePlayPause: () => void
  seekBackward: () => void
  seekForward: () => void
  seekBackward1Second: () => void
  seekForward1Second: () => void
  seekToBeginning: () => void
  changePlaybackRate: (rate: number) => void
  setPlayerVolume: (volume: number) => void
  adjustVolume?: (delta: number) => void
  toggleMute: () => void
  seekTo: (time: number) => void
  audioFileName: string
  onSelectAudioFile: (file: File) => void
}

export const YouTubeVideoSection: React.FC<YouTubeVideoSectionProps> = ({
  youtubeUrl,
  setYoutubeUrl,
  videoId,
  player,
  isPlaying,
  currentTime,
  duration,
  playbackRate,
  volume,
  isMuted,
  isLoadingVideo,
  isYouTubeAPIReady,
  loadYouTubeVideo,
  togglePlayPause,
  seekBackward,
  seekForward,
  seekBackward1Second,
  seekForward1Second,
  seekToBeginning,
  changePlaybackRate,
  setPlayerVolume,
  adjustVolume: _adjustVolume,
  toggleMute,
  seekTo,
  audioFileName,
  onSelectAudioFile,
}) => {
  return (
    <Card className="mb-6 bg-card text-card-foreground border shadow-lg">
      <CardHeader className="pb-4">
        <CardTitle className="text-xl font-semibold flex items-center gap-2">
          <div className="p-2 rounded-lg bg-primary text-primary-foreground">
            <Music2 className="h-5 w-5" />
          </div>
          再生音源
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex gap-2">
          <Input
            placeholder="YouTube URLを入力してください (例: https://www.youtube.com/watch?v=...)"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            className="flex-1"
          />
          <Button onClick={loadYouTubeVideo} disabled={!youtubeUrl || !isYouTubeAPIReady || isLoadingVideo}>
            {isLoadingVideo ? "読み込み中..." : "読み込み"}
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center rounded-md border px-3 py-2 text-sm hover:bg-accent">
            MP3を選択
            <input
              type="file"
              accept=".mp3,audio/mpeg,audio/mp3"
              className="sr-only"
              onChange={event => {
                const file = event.currentTarget.files?.[0]
                if (file) onSelectAudioFile(file)
                event.currentTarget.value = ''
              }}
            />
          </label>
          {audioFileName && <span className="text-sm text-muted-foreground">{audioFileName}</span>}
        </div>

        {!isYouTubeAPIReady && !audioFileName && (
          <div className="text-sm text-muted-foreground text-center">YouTube APIを読み込み中...</div>
        )}

        {videoId && (
          <div className="space-y-4">
            {!audioFileName && <div className="relative aspect-video w-full overflow-hidden rounded-lg [&>iframe]:absolute [&>iframe]:inset-0 [&>iframe]:h-full [&>iframe]:w-full">
              <div id="youtube-player" className="rounded-lg overflow-hidden"></div>
            </div>}

            <div className="space-y-3 p-4 control-panel">
              {/* 1段目: 再生コントロールボタン + 時間表示 */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={seekToBeginning}>
                    <SkipBack className="h-4 w-4" />
                  </Button>
                  <Button variant="outline" size="sm" onClick={togglePlayPause}>
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </Button>
                  <Button variant="outline" size="sm" onClick={seekBackward}>
                    <Rewind className="h-4 w-4" />
                    <span className="ml-1 text-xs">-5秒</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={seekForward}>
                    <FastForward className="h-4 w-4" />
                    <span className="ml-1 text-xs">+5秒</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={seekBackward1Second}>
                    <ChevronLeft className="h-4 w-4" />
                    <span className="ml-1 text-xs">-1秒</span>
                  </Button>
                  <Button variant="outline" size="sm" onClick={seekForward1Second}>
                    <ChevronRight className="h-4 w-4" />
                    <span className="ml-1 text-xs">+1秒</span>
                  </Button>
                </div>

                <span className="text-sm font-mono text-muted-foreground/80">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>

              {/* 2段目: 再生速度 + 音量コントロール */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2 text-muted-foreground">
                    <Label className="shrink-0 text-sm">速度:</Label>
                    <select
                      value={playbackRate}
                      onChange={(e) => changePlaybackRate(Number(e.target.value))}
                      className="text-sm border rounded px-2 py-1 bg-background text-foreground"
                    >
                      <option value={0.25}>0.25x</option>
                      <option value={0.5}>0.5x</option>
                      <option value={0.75}>0.75x</option>
                      <option value={1}>1x</option>
                      <option value={1.25}>1.25x</option>
                      <option value={1.5}>1.5x</option>
                      <option value={2}>2x</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-muted-foreground">
                  <Button
                    onClick={toggleMute}
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    disabled={!player}
                  >
                    {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </Button>
                  <Label className="shrink-0 text-sm">音量:</Label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setPlayerVolume(Number(e.target.value))}
                    className="volume-slider"
                    disabled={!player}
                  />
                  <span className="text-sm min-w-[3rem]">
                    {isMuted ? 0 : Math.round(volume)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="range"
                min="0"
                max={duration}
                value={currentTime}
                onChange={(e) => seekTo(Number(e.target.value))}
                className="w-full playback-slider"
              />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
