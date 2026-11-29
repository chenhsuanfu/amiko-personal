import {
  ArrowLeft,
  Gauge,
  Languages,
  Play,
  Repeat,
  Volume2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  TranscriptLine,
  VideoLesson,
  VocabItem,
  WordLookupResult,
} from '../types';
import { lookupWordWithGemini } from '../core/gemini';
import { getLanguageConfig, tokenizeDialogue } from '../core/languages';
import { speakSmart } from '../core/speech';
import { formatSecondsToTimestamp } from '../core/youtube';
import { WordLookupModal } from './WordLookupModal';

interface YtPlayerLike {
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  getCurrentTime: () => number;
  setPlaybackRate: (rate: number) => void;
  destroy: () => void;
}

declare global {
  interface Window {
    YT?: {
      Player: new (
        element: HTMLElement | string,
        config: {
          videoId: string;
          playerVars?: Record<string, number | string>;
          events?: {
            onReady?: () => void;
          };
        }
      ) => YtPlayerLike;
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<void> | null = null;

function loadYouTubeIframeApi(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.YT?.Player) return Promise.resolve();
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<void>((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      prev?.();
      resolve();
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  });

  return ytApiPromise;
}

interface VideoLessonViewProps {
  lesson: VideoLesson;
  settings: AppSettings;
  vocabulary: VocabItem[];
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateLesson: (lesson: VideoLesson) => void;
  onAddVocab: (item: VocabItem) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export function VideoLessonView({
  lesson,
  settings,
  vocabulary,
  onUpdateSettings,
  onUpdateLesson,
  onAddVocab,
  onBack,
  onToast,
}: VideoLessonViewProps) {
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<YtPlayerLike | null>(null);
  const lineRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const [playerReady, setPlayerReady] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [offsetSec, setOffsetSec] = useState<number>(lesson.timeOffsetSec ?? 0);
  const [activeLineId, setActiveLineId] = useState<string | null>(lesson.lines[0]?.id ?? null);
  const [loopLineId, setLoopLineId] = useState<string | null>(null);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  // Word lookup state
  const [lookupWord, setLookupWord] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<WordLookupResult | null>(null);

  const lang = getLanguageConfig(lesson.language);

  useEffect(() => {
    let cancelled = false;
    loadYouTubeIframeApi().then(() => {
      if (cancelled || !playerContainerRef.current || !window.YT?.Player) return;
      playerContainerRef.current.innerHTML = '';
      const mount = document.createElement('div');
      playerContainerRef.current.appendChild(mount);

      playerRef.current = new window.YT.Player(mount, {
        videoId: lesson.videoId,
        playerVars: {
          playsinline: 1,
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            if (!cancelled) setPlayerReady(true);
          },
        },
      });
    });

    return () => {
      cancelled = true;
      try {
        playerRef.current?.destroy();
      } catch {
        // Ignore cleanup errors
      }
      playerRef.current = null;
    };
  }, [lesson.videoId]);

  useEffect(() => {
    if (!playerReady) return;
    const timer = window.setInterval(() => {
      const player = playerRef.current;
      if (!player || typeof player.getCurrentTime !== 'function') return;
      let t = 0;
      try {
        t = player.getCurrentTime() || 0;
      } catch {
        return;
      }
      setCurrentSec(t);

      const adjStart = (l: TranscriptLine) => Math.max(0, l.startSec + offsetSec);
      const adjEnd = (l: TranscriptLine) => Math.max(adjStart(l) + 1, l.endSec + offsetSec);

      if (loopLineId) {
        const loopLine = lesson.lines.find((l) => l.id === loopLineId);
        if (loopLine && t >= adjEnd(loopLine)) {
          player.seekTo(adjStart(loopLine), true);
          return;
        }
      }

      // Exact range match first; fallback to latest line whose startSec <= t so gaps never stall sync
      let matched = lesson.lines.find((l) => t >= adjStart(l) && t < adjEnd(l));
      if (!matched) {
        for (let i = lesson.lines.length - 1; i >= 0; i -= 1) {
          if (t >= adjStart(lesson.lines[i])) {
            matched = lesson.lines[i];
            break;
          }
        }
      }

      if (matched && matched.id !== activeLineId) {
        setActiveLineId(matched.id);
        const el = lineRefs.current.get(matched.id);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 250);

    return () => window.clearInterval(timer);
  }, [playerReady, lesson.lines, loopLineId, activeLineId, offsetSec]);

  const adjustOffset = (delta: number) => {
    const next = delta === 0 ? 0 : offsetSec + delta;
    setOffsetSec(next);
    onUpdateLesson({ ...lesson, timeOffsetSec: next, updatedAt: Date.now() });
    onToast(next === 0 ? '已重設字幕時間微調' : `字幕時間微調：${next > 0 ? `+${next}` : next} 秒`);
  };

  const handleJumpToLine = (line: TranscriptLine) => {
    const targetSec = Math.max(0, line.startSec + offsetSec);
    setActiveLineId(line.id);
    setCurrentSec(targetSec);

    const player = playerRef.current;
    if (player && typeof player.seekTo === 'function') {
      try {
        player.seekTo(targetSec, true);
        player.playVideo();
        return;
      } catch {
        // Fall through to postMessage fallback
      }
    }

    // Fallback: direct YouTube IFrame postMessage command (reliable on iOS PWA)
    const iframe = playerContainerRef.current?.querySelector('iframe');
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [targetSec, true] }),
        '*'
      );
      iframe.contentWindow.postMessage(
        JSON.stringify({ event: 'command', func: 'playVideo', args: [] }),
        '*'
      );
    }
  };

  const handleToggleRate = () => {
    const next = playbackRate === 1 ? 0.75 : 1;
    setPlaybackRate(next);
    if (playerRef.current && playerReady) {
      try {
        playerRef.current.setPlaybackRate(next);
      } catch {
        // Ignore if video does not support rate change
      }
    }
    onToast(`影片語速：${next}x`);
  };

  const handleTapWord = async (word: string, contextSentence: string) => {
    try {
      playerRef.current?.pauseVideo();
    } catch {
      // Ignore
    }
    setLookupWord(word);
    setLookupResult(null);
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await lookupWordWithGemini({
        apiKey: settings.apiKey,
        model: settings.model,
        word,
        contextSentence,
        language: lesson.language,
        nativeLanguage: settings.nativeLanguage,
      });
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : '查詢失敗');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSaveVocab = (res: WordLookupResult) => {
    const item: VocabItem = {
      id: `${lesson.language}-${res.word.toLowerCase()}-${Date.now()}`,
      word: res.word,
      language: lesson.language,
      meaning: res.meaning,
      pronunciation: res.pronunciation,
      partOfSpeech: res.partOfSpeech,
      example: res.example,
      exampleTranslation: res.exampleTranslation,
      createdAt: Date.now(),
    };
    onAddVocab(item);
    onToast(`已將「${res.word}」加入生字本`);
  };

  const alreadySaved = lookupWord
    ? vocabulary.some(
        (v) =>
          v.language === lesson.language &&
          v.word.toLowerCase() === (lookupResult?.word || lookupWord).toLowerCase()
      )
    : false;

  return (
    <>
      <header className="top-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button className="icon-btn" onClick={onBack} title="返回影片書庫" type="button">
            <ArrowLeft size={18} />
          </button>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.93rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lesson.title}
            </div>
            <div className="hint" style={{ margin: 0 }}>
              {lang.flag} {lesson.lines.length} 句・目前 {formatSecondsToTimestamp(currentSec)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            className={`icon-btn ${playbackRate < 1 ? 'active' : ''}`}
            onClick={handleToggleRate}
            title="切換播放語速 (0.75x / 1.0x)"
            type="button"
          >
            <Gauge size={16} />
          </button>
          <button
            className={`icon-btn ${settings.showTranslation ? 'active' : ''}`}
            onClick={() => onUpdateSettings({ showTranslation: !settings.showTranslation })}
            title="切換翻譯顯示"
            type="button"
          >
            <Languages size={16} />
          </button>
        </div>
      </header>

      <div className="video-stage">
        <div className="video-aspect" ref={playerContainerRef} />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '6px 12px',
            background: 'var(--bg-elevated)',
            fontSize: '0.76rem',
            color: 'var(--text-muted)',
          }}
        >
          <span>時間軸微調：{offsetSec === 0 ? '0s' : offsetSec > 0 ? `+${offsetSec}s` : `${offsetSec}s`}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="tiny-btn" onClick={() => adjustOffset(-2)} type="button">
              -2s
            </button>
            <button className="tiny-btn" onClick={() => adjustOffset(0)} type="button">
              重設
            </button>
            <button className="tiny-btn" onClick={() => adjustOffset(2)} type="button">
              +2s
            </button>
          </div>
        </div>
      </div>

      <div className="scroll-content" style={{ paddingTop: 10 }}>
        {lesson.lines.map((line) => {
          const isActive = activeLineId === line.id;
          const isLooping = loopLineId === line.id;
          return (
            <div
              key={line.id}
              ref={(el) => {
                if (el) lineRefs.current.set(line.id, el);
                else lineRefs.current.delete(line.id);
              }}
              className={`transcript-card ${isActive ? 'active' : ''}`}
              onClick={() => handleJumpToLine(line)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <button
                  className="time-pill"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleJumpToLine(line);
                  }}
                  type="button"
                >
                  <Play size={10} />
                  跳轉 {formatSecondsToTimestamp(Math.max(0, line.startSec + offsetSec))}
                </button>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    className={`tiny-btn ${isLooping ? 'loop-active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      const next = isLooping ? null : line.id;
                      setLoopLineId(next);
                      if (next) {
                        handleJumpToLine(line);
                        onToast('已開啟單句循環');
                      } else {
                        onToast('已關閉單句循環');
                      }
                    }}
                    type="button"
                  >
                    <Repeat size={13} />
                    {isLooping ? '循環中' : '單句循環'}
                  </button>

                  <button
                    className="tiny-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      void speakSmart({
                        text: line.text,
                        language: lesson.language,
                        settings,
                        onFallback: (msg) => onToast(msg),
                      });
                    }}
                    type="button"
                  >
                    <Volume2 size={13} />
                    朗讀
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '0.98rem', fontWeight: 500 }}>
                {tokenizeDialogue(line.text).map((tok, idx) =>
                  tok.isWord ? (
                    <span
                      key={idx}
                      className="word-token"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTapWord(tok.cleanWord, line.text);
                      }}
                    >
                      {tok.text}
                    </span>
                  ) : (
                    <span key={idx}>{tok.text}</span>
                  )
                )}
              </div>

              {lang.supportsRomanization && settings.showRomanization && line.romanization && (
                <div className="msg-romanization">{line.romanization}</div>
              )}

              {settings.showTranslation && line.translation && (
                <div className="msg-translation">{line.translation}</div>
              )}

              {line.note && (
                <div className="line-note">
                  💡 {line.note}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {lookupWord && (
        <WordLookupModal
          word={lookupWord}
          language={lesson.language}
          settings={settings}
          loading={lookupLoading}
          error={lookupError}
          result={lookupResult}
          alreadySaved={alreadySaved}
          onSave={handleSaveVocab}
          onClose={() => setLookupWord(null)}
          onToast={onToast}
        />
      )}
    </>
  );
}
