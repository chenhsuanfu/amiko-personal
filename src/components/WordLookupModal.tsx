import { BookmarkPlus, Loader2, Volume2, X } from 'lucide-react';
import type { AppSettings, LanguageCode, WordLookupResult } from '../types';
import { speakSmart } from '../core/speech';

interface WordLookupModalProps {
  word: string;
  language: LanguageCode;
  settings: AppSettings;
  loading: boolean;
  error: string | null;
  result: WordLookupResult | null;
  alreadySaved: boolean;
  onSave: (item: WordLookupResult) => void;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export function WordLookupModal({
  word,
  language,
  settings,
  loading,
  error,
  result,
  alreadySaved,
  onSave,
  onClose,
  onToast,
}: WordLookupModalProps) {
  const speak = (text: string) => {
    void speakSmart({
      text,
      language,
      settings,
      onFallback: (msg) => onToast(msg),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{result?.word || word}</h2>
            <button
              className="icon-btn"
              onClick={() => speak(result?.word || word)}
              title="朗讀單字"
              type="button"
            >
              <Volume2 size={16} />
            </button>
          </div>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '20px 0', color: '#94a3b8' }}>
            <Loader2 size={18} className="spin" />
            正在查詢語境詞義...
          </div>
        )}

        {error && (
          <div className="correction-card fix" style={{ marginBottom: 12 }}>
            {error}
          </div>
        )}

        {result && !loading && (
          <div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 10 }}>
              <span className="badge">{result.partOfSpeech}</span>
              {result.pronunciation && <span className="hint" style={{ margin: 0 }}>{result.pronunciation}</span>}
            </div>

            <div style={{ fontSize: '1rem', marginBottom: 14 }}>{result.meaning}</div>

            {result.example && (
              <div className="card" style={{ padding: 12, marginBottom: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{result.example}</div>
                  <button
                    className="tiny-btn"
                    onClick={() => speak(result.example)}
                    type="button"
                  >
                    <Volume2 size={14} />
                  </button>
                </div>
                {result.exampleTranslation && (
                  <div className="hint" style={{ marginTop: 4 }}>{result.exampleTranslation}</div>
                )}
              </div>
            )}

            <button
              className="btn btn-primary"
              style={{ width: '100%' }}
              disabled={alreadySaved}
              onClick={() => onSave(result)}
              type="button"
            >
              <BookmarkPlus size={16} />
              {alreadySaved ? '已收藏在生字本' : '加入生字本'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
