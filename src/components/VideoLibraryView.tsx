import {
  Compass,
  FileText,
  Loader2,
  PlayCircle,
  Sparkles,
  Trash2,
  Youtube,
} from 'lucide-react';
import { useState } from 'react';
import type {
  AppSettings,
  DifficultyLevel,
  LanguageCode,
  RecommendedVideo,
  VideoLesson,
} from '../types';
import {
  recommendYouTubeVideosWithGemini,
  transcribeYouTubeWithGemini,
  translateTranscriptWithGemini,
} from '../core/gemini';
import { t } from '../core/i18n';
import { getLanguageConfig } from '../core/languages';
import { UiLangButton } from './UiLangButton';
import {
  createDemoVideoLesson,
  extractYouTubeVideoId,
  normalizeYouTubeUrl,
} from '../core/youtube';

interface VideoLibraryViewProps {
  lessons: VideoLesson[];
  settings: AppSettings;
  onToggleUiLanguage: () => void;
  onCreateLesson: (lesson: VideoLesson) => void;
  onSelectLesson: (lesson: VideoLesson) => void;
  onDeleteLesson: (id: string) => void;
  onToast: (msg: string) => void;
}

const TOPIC_CHIPS = ['日常 Vlog', '咖啡廳與美食', '旅遊探索', '職場對話', '訪談與新聞'];

