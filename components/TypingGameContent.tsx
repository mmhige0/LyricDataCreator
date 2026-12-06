"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import type { PracticeLineSettings, ScoreEntry } from "@/lib/types"
import { useTypingGame } from "@/hooks/useTypingGame"
import { useYouTube } from "@/hooks/useYouTube"
import { LyricsText } from '@/components/LyricsText'
import { TypingDisplay } from "@/components/TypingDisplay"
import { TypingStats } from "@/components/TypingStats"
import { ScoreManagementSection } from "@/components/ScoreManagementSection"
import { AppHeader } from "@/components/AppHeader"
import { PORTAL_ORIGIN } from "@/lib/site"
import { Button } from "@/components/ui/button"
import { buildPageTypingData, ensureIntroPage } from '@/lib/typingEngineAdapter'
import {
  ALL_LINE_INDEXES,
  DEFAULT_PRACTICE_LINE_SETTINGS,
  normalizePracticeLineSettings,
} from "@/lib/practiceLineSettings"
import {
  Play,
  Pause,
  Rewind,
  FastForward,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  Volume2,
  VolumeX,
  PanelRightClose,
  PanelRightOpen,
  Shuffle,
} from "lucide-react"
import { createDisplayWord } from "lyrics-typing-engine"

const PLAYBACK_RATES = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2]
type ExternalPlayback = Pick<ReturnType<typeof useYouTube>,
  | 'player' | 'isPlaying' | 'currentTime' | 'duration' | 'playbackRate' | 'volume' | 'isMuted'
  | 'togglePlayPause' | 'seekBackward' | 'seekForward' | 'seekBackward1Second' | 'seekForward1Second'
  | 'seekToBeginning' | 'changePlaybackRate' | 'setPlayerVolume' | 'toggleMute' | 'seekTo' | 'seekToAndPlay'
>

const getNextPlaybackRate = (current: number, direction: "slower" | "faster"): number => {
  let index = PLAYBACK_RATES.findIndex((rate) => rate === current)

  if (index === -1) {
    let nearestIndex = 0
    let minDiff = Math.abs(PLAYBACK_RATES[0] - current)
    for (let i = 1; i < PLAYBACK_RATES.length; i++) {
      const diff = Math.abs(PLAYBACK_RATES[i] - current)
      if (diff < minDiff) {
        minDiff = diff
        nearestIndex = i
      }
    }
    index = nearestIndex
  }

  if (direction === "slower" && index > 0) {
    return PLAYBACK_RATES[index - 1]
  }

  if (direction === "faster" && index < PLAYBACK_RATES.length - 1) {
    return PLAYBACK_RATES[index + 1]
  }

  return PLAYBACK_RATES[index]
}

interface TypingGameContentProps {
  onClose: () => void
  /**
   * 内部の AppHeader を描画するかどうか
   * - /typing ページ: true
   * - トップページのタブ表示: false（外側のヘッダーのみ表示したい）
   */
  showHeader?: boolean
  scoreEntries: ScoreEntry[]
  songTitle: string
  youtubeUrl: string
  totalDuration?: number
  externalPlayback?: ExternalPlayback
  audioFileName?: string
}

