import { Brain, Loader2, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import type { CharacterProfile } from '../types';

interface MemoryModalProps {
  character: CharacterProfile;
  notes: string;
  canAutoSummarize: boolean;
  onSave: (notes: string) => void;
  onAutoSummarize: () => Promise<string>;
  onClose: () => void;
}

export function MemoryModal({
  character,
  notes,
  canAutoSummarize,
  onSave,
  onAutoSummarize,
  onClose,
}: MemoryModalProps) {
  const [draft, setDraft] = useState(notes);
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSummarize = async () => {
    setSummarizing(true);
    setError(null);
    try {
      const updated = await onAutoSummarize();
      setDraft(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : '自動更新記憶失敗');
    } finally {
      setSummarizing(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Brain size={19} color="#c084fc" />
            {character.name} 對你的長期記憶
          </h2>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>

        <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
          這裡的筆記會在每次對話時提供給角色，讓對方記得你的興趣、工作與常練的主題。
        </p>

        {error && (
          <div className="correction-card fix" style={{ marginBottom: 10 }}>
            {error}
          </div>
        )}

        <div className="field">
          <textarea
            className="textarea"
            rows={6}
            placeholder="例如：&#10;• 在台北工作，喜歡精品咖啡與旅行&#10;• 目前正在準備韓國自由行&#10;• 常忘記韓文助詞 은/는 與 이/가 的差別"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
          <button
            className="btn btn-secondary"
            disabled={!canAutoSummarize || summarizing}
            onClick={handleSummarize}
            type="button"
          >
            {summarizing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {summarizing ? '整理中...' : '從對話更新'}
          </button>

          <button
            className="btn btn-primary"
            onClick={() => {
              onSave(draft.trim());
              onClose();
            }}
            type="button"
          >
            儲存記憶
          </button>
        </div>
      </div>
    </div>
  );
}