export function VideoLibraryView({
  lessons,
  settings,
  onToggleUiLanguage,
  onCreateLesson,
  onSelectLesson,
  onDeleteLesson,
  onToast,
}: VideoLibraryViewProps) {
  const [mode, setMode] = useState<'youtube' | 'recommend' | 'transcript'>('youtube');
  const [url, setUrl] = useState('');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(settings.difficulty);
  const [topic, setTopic] = useState('');
  const [startRange, setStartRange] = useState('');
  const [endRange, setEndRange] = useState('');
  const [rawTranscript, setRawTranscript] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [loading, setLoading] = useState(false);

  const [recommending, setRecommending] = useState(false);
  const [recommendations, setRecommendations] = useState<RecommendedVideo[]>([]);

  const runYouTubeAnalysis = async (
    targetUrl: string,
    targetLang: LanguageCode,
    sRange?: string,
    eRange?: string
  ) => {
    const videoId = extractYouTubeVideoId(targetUrl);
    if (!videoId) {
      onToast('請貼上有效的 YouTube 影片連結（支援 youtube.com / youtu.be / shorts）');
      return;
    }

    if (!settings.apiKey.trim()) {
      const demo = createDemoVideoLesson(videoId, targetLang, 'youtube');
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
        url: targetUrl,
        language: targetLang,
        startRange: sRange?.trim() || undefined,
        endRange: eRange?.trim() || undefined,
        nativeLanguage: settings.nativeLanguage,
      });
      const now = Date.now();
      const lesson: VideoLesson = {
        id: `video-${res.videoId}-${now}`,
        videoId: res.videoId,
        url: res.url,
        title: res.title,
        language: targetLang,
        startRange: sRange?.trim() || undefined,
        endRange: eRange?.trim() || undefined,
        timeOffsetSec: 0,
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
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    if (mode === 'youtube') {
      await runYouTubeAnalysis(url, language, startRange, endRange);
      return;
    }

    // Manual SRT / transcript mode
    if (!rawTranscript.trim()) {
      onToast('請貼上 SRT 或字幕文字');
      return;
    }
    const videoId = extractYouTubeVideoId(url) || 'dQw4w9WgXcQ';

    if (!settings.apiKey.trim()) {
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
        timeOffsetSec: 0,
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

  const handleRecommend = async () => {
    if (recommending) return;
    setRecommending(true);
    try {
      const list = await recommendYouTubeVideosWithGemini({
        apiKey: settings.apiKey,
        model: settings.model,
        language,
        difficulty,
        topic: topic.trim() || undefined,
        nativeLanguage: settings.nativeLanguage,
      });
      setRecommendations(list);
      onToast(`已為你找到 ${list.length} 支適合的影片`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : '影片推薦失敗，請稍後重試');
    } finally {
      setRecommending(false);
    }
  };

  const handleUseRecommended = (rec: RecommendedVideo) => {
    const [s, e] = (rec.suggestedRange || '00:00-03:00').split('-').map((p) => p.trim());
    setUrl(rec.url);
    setLanguage(rec.language);
    setStartRange(s || '00:00');
    setEndRange(e || '03:00');
    setMode('youtube');
    void runYouTubeAnalysis(rec.url, rec.language, s || '00:00', e || '03:00');
  };

  const buildYouTubeSearchUrl = () => {
    const langQuery: Record<LanguageCode, Record<DifficultyLevel, string>> = {
      en: {
        beginner: 'slow English daily vlog listening practice',
        intermediate: 'English daily vlog natural conversation',
        advanced: 'English interview podcast TED talk',
      },
      ko: {
        beginner: '초급 한국어 일상 브이로그 천천히',
        intermediate: '한국어 일상 브이로그 카페 자막',
        advanced: '한국어 인터뷰 뉴스 토론',
      },
      zh: {
        beginner: '台灣中文 慢速 日常對話 Vlog',
        intermediate: '台灣日常 Vlog 咖啡廳 美食',
        advanced: '台灣 訪談 Podcast 深度對談',
      },
    };
    const q = `${langQuery[language][difficulty]} ${topic.trim()}`.trim();
    return `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  };

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <Youtube size={21} color="#f43f5e" />
          {t(settings.uiLanguage, 'video_title')}
        </h1>
        <UiLangButton uiLanguage={settings.uiLanguage} onToggle={onToggleUiLanguage} />
      </header>

      <div className="scroll-content">
        <section className="card">
          <div className="pill-row" style={{ marginBottom: 12 }}>
            <button
              className={`pill ${mode === 'youtube' ? 'active' : ''}`}
              onClick={() => setMode('youtube')}
              type="button"
            >
              {t(settings.uiLanguage, 'video_tab_link')}
            </button>
            <button
              className={`pill ${mode === 'recommend' ? 'active' : ''}`}
              onClick={() => setMode('recommend')}
              type="button"
            >
              <Compass size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
              {t(settings.uiLanguage, 'video_tab_recommend')}
            </button>
            <button
              className={`pill ${mode === 'transcript' ? 'active' : ''}`}
              onClick={() => setMode('transcript')}
              type="button"
            >
              {t(settings.uiLanguage, 'video_tab_srt')}
            </button>
          </div>

          {mode === 'recommend' ? (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>目標語言</label>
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
                <div className="field" style={{ marginBottom: 0 }}>
                  <label>適合難度</label>
                  <select
                    className="select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                  >
                    <option value="beginner">初級 (A1-A2)</option>
                    <option value="intermediate">中級 (B1-B2)</option>
                    <option value="advanced">進階 (C1)</option>
                  </select>
                </div>
              </div>

              <div className="pill-row" style={{ marginBottom: 8 }}>
                {TOPIC_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    className={`pill ${topic === chip ? 'active' : ''}`}
                    style={{ fontSize: '0.78rem', padding: '4px 10px' }}
                    onClick={() => setTopic(topic === chip ? '' : chip)}
                    type="button"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="field">
                <input
                  className="input"
                  placeholder="或輸入你想看的主題關鍵字（選填，例如：首爾超市、TED、科技）"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                />
              </div>

              <button
                className="btn btn-primary"
                style={{ width: '100%' }}
                disabled={recommending || loading}
                onClick={() => void handleRecommend()}
                type="button"
              >
                {recommending ? <Loader2 size={16} className="spin" /> : <Compass size={16} />}
                {recommending ? '正在透過 Google 搜尋適合影片...' : '✨ AI 聯網推薦影片'}
              </button>

              <a
                className="btn btn-secondary"
                style={{ width: '100%', marginTop: 8, textDecoration: 'none' }}
                href={buildYouTubeSearchUrl()}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Youtube size={16} color="#f43f5e" />
                免額度：直接開 YouTube 搜尋此程度影片
              </a>

              {recommendations.length > 0 && (
                <div className="char-grid" style={{ marginTop: 12 }}>
                  {recommendations.map((rec) => (
                    <div
                      key={rec.videoId}
                      className="card"
                      style={{ padding: 10, marginBottom: 0, background: 'var(--bg)' }}
                    >
                      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
                        <img
                          src={`https://i.ytimg.com/vi/${rec.videoId}/mqdefault.jpg`}
                          alt={rec.title}
                          className="video-thumb"
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{rec.title}</div>
                          <div className="hint" style={{ margin: '2px 0' }}>
                            {rec.channel} ・ 建議區段 {rec.suggestedRange || '00:00-03:00'}
                          </div>
                          <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: 4 }}>
                            {rec.reason}
                          </div>
                        </div>
                      </div>
                      <button
                        className="btn btn-primary"
                        style={{ width: '100%', marginTop: 8, padding: '7px 12px', fontSize: '0.82rem' }}
                        disabled={loading}
                        onClick={() => handleUseRecommended(rec)}
                        type="button"
                      >
                        {loading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />}
                        {loading ? '正在逐句解析中...' : '一鍵帶入並逐句解析'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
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
                  系統會自動以高精準多模態模型（Gemini 4 Hydrogen）對齊音軌時間軸，建議單次聚焦 2–3 分鐘片段效果最準。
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
                {loading ? 'Gemini 正在精準對齊音軌與翻譯中...' : '開始逐句解析'}
              </button>
            </form>
          )}
        </section>

        <h3 style={{ margin: '14px 2px 10px', fontSize: '0.94rem', color: '#cbd5e1' }}>
          我的影片學習書庫 ({lessons.length})
        </h3>

        {lessons.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>
            點上方「AI 推薦影片」或貼上 YouTube 連結，即可生成 4YOU 風格逐句雙語精聽課程！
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