export function TypingGameContent({
  onClose,
  showHeader = true,
  scoreEntries,
  songTitle,
  youtubeUrl,
  totalDuration,
  externalPlayback,
  audioFileName,
}: TypingGameContentProps) {
  const [showPageList, setShowPageList] = useState(true)
  const [isTabEnabled, setIsTabEnabledState] = useState(true)
  const [timeOffset, setTimeOffset] = useState(0)
  const [timeOffsetInput, setTimeOffsetInput] = useState('0')
  const [practiceLineSettings, setPracticeLineSettingsState] = useState<PracticeLineSettings>(
    DEFAULT_PRACTICE_LINE_SETTINGS
  )

  const setIsTabEnabled = (value: boolean | ((prev: boolean) => boolean)) => {
    setIsTabEnabledState((prev) => {
      const resolved = typeof value === 'function' ? (value as (prev: boolean) => boolean)(prev) : value
      if (typeof window !== 'undefined') {
        localStorage.setItem('typingTabEnabled', String(resolved))
      }
      return resolved
    })
  }

  const setPracticeLineSettings = (value: PracticeLineSettings | ((prev: PracticeLineSettings) => PracticeLineSettings)) => {
    setPracticeLineSettingsState((prev) => {
      const next = typeof value === 'function' ? value(prev) : value
      return normalizePracticeLineSettings(next)
    })
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    const storedValue = localStorage.getItem('typingTabEnabled')
    setIsTabEnabled(storedValue === 'false' ? false : true)
  }, [])

  const clampOffset = (value: number) => Math.min(100, Math.max(-100, value))

  const applyTimeOffsetInput = () => {
    const parsed = parseFloat(timeOffsetInput)
    if (Number.isNaN(parsed)) {
      setTimeOffsetInput(timeOffset.toFixed(2))
      return
    }

    const clamped = clampOffset(parsed)
    setTimeOffset(clamped)
    setTimeOffsetInput(clamped.toFixed(2))
  }

  const resetTimeOffset = () => {
    setTimeOffset(0)
    setTimeOffsetInput('0')
  }

  const {
    player: youtubePlayer,
    isPlaying: youtubeIsPlaying,
    currentTime: youtubeCurrentTime,
    duration: youtubeDuration,
    playbackRate: youtubePlaybackRate,
    volume: youtubeVolume,
    isMuted: youtubeIsMuted,
    togglePlayPause: youtubeTogglePlayPause,
    seekBackward: youtubeSeekBackward,
    seekForward: youtubeSeekForward,
    seekBackward1Second: youtubeSeekBackward1Second,
    seekForward1Second: youtubeSeekForward1Second,
    seekToBeginning: youtubeSeekToBeginning,
    changePlaybackRate: youtubeChangePlaybackRate,
    setPlayerVolume: youtubeSetPlayerVolume,
    toggleMute: youtubeToggleMute,
    seekTo: youtubeSeekTo,
    seekToAndPlay: youtubeSeekToAndPlay,
    loadYouTubeVideo,
    isYouTubeAPIReady,
  } = useYouTube({
    elementId: "typing-youtube-player",
    initialYoutubeUrl: youtubeUrl,
    onPlayerStateChange: () => {
      if (typeof window === "undefined") return

      // YouTube iframe がフォーカスを奪っても、すぐ親ドキュメントに戻す
      window.focus()
      const activeElement = document.activeElement as HTMLElement | null
      if (activeElement?.blur) {
        activeElement.blur()
      }
    },
  })

  const player = externalPlayback?.player ?? youtubePlayer
  const isPlaying = externalPlayback?.isPlaying ?? youtubeIsPlaying
  const currentTime = externalPlayback?.currentTime ?? youtubeCurrentTime
  const duration = externalPlayback?.duration ?? youtubeDuration
  const playbackRate = externalPlayback?.playbackRate ?? youtubePlaybackRate
  const volume = externalPlayback?.volume ?? youtubeVolume
  const isMuted = externalPlayback?.isMuted ?? youtubeIsMuted
  const togglePlayPause = externalPlayback?.togglePlayPause ?? youtubeTogglePlayPause
  const seekBackward = externalPlayback?.seekBackward ?? youtubeSeekBackward
  const seekForward = externalPlayback?.seekForward ?? youtubeSeekForward
  const seekBackward1Second = externalPlayback?.seekBackward1Second ?? youtubeSeekBackward1Second
  const seekForward1Second = externalPlayback?.seekForward1Second ?? youtubeSeekForward1Second
  const seekToBeginning = externalPlayback?.seekToBeginning ?? youtubeSeekToBeginning
  const changePlaybackRate = externalPlayback?.changePlaybackRate ?? youtubeChangePlaybackRate
  const setPlayerVolume = externalPlayback?.setPlayerVolume ?? youtubeSetPlayerVolume
  const toggleMute = externalPlayback?.toggleMute ?? youtubeToggleMute
  const seekTo = externalPlayback?.seekTo ?? youtubeSeekTo
  const seekToAndPlayRaw = externalPlayback?.seekToAndPlay ?? youtubeSeekToAndPlay
  const hasExternalPlayback = Boolean(externalPlayback)

  // マウント時に自動でロード
  useEffect(() => {
    if (hasExternalPlayback || !youtubeUrl) return
    if (!isYouTubeAPIReady) return
    // DOM要素の準備を待つ
    const timer = setTimeout(() => {
      loadYouTubeVideo()
    }, 200)
    return () => clearTimeout(timer)
  }, [hasExternalPlayback, isYouTubeAPIReady]) // eslint-disable-line react-hooks/exhaustive-deps

  const showStartHint = !isPlaying && currentTime === 0
  const playbackRateRef = useRef(playbackRate)
  const previousPracticeLineSettingsRef = useRef(practiceLineSettings)

  useEffect(() => {
    playbackRateRef.current = playbackRate
  }, [playbackRate])

  const normalizedScoreEntries = useMemo(() => ensureIntroPage(scoreEntries), [scoreEntries])

  const adjustedScoreEntries = useMemo(
    () =>
      normalizedScoreEntries.map((entry) => ({
        ...entry,
        timestamp: parseFloat((entry.timestamp + timeOffset).toFixed(2)),
      })),
    [normalizedScoreEntries, timeOffset]
  )

  const initialTotalDuration = totalDuration ?? 0
  const effectiveDuration = duration > 0 ? duration : initialTotalDuration
  const totalDurationForBuild = useMemo(() => {
    if (effectiveDuration > 0) return effectiveDuration
    const lastTimestamp = normalizedScoreEntries[normalizedScoreEntries.length - 1]?.timestamp ?? 0
    return lastTimestamp + 1
  }, [effectiveDuration, normalizedScoreEntries])

  const pageTypingData = useMemo(() => {
    if (normalizedScoreEntries.length === 0) {
      return { builtMapLines: [], pageLyrics: [] }
    }

    return buildPageTypingData({
      scoreEntries: normalizedScoreEntries,
      totalDuration: totalDurationForBuild,
    })
  }, [normalizedScoreEntries, totalDurationForBuild])

  const { builtMapLines, pageLyrics } = pageTypingData

  const handlePageChange = (direction: 'prev' | 'next', targetPageIndex?: number) => {
    if (!player) return

    const resolvedTargetIndex =
      typeof targetPageIndex === 'number'
        ? targetPageIndex
        : pageState.pageIndex + (direction === 'next' ? 1 : -1)

    if (resolvedTargetIndex < 0 || resolvedTargetIndex >= adjustedScoreEntries.length) return

    if (direction === 'prev') {
      const referenceTimestamp = adjustedScoreEntries[resolvedTargetIndex + 1]?.timestamp ?? 0
      const currentPageTimestamp = referenceTimestamp || adjustedScoreEntries[resolvedTargetIndex]?.timestamp || 0
      const seekTime = Math.max(0, currentPageTimestamp - 1)
      seekTo(seekTime)

    } else {
      const targetTimestamp = adjustedScoreEntries[resolvedTargetIndex]?.timestamp ?? 0
      const adjustedTimestamp = Math.max(0, targetTimestamp - 1)
      const finalTimestamp = Math.max(currentTime, adjustedTimestamp)

      if (finalTimestamp !== currentTime) {
        seekTo(finalTimestamp)
      }

    }
  }

  const {
    inputMode,
    pageState,
    totalMiss,
    combo,
    toggleInputMode,
    reinitializeCurrentPage,
  } = useTypingGame({
    scoreEntries: adjustedScoreEntries,
    builtMapLines,
    totalDuration: totalDurationForBuild,
    practiceLineSettings,
    currentVideoTime: currentTime,
    onRestartVideo: () => {
      seekToAndPlayRaw(0)
    },
    onTogglePlayPause: togglePlayPause,
    onSkipToNextPage: () => handlePageChange("next"),
    onPageChange: (direction, targetPageIndex) => handlePageChange(direction, targetPageIndex),
    isPlaying: isPlaying,
  })

  const togglePracticeLineIndex = (lineIndex: number) => {
    setPracticeLineSettings((prev) => {
      const hasLineIndex = prev.selectedLineIndexes.includes(lineIndex)
      const selectedLineIndexes = hasLineIndex
        ? prev.selectedLineIndexes.filter((currentLineIndex) => currentLineIndex !== lineIndex)
        : [...prev.selectedLineIndexes, lineIndex]

      return {
        mode: selectedLineIndexes.length === ALL_LINE_INDEXES.length ? 'all' : 'selected',
        selectedLineIndexes: selectedLineIndexes.length > 0 ? selectedLineIndexes : [lineIndex],
      }
    })
  }

  const toggleRandomPracticeLines = () => {
    setPracticeLineSettings((prev) => {
      if (prev.mode !== 'random') {
        return {
          ...prev,
          mode: 'random',
        }
      }

      return {
        ...prev,
        mode: prev.selectedLineIndexes.length === ALL_LINE_INDEXES.length ? 'all' : 'selected',
      }
    })
  }

  useEffect(() => {
    if (previousPracticeLineSettingsRef.current === practiceLineSettings) return
    previousPracticeLineSettingsRef.current = practiceLineSettings
    reinitializeCurrentPage()
  }, [practiceLineSettings, reinitializeCurrentPage])

  const kpmModeOverride = inputMode === 'roma' || inputMode === 'kana' ? inputMode : undefined
  const isRandomPracticeLines = practiceLineSettings.mode === 'random'

  // YouTube 動画をロード（URL 設定完了後、一度だけ）
  // F9 / F10 で再生速度を変更
  useEffect(() => {
    const handleSpeedKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "F9" && event.key !== "F10") return

      event.preventDefault()

      const direction = event.key === "F9" ? "slower" : "faster"
      const currentRate = playbackRateRef.current
      const nextRate = getNextPlaybackRate(currentRate, direction)

      if (nextRate !== currentRate) {
        changePlaybackRate(nextRate)
      }
    }

    window.addEventListener("keydown", handleSpeedKeyDown)
    return () => window.removeEventListener("keydown", handleSpeedKeyDown)
  }, [changePlaybackRate])

  // Toggle whether Tab switches the input mode
  useEffect(() => {
    const handleTabKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return

      event.preventDefault()

      if (!isTabEnabled) return

      toggleInputMode()
    }

    window.addEventListener('keydown', handleTabKeyDown)
    return () => window.removeEventListener('keydown', handleTabKeyDown)
  }, [isTabEnabled, toggleInputMode])

  const toggleTabEnabled = () => {
    setIsTabEnabled((prev) => !prev)
  }

  const handleClose = () => {
    if (player) {
      player.pauseVideo()
    }
    onClose()
  }

  const hasIntroPage = normalizedScoreEntries.length > scoreEntries.length

  const getCurrentLyricsIndex = () => {
    return pageState.pageIndex
  }

  const seekToAndPlay = (time: number) => {
    if (!player) return

    const targetTime = Math.max(0, time + timeOffset)
    const seekTime = Math.max(0, targetTime - 1)
    seekTo(seekTime)

    if (!isPlaying) {
      player.playVideo()
    }
  }

  const calculatePageTimeProgress = (): number => {
    if (adjustedScoreEntries.length === 0) return 0
    if (pageState.pageIndex < 0) return 0

    if (pageState.pageIndex >= adjustedScoreEntries.length - 1) {
      const pageStartTime = adjustedScoreEntries[pageState.pageIndex]?.timestamp || 0
      const pageDuration = effectiveDuration - pageStartTime
      const elapsed = currentTime - pageStartTime
      return pageDuration > 0 ? Math.min((elapsed / pageDuration) * 100, 100) : 0
    } else {
      const pageStartTime = adjustedScoreEntries[pageState.pageIndex]?.timestamp || 0
      const nextPageTime = adjustedScoreEntries[pageState.pageIndex + 1]?.timestamp || effectiveDuration
      const pageDuration = nextPageTime - pageStartTime
      const elapsed = currentTime - pageStartTime
      return pageDuration > 0 ? Math.min((elapsed / pageDuration) * 100, 100) : 0
    }
  }

  const nextPagePreviewLines: string[] = (() => {
    const nextPageIndex = pageState.pageIndex + 1
    if (nextPageIndex >= normalizedScoreEntries.length) return []

    const nextEntry = normalizedScoreEntries[nextPageIndex]
    if (!nextEntry || !Array.isArray(nextEntry.lyrics)) return []

    // 空行も含めて先頭4行をそのまま使う
    return pageLyrics[nextPageIndex]?.slice(0, 4) ?? []
  })()

  const currentPageLines = pageLyrics[pageState.pageIndex]?.slice(0, 4) ?? ['', '', '', '']
  const currentTypingWord = pageState.typingWord
  const displayWord = currentTypingWord ? createDisplayWord(currentTypingWord) : null
  const displayCorrect = displayWord
    ? inputMode === 'roma'
      ? displayWord.correct.roma
      : displayWord.correct.kana
    : ''
  const displayRemaining = displayWord
    ? inputMode === 'roma'
      ? displayWord.nextChar.roma + displayWord.remainWord.roma
      : displayWord.nextChar.kana + displayWord.remainWord.kana
    : ''
  const isPageFullyTyped =
    !!currentTypingWord &&
    !currentTypingWord.nextChunk.kana &&
    currentTypingWord.wordChunksIndex >= currentTypingWord.wordChunks.length
  const showNextPageOverlay = isPageFullyTyped && nextPagePreviewLines.length > 0
  const effectiveDisplayCorrect = isPageFullyTyped ? '' : displayCorrect
  const effectiveDisplayRemaining = isPageFullyTyped ? '' : displayRemaining
  const normalizeDisplayText = (text: string) => text.replace(/\u3000/g, ' ').toLowerCase()
  const displayCorrectForUI = normalizeDisplayText(effectiveDisplayCorrect)
  const displayRemainingForUI = normalizeDisplayText(effectiveDisplayRemaining)
  const getVisibleTypingText = (correct: string, remaining: string) => {
    const maxVisible = inputMode === 'roma' ? 60 : 30
    const scrollThreshold = inputMode === 'roma' ? 16 : 10
    const combined = correct + remaining

    const baseStart = correct.length >= scrollThreshold ? correct.length - scrollThreshold + 1 : 0
    const maxStart = Math.max(0, combined.length - 1) // allow shifting even if total length < window
    const startIndex = Math.min(baseStart, maxStart)
    const endIndex = Math.min(combined.length, startIndex + maxVisible)
    const slice = combined.slice(startIndex, endIndex)
    const visibleCorrectLength = Math.max(0, Math.min(correct.length, endIndex) - startIndex)

    return {
      visibleCorrect: slice.slice(0, visibleCorrectLength),
      visibleRemaining: slice.slice(visibleCorrectLength),
      prefixEllipsis: false,
      suffixEllipsis: endIndex < combined.length,
    }
  }

  const { visibleCorrect, visibleRemaining, prefixEllipsis, suffixEllipsis } = getVisibleTypingText(
    displayCorrectForUI,
    displayRemainingForUI,
  )
  const hasDisplayText = (effectiveDisplayCorrect + effectiveDisplayRemaining).length > 0
  const overlayLines = showNextPageOverlay ? nextPagePreviewLines : undefined
  const hideBaseLines = isPageFullyTyped
  const nextPageDisplayLines = nextPagePreviewLines.length > 0 ? nextPagePreviewLines : Array(4).fill('')

  // read-only 用ダミー関数群
  const dummyFunction = () => { }
  const dummyFunctionWithId = (_id: string) => { }
  const dummyFunctionWithNumber = (_n: number) => { }

  return (
    <>
      {showHeader && (
        <AppHeader
          title="Song Typing Theater"
          subtitle="プレイ"
          songTitle={songTitle}
          titleHref={PORTAL_ORIGIN}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowPageList(!showPageList)}
              >
                {showPageList ? (
                  <PanelRightClose className="h-4 w-4 mr-2" />
                ) : (
                  <PanelRightOpen className="h-4 w-4 mr-2" />
                )}
                ページ一覧
              </Button>
              <Button variant="outline" onClick={handleClose}>
                戻る
              </Button>
            </div>
          }
        />
      )}

      {!showHeader && (
        <div className="container mx-auto px-4 pt-4 flex justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowPageList(!showPageList)}
          >
            {showPageList ? (
              <PanelRightClose className="h-4 w-4 mr-2" />
            ) : (
              <PanelRightOpen className="h-4 w-4 mr-2" />
            )}
            ページ一覧
          </Button>
        </div>
      )}

      <div className="container mx-auto p-4 max-w-[1600px]">
        <div className="flex flex-col lg:flex-row justify-center gap-6 items-start">
          {/* 左側: ゲーム画面 */}
          <div className="space-y-6 min-w-0 flex-1 w-full">
            <main className="bg-card text-card-foreground rounded-lg shadow-lg p-6 flex flex-col">
              {/* 再生音源 */}
              {hasExternalPlayback ? (
                <div className="mb-4 rounded-lg border bg-muted/30 px-4 py-3 text-sm text-muted-foreground" aria-label="再生中の音源">
                  MP3: {audioFileName}
                </div>
              ) : (
                <div className="flex justify-center mb-4">
                  <div id="typing-youtube-player" className="rounded-lg overflow-hidden" />
                </div>
              )}

              {/* 動画コントロール */}
              <div className="space-y-3 p-4 control-panel mb-4">
                {/* 1段目: 再生コントロールボタン */}
                <div className="flex items-center justify-between">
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
                </div>

                {/* 2段目: 再生速度 + 音量コントロール */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-sm">速度:</span>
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

                  <div className="flex items-center gap-2">
                    <Button
                      onClick={toggleMute}
                      variant="outline"
                      size="sm"
                      className="h-8 w-8 p-0"
                      disabled={!player}
                    >
                      {isMuted ? (
                        <VolumeX className="h-4 w-4" />
                      ) : (
                        <Volume2 className="h-4 w-4" />
                      )}
                    </Button>
                    <span className="text-sm">音量</span>
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={isMuted ? 0 : volume}
                      onChange={(e) => setPlayerVolume(Number(e.target.value))}
                      className="volume-slider"
                      disabled={!player}
                    />
                    <span className="text-sm text-muted-foreground min-w-[3rem]">
                      {isMuted ? 0 : Math.round(volume)}%
                    </span>
                  </div>
                </div>
              </div>

              {/* シークバー */}
              <div className="mb-4">
                <input
                  type="range"
                  min={0}
                  max={effectiveDuration}
                  value={effectiveDuration > 0 ? Math.min(currentTime, effectiveDuration) : currentTime}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  className="w-full"
                />
              </div>

              {/* 統計 */}
              <div className="mb-4 flex items-center justify-between">
                <TypingStats
                  currentTime={currentTime}
                  duration={effectiveDuration}
                  combo={combo}
                  totalMiss={totalMiss}
                />
                {/* 入力モード */}
                <div className="flex items-center text-sm text-muted-foreground">
                  <span className="inline-flex items-center h-8">
                    <span className={inputMode === 'roma' ? 'font-bold text-primary' : ''}>ローマ字</span>
                    <span className="mx-1">/</span>
                    <span className={inputMode === 'kana' ? 'font-bold text-primary' : ''}>かな</span>
                    <span className="ml-2">&nbsp;Tabで切り替え</span>
                  </span>
                  <button
                    type="button"
                    onClick={toggleTabEnabled}
                    className={`ml-3 relative inline-flex h-5 w-9 items-center rounded-full transition-colors ${isTabEnabled
                        ? 'bg-primary'
                        : 'bg-muted-foreground/30'
                      }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${isTabEnabled ? 'translate-x-4' : 'translate-x-1'
                        }`}
                    />
                  </button>
                </div>
              </div>
              {/* 歌詞表示エリア */}
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/30 px-4 py-2">
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">行</span>
                  {ALL_LINE_INDEXES.map((lineIndex) => {
                    const isSelected = practiceLineSettings.selectedLineIndexes.includes(lineIndex)

                    return (
                      <Button
                        key={lineIndex}
                        type="button"
                        variant={!isRandomPracticeLines && isSelected ? 'default' : 'outline'}
                        size="sm"
                        className="h-8 w-8 p-0"
                        aria-pressed={!isRandomPracticeLines && isSelected}
                        aria-label={`${lineIndex + 1}行目を練習`}
                        disabled={isRandomPracticeLines}
                        onClick={() => togglePracticeLineIndex(lineIndex)}
                      >
                        {lineIndex + 1}
                      </Button>
                    )
                  })}
                  <Button
                    type="button"
                    variant={isRandomPracticeLines ? 'default' : 'outline'}
                    size="sm"
                    aria-pressed={isRandomPracticeLines}
                    onClick={toggleRandomPracticeLines}
                  >
                    <Shuffle className="h-4 w-4" aria-hidden="true" />
                    ランダム
                  </Button>
                </div>
              </div>
              <div className="mb-3">
                <TypingDisplay
                  lines={currentPageLines}
                  decorations={normalizedScoreEntries[pageState.pageIndex]?.decorations}
                  overlayDecorations={normalizedScoreEntries[pageState.pageIndex + 1]?.decorations}
                  lineAligns={normalizedScoreEntries[pageState.pageIndex]?.decorationAligns?.map((align, i) => normalizedScoreEntries[pageState.pageIndex]?.decorations?.[i] ? align : 'l')}
                  overlayLineAligns={normalizedScoreEntries[pageState.pageIndex + 1]?.decorationAligns?.map((align, i) => normalizedScoreEntries[pageState.pageIndex + 1]?.decorations?.[i] ? align : 'l')}
                  typingWord={currentTypingWord}
                  targetLineIndexes={pageState.targetLineIndexes}
                  overlayText={showStartHint ? "Escキー/動画をクリックして開始" : undefined}
                  overlayLines={overlayLines}
                  hideBaseLines={hideBaseLines}
                />
              </div>
              <div className="py-8 px-6 bg-muted/50 rounded-lg h-16 flex items-center select-none border border-border">
                {hasDisplayText && (
                  <p className="text-2xl leading-relaxed tracking-wide break-all flex items-center whitespace-pre">
                    {prefixEllipsis && (
                      <span className="text-muted-foreground mr-1">…</span>
                    )}
                    <span className="text-muted-foreground">
                      {visibleCorrect}
                    </span>
                    <span className="text-foreground">
                      {visibleRemaining}
                    </span>
                    {suffixEllipsis && (
                      <span className="text-muted-foreground ml-1">…</span>
                    )}
                  </p>
                )}
              </div>

              {/* ページ表示時間ゲージ */}
              <div className="w-full bg-muted rounded-full h-2.5 my-4">
                <div
                  className="bg-primary h-2.5 rounded-full transition-all"
                  style={{ width: `${calculatePageTimeProgress()}%` }}
                />
              </div>

              <div className="mt-2 mb-2 p-3 bg-muted/30 rounded-lg border border-border">
                <div className="h-40 pl-4 overflow-hidden flex flex-col justify-center space-y-1 text-2xl leading-snug text-foreground/80 text-left select-none">
                  {nextPageDisplayLines.map((line, index) => (
                    <p key={index} className="truncate whitespace-pre" style={{ textAlign: normalizedScoreEntries[pageState.pageIndex + 1]?.decorations?.[index] ? ({ l: 'left', c: 'center', r: 'right' } as const)[normalizedScoreEntries[pageState.pageIndex + 1]?.decorationAligns?.[index] ?? 'l'] : 'left' }}>
                      <LyricsText text={line || '\u00A0'} decorated={normalizedScoreEntries[pageState.pageIndex + 1]?.decorations?.[index]} />
                    </p>
                  ))}
                </div>
              </div>


              {/* ショートカットキー説明 */}
              <div className="mt-4">
                <div className="text-sm text-muted-foreground text-center">
                  <span className="ml-3">
                    <kbd className="px-2 py-1 bg-background border border-border rounded shadow-sm">
                      Esc
                    </kbd>{' '}
                    一時停止 / 再生
                  </span>
                  <span className="ml-3">
                    <kbd className="px-2 py-1 bg-background border border-border rounded shadow-sm">
                      ←
                    </kbd>{' '}
                    <kbd className="px-2 py-1 bg-background border border-border rounded shadow-sm">
                      →
                    </kbd>{' '}
                    前 / 次のページ
                  </span>
                  <span className="ml-3">
                    <kbd className="px-2 py-1 bg-background border border-border rounded shadow-sm">
                      F4
                    </kbd>{' '}
                    最初から
                  </span>
                </div>
              </div>
            </main>
          </div>

          {/* 右側: ページ一覧 */}
          {showPageList && (
            <div className="w-full lg:w-[38%] lg:min-w-[400px] lg:shrink-0 lg:sticky lg:top-8 lg:h-[calc(100vh-4rem)] lg:min-h-0">
              <ScoreManagementSection
                scoreEntries={normalizedScoreEntries}
                duration={effectiveDuration}
                player={player}
                getCurrentLyricsIndex={getCurrentLyricsIndex}
                importScoreData={dummyFunction}
                exportScoreData={dummyFunction}
                deleteScoreEntry={dummyFunctionWithId}
                clearAllScoreEntries={dummyFunction}
                seekToAndPlay={seekToAndPlay}
                bulkAdjustTimings={dummyFunctionWithNumber}
                undoLastOperation={dummyFunction}
                redoLastOperation={dummyFunction}
                canUndo={false}
                canRedo={false}
                readOnly
                pageNumberOffset={hasIntroPage ? 1 : 0}
                kpmModeOverride={kpmModeOverride}
                timeOffsetControl={{
                  value: timeOffsetInput,
                  displayValue: timeOffset,
                  onChange: (value) => setTimeOffsetInput(value),
                  onApply: applyTimeOffsetInput,
                  onReset: resetTimeOffset,
                }}
              />
            </div>
          )}
        </div>
      </div>
    </>
  )
}
