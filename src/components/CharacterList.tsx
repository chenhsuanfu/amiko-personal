import { Brain, Camera, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { CharacterMemory, CharacterProfile, ConversationThread, LanguageCode } from '../types';
import { getLanguageConfig } from '../core/languages';

interface CharacterListProps {
  characters: CharacterProfile[];
  conversations: Map<string, ConversationThread>;
  memories: Map<string, CharacterMemory>;
  avatarOverrides: Record<string, string>;
  hasApiKey: boolean;
  onSelectCharacter: (character: CharacterProfile) => void;
  onUploadAvatar: (characterId: string, file: File) => void;
  onOpenSettings: () => void;
  onOpenCreateModal: () => void;
  onDeleteCustomCharacter: (id: string) => void;
}

export function CharacterList({
  characters,
  conversations,
  memories,
  avatarOverrides,
  hasApiKey,
  onSelectCharacter,
  onUploadAvatar,
  onOpenSettings,
  onOpenCreateModal,
  onDeleteCustomCharacter,
}: CharacterListProps) {
  const [filter, setFilter] = useState<'all' | LanguageCode>('all');
  const [pendingAvatarCharId, setPendingAvatarCharId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const visible = characters.filter((c) => (filter === 'all' ? true : c.language === filter));

  const triggerUpload = (charId: string) => {
    setPendingAvatarCharId(charId);
    fileInputRef.current?.click();
  };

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

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && pendingAvatarCharId) {
            onUploadAvatar(pendingAvatarCharId, file);
          }
          e.target.value = '';
          setPendingAvatarCharId(null);
        }}
      />

      <div className="scroll-content">
        {!hasApiKey && (
          <div className="banner">
            <div>
              <strong>離線試玩模式</strong>
              <div className="hint" style={{ color: '#cbd5e1' }}>
                輸入 Gemini API Key 即可解鎖即時角色對話、真人語音與文法糾錯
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
          <button
            className={`pill ${filter === 'zh' ? 'active' : ''}`}
            onClick={() => setFilter('zh')}
            type="button"
          >
            🇹🇼 中文
          </button>
        </div>

        <div className="char-grid">
          {visible.map((char) => {
            const lang = getLanguageConfig(char.language);
            const thread = conversations.get(char.id);
            const msgCount = thread ? thread.messages.length : 0;
            const hasMemory = Boolean(memories.get(char.id)?.notes.trim());
            const avatarSrc = avatarOverrides[char.id] || char.avatarImage;

            return (
              <div key={char.id} style={{ position: 'relative' }}>
                <button
                  className="char-card"
                  onClick={() => onSelectCharacter(char)}
                  type="button"
                >
                  <div
                    className="char-avatar"
                    style={{
                      background: `${char.accentColor}26`,
                      border: `1px solid ${char.accentColor}66`,
                    }}
                  >
                    {avatarSrc ? (
                      <img src={avatarSrc} alt={char.name} className="char-avatar-img" />
                    ) : (
                      char.avatarEmoji
                    )}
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
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
                      {msgCount > 0 && (
                        <span className="hint" style={{ margin: 0, color: '#a5b4fc' }}>
                          {msgCount} 則對話
                        </span>
                      )}
                      {hasMemory && (
                        <span className="hint" style={{ margin: 0, color: '#c084fc', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                          <Brain size={12} />
                          已建立記憶
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div style={{ position: 'absolute', right: 12, bottom: 12, display: 'flex', gap: 6 }}>
                  <button
                    className="icon-btn"
                    style={{ width: 30, height: 30 }}
                    title="上傳更換角色頭像"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerUpload(char.id);
                    }}
                    type="button"
                  >
                    <Camera size={14} color="#cbd5e1" />
                  </button>

                  {char.isCustom && (
                    <button
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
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
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
