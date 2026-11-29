import { CheckCircle2, RotateCw, Volume2, X } from 'lucide-react';
import { useState } from 'react';
import type { AppSettings, SrsRating, VocabItem } from '../types';
import { getLanguageConfig } from '../core/languages';
import { speakSmart } from '../core/speech';

interface SrsReviewModalProps {
  items: VocabItem[];
  settings: AppSettings;
  onRate: (item: VocabItem, rating: SrsRating) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function SrsReviewModal({
  items,
  settings,
  onRate,
  onClose,
  onToast,
}: SrsReviewModalProps) {
  const [queue] = useState<VocabItem[]>(items);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  const current = queue[index];
  const finished = !current;

  const handleSpeak = async (text: string, language: VocabItem['language']) => {
    setSpeaking(true);
    await speakSmart({
      text,
      language,
      settings,
      onEnd: () => setSpeaking(false),
      onFallback: (msg) => onToast(msg),
    });
  };

  const handleRate = (rating: SrsRating) => {
    if (!current) return;
    onRate(current, rating);
    setRevealed(false);
    setIndex((i) => i + 1);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.08rem' }}>
            SRS 閃卡複習 {!finished ? `(${index + 1} / ${queue.length})` : ''}
          </h2>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>

        {finished ? (
          <div style={{ textAlign: 'center', padding: '24px 8px' }}>
            <CheckCircle2 size={44} color="#34d399" style={{ marginBottom: 10 }} />
            <h3 style={{ margin: '0 0 6px' }}>今日複習全部完成！</h3>
            <p className="hint" style={{ marginBottom: 18 }}>
              系統已依據你的記憶程度自動排程下次複習時間。
            </p>
            <button className="btn btn-primary" style={{ width: '100%' }} onClick={onClose} type="button">
              返回生字本
            </button>
          </div>
        ) : (
          <div>
            <div className="srs-card" onClick={() => !revealed && setRevealed(true)}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <span className="badge">
                  {getLanguageConfig(current.language).flag} {current.partOfSpeech || getLanguageConfig(current.language).label}
                </span>
                <button
                  className="icon-btn"
                  disabled={speaking}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleSpeak(current.word, current.language);
                  }}
                  title="朗讀單字"
                  type="button"
                >
                  <Volume2 size={16} />
                </button>
              </div>

              <div style={{ fontSize: '1.7rem', fontWeight: 700, textAlign: 'center', margin: '12px 0 6px' }}>
                {current.word}
              </div>

              {current.pronunciation && (
                <div className="hint" style={{ textAlign: 'center', marginBottom: 14 }}>
                  {current.pronunciation}
                </div>
              )}

              {!revealed ? (
                <div style={{ textAlign: 'center', marginTop: 22, color: '#a5b4fc', fontSize: '0.88rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <RotateCw size={15} />
                  點擊卡片查看中文解釋與例句
                </div>
              ) : (
                <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                  <div style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: 10 }}>
                    {current.meaning}
                  </div>
                  {current.example && (
                    <div className="card" style={{ padding: 10, marginBottom: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                        <span style={{ fontSize: '0.88rem' }}>{current.example}</span>
                        <button
                          className="tiny-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSpeak(current.example!, current.language);
                          }}
                          type="button"
                        >
                          <Volume2 size={13} />
                        </button>
                      </div>
                      {current.exampleTranslation && (
                        <div className="hint" style={{ marginTop: 4 }}>
                          {current.exampleTranslation}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {revealed ? (
              <div className="srs-rating-grid">
                <button className="btn srs-btn again" onClick={() => handleRate('again')} type="button">
                  <span>忘記</span>
                  <small>10 分鐘</small>
                </button>
                <button className="btn srs-btn hard" onClick={() => handleRate('hard')} type="button">
                  <span>模糊</span>
                  <small>1 天</small>
                </button>
                <button className="btn srs-btn good" onClick={() => handleRate('good')} type="button">
                  <span>熟記</span>
                  <small>{(current.repetitions ?? 0) === 0 ? '1 天' : '延長'}</small>
                </button>
                <button className="btn srs-btn easy" onClick={() => handleRate('easy')} type="button">
                  <span>超簡單</span>
                  <small>3 天+</small>
                </button>
              </div>
            ) : (
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 14 }}
                onClick={() => setRevealed(true)}
                type="button"
              >
                顯示答案
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
