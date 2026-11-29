import { FileText, Loader2, PlayCircle, Sparkles, Trash2, Youtube } from 'lucide-react';
import { useState } from 'react';
import type { AppSettings, LanguageCode, VideoLesson } from '../types';
import { transcribeYouTubeWithGemini, translateTranscriptWithGemini } from '../core/gemini';
import { getLanguageConfig } from '../core/languages';
import {
  createDemoVideoLesson,
  extractYouTubeVideoId,
  normalizeYouTubeUrl,
} from '../core/youtube';

interface VideoLibraryViewProps {
  lessons: VideoLesson[];
  settings: AppSettings;
  onCreateLesson: (lesson: VideoLesson) => void;
  onSelectLesson: (lesson: VideoLesson) => void;
  onDeleteLesson: (id: string) => void;
  onToast: (msg: string) => void;
}

export function VideoLibraryView({
  lessons,
  settings,
  onCreateLesson,
  onSelectLesson,
  onDeleteLesson,
  onToast,
}: VideoLibraryViewProps) {
  const [mode, setMode] = useState<'youtube' | 'transcript'>('youtube');
  const [url, setUrl] = useState('');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [startRange, setStartRange] = useState('');
  const [endRange, setEndRange] = useState('');
  const [rawTranscript, setRawTranscript] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const hasKey = Boolean(settings.apiKey.trim());

    if (mode === 'youtube') {
      const videoId = extractYouTubeVideoId(url);
      if (!videoId) {
        onToast('請貼上有效的 YouTube 影片連結（支援 youtube.com / youtu.be / shorts）');
        return;
      }

      if (!hasKey) {
        const demo = createDemoVideoLesson(videoId, language, 'youtube');
        onCreateLesson(demo);
        onSelectLesson(demo);
        onToast('目前為離線試玩模式，已載入互動播放器示範');
        return;
      }

      setLoading(true);
      try {
        const res = await transcribeYouTubeWithGemini({
          apiKey: settings.apiKey,
          model: settings.model,
          url,
          language,
          startRange: startRange.trim() || undefined,
          endRange: endRange.trim() || undefined,
          nativeLanguage: settings.nativeLanguage,
        });
        const now = Date.now();
        const lesson: VideoLesson = {
          id: `video-${res.videoId}-${now}`,
          videoId: res.videoId,
          url: res.url,
          title: res.title,
          language,
          startRange: startRange.trim() || undefined,
          endRange: endRange.trim() || undefined,
          sourceMode: 'youtube',
          lines: res.lines,
          createdAt: now,
          updatedAt: now,
        };
        onCreateLesson(lesson);
        onSelectLesson(lesson);
        setUrl('');
        setStartRange('');
        setEndRange('');
      } catch (err) {
        onToast(err instanceof Error ? err.message : '影片解析失敗，請確認影片為公開且重試');
      } finally {
        setLoading(false);
      }
      return;
    }

    // Manual SRT / transcript mode
    if (!rawTranscript.trim()) {
      onToast('請貼上 SRT 或字幕文字');
      return;
    }
    const videoId = extractYouTubeVideoId(url) || 'dQw4w9WgXcQ';

    if (!hasKey) {
      const demo = createDemoVideoLesson(videoId, language, 'transcript');
      onCreateLesson(demo);
      onSelectLesson(demo);
      onToast('目前為離線試玩模式，已載入示範字幕');
      return;
    }

    setLoading(true);
    try {
      const res = await translateTranscriptWithGemini({
        apiKey: settings.apiKey,
        model: settings.model,
        rawTranscript,
        language,
        nativeLanguage: settings.nativeLanguage,
      });
      const now = Date.now();
      const lesson: VideoLesson = {
        id: `video-${videoId}-${now}`,
        videoId,
        url: normalizeYouTubeUrl(videoId),
        title: customTitle.trim() || res.title,
        language,
        sourceMode: 'transcript',
        lines: res.lines,
        createdAt: now,
        updatedAt: now,
      };
      onCreateLesson(lesson);
      onSelectLesson(lesson);
      setRawTranscript('');
      setCustomTitle('');
    } catch (err) {
      onToast(err instanceof Error ? err.message : '字幕翻譯失敗，請稍後重試');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <Youtube size={21} color="#f43f5e" />
          影片逐句精聽
        </h1>
        <span className="badge">4YOU 模式</span>
      </header>

      <div className="scroll-content">
        <section className="card">
          <div className="pill-row" style={{ marginBottom: 12 }}>
            <button
              className={`pill ${mode === 'youtube' ? 'active' : ''}`}
              onClick={() => setMode('youtube')}
              type="button"
            >
              YouTube 連結直析
            </button>
            <button
              className={`pill ${mode === 'transcript' ? 'active' : ''}`}
              onClick={() => setMode('transcript')}
              type="button"
            >
              貼上 SRT／字幕
            </button>
          </div>

          <form onSubmit={handleAnalyze}>
            <div className="field">
              <label>
                {mode === 'youtube' ? 'YouTube 公開影片連結 *' : '搭配的 YouTube 連結（選填）'}
              </label>
              <input
                className="input"
                placeholder="https://www.youtube.com/watch?v=... 或 youtu.be/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required={mode === 'youtube'}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
              <div className="field">
                <label>影片語言</label>
                <select
                  className="select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                >
                  <option value="en">🇺🇸 英文</option>
                  <option value="ko">🇰🇷 韓文</option>
                  <option value="zh">🇹🇼 中文</option>
                </select>
              </div>

              {mode === 'youtube' && (
                <>
                  <div className="field">
                    <label>起始（選填）</label>
                    <input
                      className="input"
                      placeholder="00:00"
                      value={startRange}
                      onChange={(e) => setStartRange(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>結束（選填）</label>
                    <input
                      className="input"
                      placeholder="03:00"
                      value={endRange}
                      onChange={(e) => setEndRange(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            {mode === 'youtube' ? (
              <div className="hint" style={{ marginBottom: 12 }}>
                建議長影片填寫 3–5 分鐘內的起訖區段，解析更快且更省 API 額度。
              </div>
            ) : (
              <>
                <div className="field">
                  <label>課程標題（選填）</label>
                  <input
                    className="input"
                    placeholder="例如：首爾聖水洞咖啡廳 Vlog"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>貼上 SRT / VTT 或純文字字幕 *</label>
                  <textarea
                    className="textarea"
                    rows={4}
                    placeholder="支援標準 SRT 時間軸或逐行文字..."
                    value={rawTranscript}
                    onChange={(e) => setRawTranscript(e.target.value)}
                    required
                  />
                </div>
              </>
            )}

            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={loading}
              type="submit"
            >
              {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
              {loading ? 'Gemini 正在逐句解析翻譯中...' : '開始逐句解析'}
            </button>
          </form>
        </section>

        <h3 style={{ margin: '14px 2px 10px', fontSize: '0.94rem', color: '#cbd5e1' }}>
          我的影片學習書庫 ({lessons.length})
        </h3>

        {lessons.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>
            貼上任一支公開英文或韓文 YouTube 連結，即可生成 4YOU 風格逐句雙語精聽課程！
          </div>
        ) : (
          <div className="char-grid">
            {lessons.map((lesson) => {
              const lang = getLanguageConfig(lesson.language);
              return (
                <div key={lesson.id} style={{ position: 'relative' }}>
                  <button
                    className="char-card"
                    onClick={() => onSelectLesson(lesson)}
                    type="button"
                  >
                    <img
                      src={`https://i.ytimg.com/vi/${lesson.videoId}/mqdefault.jpg`}
                      alt={lesson.title}
                      className="video-thumb"
                    />
                    <div className="char-meta">
                      <div className="char-name" style={{ fontSize: '0.93rem', marginBottom: 4 }}>
                        {lesson.title}
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span className="badge">
                          {lang.flag} {lang.label}
                        </span>
                        <span className="badge">
                          {lesson.sourceMode === 'youtube' ? (
                            <PlayCircle size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                          ) : (
                            <FileText size={11} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                          )}
                          {lesson.lines.length} 句
                        </span>
                        {(lesson.startRange || lesson.endRange) && (
                          <span className="hint" style={{ margin: 0 }}>
                            {lesson.startRange || '00:00'}–{lesson.endRange || 'end'}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                  <button
                    className="icon-btn"
                    style={{ position: 'absolute', right: 10, bottom: 10, width: 30, height: 30 }}
                    title="刪除此影片課程"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteLesson(lesson.id);
                    }}
                    type="button"
                  >
                    <Trash2 size={14} color="#fca5a5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}
