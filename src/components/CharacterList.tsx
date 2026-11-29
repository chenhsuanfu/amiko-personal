import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CharacterProfile, ConversationThread, LanguageCode } from '../types';
import { getLanguageConfig } from '../core/languages';

interface CharacterListProps {
  characters: CharacterProfile[];
  conversations: Map<string, ConversationThread>;
  hasApiKey: boolean;
  onSelectCharacter: (character: CharacterProfile) => void;
  onOpenSettings: () => void;
  onOpenCreateModal: () => void;
  onDeleteCustomCharacter: (id: string) => void;
}

export function CharacterList({
  characters,
  conversations,
  hasApiKey,
  onSelectCharacter,
  onOpenSettings,
  onOpenCreateModal,
  onDeleteCustomCharacter,
}: CharacterListProps) {
  const [filter, setFilter] = useState<'all' | LanguageCode>('all');

  const visible = characters.filter((c) => (filter === 'all' ? true : c.language === filter));

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <Sparkles size={20} color="#818cf8" />
          Amiko 角色練習
        </h1>
        <button className="btn btn-primary" onClick={onOpenCreateModal} type="button">
          <Plus size={16} />
          自訂角色
        </button>
      </header>

      <div className="scroll-content">
        {!hasApiKey && (
          <div className="banner">
            <div>
              <strong>離線試玩模式</strong>
              <div className="hint" style={{ color: '#cbd5e1' }}>
                輸入 Gemini API Key 即可解鎖即時角色對話與文法糾錯
              </div>
            </div>
            <button className="btn btn-primary" onClick={onOpenSettings} type="button">
              去設定
            </button>
          </div>
        )}

        <div className="pill-row">
          <button
            className={`pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
            type="button"
          >
            全部 ({characters.length})
          </button>
          <button
            className={`pill ${filter === 'en' ? 'active' : ''}`}
            onClick={() => setFilter('en')}
            type="button"
          >
            🇺🇸 英文
          </button>
          <button
            className={`pill ${filter === 'ko' ? 'active' : ''}`}
            onClick={() => setFilter('ko')}
            type="button"
          >
            🇰🇷 韓文
          </button>
        </div>

        <div className="char-grid">
          {visible.map((char) => {
            const lang = getLanguageConfig(char.language);
            const thread = conversations.get(char.id);
            const msgCount = thread ? thread.messages.length : 0;

            return (
              <div key={char.id} style={{ position: 'relative' }}>
                <button
                  className="char-card"
                  onClick={() => onSelectCharacter(char)}
                  type="button"
                >
                  <div
                    className="char-avatar"
                    style={{ background: `${char.accentColor}26`, border: `1px solid ${char.accentColor}66` }}
                  >
                    {char.avatarEmoji}
                  </div>
                  <div className="char-meta">
                    <div className="char-name-row">
                      <span className="char-name">{char.name}</span>
                      <span className="badge">
                        {lang.flag} {lang.label}
                      </span>
                    </div>
                    <div className="char-sub">
                      {char.roleTitle} ・ {char.scenario}
                    </div>
                    <div className="char-desc">{char.personality}</div>
                    {msgCount > 0 && (
                      <div className="hint" style={{ marginTop: 6, color: '#a5b4fc' }}>
                        已有 {msgCount} 則對話紀錄・點擊繼續練習
                      </div>
                    )}
                  </div>
                </button>
                {char.isCustom && (
                  <button
                    className="icon-btn"
                    style={{ position: 'absolute', right: 12, bottom: 12, width: 30, height: 30 }}
                    title="刪除自訂角色"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomCharacter(char.id);
                    }}
                    type="button"
                  >
                    <Trash2 size={14} color="#fca5a5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
