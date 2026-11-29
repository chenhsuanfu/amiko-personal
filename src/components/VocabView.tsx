import { BookOpen, Layers, Search, Trash2, Volume2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { AppSettings, LanguageCode, SrsRating, VocabItem } from '../types';
import { getLanguageConfig } from '../core/languages';
import { speakSmart } from '../core/speech';
import { formatNextReviewLabel, getDueVocabItems } from '../core/srs';
import { SrsReviewModal } from './SrsReviewModal';

interface VocabViewProps {
  vocabulary: VocabItem[];
  settings: AppSettings;
  onRateVocab: (item: VocabItem, rating: SrsRating) => void;
  onDelete: (id: string) => void;
  onToast: (msg: string) => void;
}

export function VocabView({
  vocabulary,
  settings,
  onRateVocab,
  onDelete,
  onToast,
}: VocabViewProps) {
  const [query, setQuery] = useState('');
  const [langFilter, setLangFilter] = useState<'all' | LanguageCode>('all');
  const [showReview, setShowReview] = useState(false);

  const dueItems = useMemo(() => getDueVocabItems(vocabulary), [vocabulary]);

  const filtered = vocabulary.filter((item) => {
    if (langFilter !== 'all' && item.language !== langFilter) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      item.word.toLowerCase().includes(q) ||
      item.meaning.toLowerCase().includes(q) ||
      (item.example ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <BookOpen size={20} color="#ec4899" />
          生字本 ({vocabulary.length})
        </h1>
        <button
          className="btn btn-primary"
          disabled={dueItems.length === 0}
          onClick={() => setShowReview(true)}
          type="button"
        >
          <Layers size={15} />
          複習 ({dueItems.length})
        </button>
      </header>

      <div className="scroll-content">
        <div style={{ position: 'relative', marginBottom: 12 }}>
          <Search
            size={16}
            color="#94a3b8"
            style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder="搜尋單字或中文意思..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="pill-row">
          <button
            className={`pill ${langFilter === 'all' ? 'active' : ''}`}
            onClick={() => setLangFilter('all')}
            type="button"
          >
            全部
          </button>
          <button
            className={`pill ${langFilter === 'en' ? 'active' : ''}`}
            onClick={() => setLangFilter('en')}
            type="button"
          >
            🇺🇸 英文
          </button>
          <button
            className={`pill ${langFilter === 'ko' ? 'active' : ''}`}
            onClick={() => setLangFilter('ko')}
            type="button"
          >
            🇰🇷 韓文
          </button>
          <button
            className={`pill ${langFilter === 'zh' ? 'active' : ''}`}
            onClick={() => setLangFilter('zh')}
            type="button"
          >
            🇹🇼 中文
          </button>
        </div>

        {filtered.length === 0 ? (
          <div className="card" style={{ textAlign: 'center', padding: 28, color: '#94a3b8' }}>
            {vocabulary.length === 0
              ? '目前還沒有收藏單字。在對話中點擊任一單字就能查義並加入生字本！'
              : '找不到符合條件的單字。'}
          </div>
        ) : (
          filtered.map((item) => {
            const lang = getLanguageConfig(item.language);
            return (
              <div key={item.id} className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.08rem' }}>{item.word}</strong>
                      <span className="badge">{lang.flag} {item.partOfSpeech || lang.label}</span>
                      <span className="badge" style={{ color: '#c4b5fd' }}>
                        {formatNextReviewLabel(item)}
                      </span>
                    </div>
                    {item.pronunciation && (
                      <div className="hint" style={{ marginTop: 2 }}>{item.pronunciation}</div>
                    )}
                    <div style={{ marginTop: 6, fontSize: '0.93rem' }}>{item.meaning}</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      className="icon-btn"
                      onClick={() => {
                        void speakSmart({
                          text: item.word,
                          language: item.language,
                          settings,
                          onFallback: (msg) => onToast(msg),
                        });
                      }}
                      title="朗讀"
                      type="button"
                    >
                      <Volume2 size={16} />
                    </button>
                    <button
                      className="icon-btn"
                      onClick={() => onDelete(item.id)}
                      title="移除"
                      type="button"
                    >
                      <Trash2 size={16} color="#fca5a5" />
                    </button>
                  </div>
                </div>

                {item.example && (
                  <div
                    style={{
                      marginTop: 10,
                      paddingTop: 10,
                      borderTop: '1px solid rgba(148, 163, 184, 0.12)',
                      fontSize: '0.84rem',
                    }}
                  >
                    <div style={{ color: '#cbd5e1' }}>{item.example}</div>
                    {item.exampleTranslation && (
                      <div className="hint">{item.exampleTranslation}</div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {showReview && (
        <SrsReviewModal
          items={dueItems}
          settings={settings}
          onRate={onRateVocab}
          onClose={() => setShowReview(false)}
          onToast={onToast}
        />
      )}
    </>
  );
}
