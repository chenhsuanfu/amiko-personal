import { Brain, Camera, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  CharacterMemory,
  CharacterProfile,
  ConversationThread,
  LanguageCode,
  UiLanguageCode,
} from '../types';
import { t } from '../core/i18n';
import { getLanguageConfig } from '../core/languages';
import { UiLangButton } from './UiLangButton';

interface CharacterListProps {
  uiLanguage: UiLanguageCode;
  onToggleUiLanguage: () => void;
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
  uiLanguage,
  onToggleUiLanguage,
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
          {t(uiLanguage, 'char_title')}
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <UiLangButton uiLanguage={uiLanguage} onToggle={onToggleUiLanguage} />
          <button
            className="btn btn-primary"
            style={{ padding: '7px 11px', fontSize: '0.82rem' }}
            onClick={onOpenCreateModal}
            type="button"
          >
            <Plus size={15} />
            {t(uiLanguage, 'char_custom')}
          </button>
        </div>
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
              <strong>{t(uiLanguage, 'char_demo_title')}</strong>
              <div className="hint" style={{ color: '#cbd5e1' }}>
                {t(uiLanguage, 'char_demo_desc')}
              </div>
            </div>
            <button className="btn btn-primary" onClick={onOpenSettings} type="button">
              {t(uiLanguage, 'char_go_settings')}
            </button>
          </div>
        )}

        <div className="pill-row">
          <button
            className={`pill ${filter === 'all' ? 'active' : ''}`}
            onClick={() => setFilter('all')}
            type="button"
          >
            {t(uiLanguage, 'all')} ({characters.length})
          </button>
          <button
            className={`pill ${filter === 'en' ? 'active' : ''}`}
            onClick={() => setFilter('en')}
            type="button"
          >
            🇺🇸 {t(uiLanguage, 'lang_en')}
          </button>
          <button
            className={`pill ${filter === 'ko' ? 'active' : ''}`}
            onClick={() => setFilter('ko')}
            type="button"
          >
            🇰🇷 {t(uiLanguage, 'lang_ko')}
          </button>
          <button
            className={`pill ${filter === 'zh' ? 'active' : ''}`}
            onClick={() => setFilter('zh')}
            type="button"
          >
            🇹🇼 {t(uiLanguage, 'lang_zh')}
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
