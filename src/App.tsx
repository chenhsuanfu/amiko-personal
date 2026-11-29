import { BookOpen, MessageCircle, Settings } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  CharacterProfile,
  ChatMessage,
  ConversationThread,
  VocabItem,
} from './types';
import { BUILTIN_CHARACTERS } from './core/characters';
import {
  buildTimestampedBackupFilename,
  createBackupBundle,
  mergeBackupData,
  parseBackupBundle,
} from './core/backup';
import {
  deleteConversation,
  deleteCustomCharacter,
  deleteVocabItem,
  loadAllConversations,
  loadAllVocabulary,
  loadCustomCharacters,
  loadSettings,
  saveConversation,
  saveConversationsBatch,
  saveCustomCharacter,
  saveCustomCharactersBatch,
  saveSettings,
  saveVocabBatch,
  saveVocabItem,
} from './core/storage';
import { CharacterList } from './components/CharacterList';
import { ChatView } from './components/ChatView';
import { CustomCharacterModal } from './components/CustomCharacterModal';
import { SettingsView } from './components/SettingsView';
import { VocabView } from './components/VocabView';

type Tab = 'characters' | 'vocab' | 'settings';

function createInitialMessages(char: CharacterProfile): ChatMessage[] {
  return [
    {
      id: `greeting-${char.id}`,
      role: 'assistant',
      timestamp: Date.now(),
      text: char.greetingDialogue,
      action: char.greetingAction,
      translation: char.greetingTranslation,
      romanization: char.greetingRomanization,
      suggestions:
        char.language === 'ko'
          ? ['안녕하세요! 반가워요.', '오늘 추천해 주실 게 있나요?', '천천히 이야기해 주세요.']
          : ['Hey! Nice to meet you.', "What would you recommend today?", "I'm excited to chat with you!"],
    },
  ];
}

export function App() {
  const [tab, setTab] = useState<Tab>('characters');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [customCharacters, setCustomCharacters] = useState<CharacterProfile[]>([]);
  const [conversations, setConversations] = useState<Map<string, ConversationThread>>(new Map());
  const [vocabulary, setVocabulary] = useState<VocabItem[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([loadCustomCharacters(), loadAllConversations(), loadAllVocabulary()])
      .then(([chars, threads, vocab]) => {
        if (!mounted) return;
        setCustomCharacters(chars);
        const map = new Map<string, ConversationThread>();
        for (const t of threads) {
          map.set(t.characterId, t);
        }
        setConversations(map);
        setVocabulary(vocab);
      })
      .catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, []);

  const allCharacters = useMemo(
    () => [...customCharacters, ...BUILTIN_CHARACTERS],
    [customCharacters]
  );

  const activeCharacter = useMemo(
    () => allCharacters.find((c) => c.id === activeCharacterId) ?? null,
    [allCharacters, activeCharacterId]
  );

  const handleUpdateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  };

  const handleSelectCharacter = (char: CharacterProfile) => {
    if (!conversations.has(char.id)) {
      const initial: ConversationThread = {
        characterId: char.id,
        updatedAt: Date.now(),
        messages: createInitialMessages(char),
      };
      setConversations((prev) => {
        const next = new Map(prev);
        next.set(char.id, initial);
        return next;
      });
      saveConversation(initial).catch(() => undefined);
    }
    setActiveCharacterId(char.id);
  };

  const handleUpdateMessages = (messages: ChatMessage[]) => {
    if (!activeCharacter) return;
    const thread: ConversationThread = {
      characterId: activeCharacter.id,
      updatedAt: Date.now(),
      messages,
    };
    setConversations((prev) => {
      const next = new Map(prev);
      next.set(activeCharacter.id, thread);
      return next;
    });
    saveConversation(thread).catch(() => undefined);
  };

  const handleResetChat = () => {
    if (!activeCharacter) return;
    const fresh: ConversationThread = {
      characterId: activeCharacter.id,
      updatedAt: Date.now(),
      messages: createInitialMessages(activeCharacter),
    };
    setConversations((prev) => {
      const next = new Map(prev);
      next.set(activeCharacter.id, fresh);
      return next;
    });
    deleteConversation(activeCharacter.id)
      .then(() => saveConversation(fresh))
      .catch(() => undefined);
    showToast('已重新開始對話');
  };

  const handleAddVocab = (item: VocabItem) => {
    setVocabulary((prev) => [item, ...prev]);
    saveVocabItem(item).catch(() => undefined);
  };

  const handleDeleteVocab = (id: string) => {
    setVocabulary((prev) => prev.filter((v) => v.id !== id));
    deleteVocabItem(id).catch(() => undefined);
  };

  const handleCreateCustomCharacter = (char: CharacterProfile) => {
    setCustomCharacters((prev) => [char, ...prev]);
    saveCustomCharacter(char).catch(() => undefined);
    showToast(`已建立角色「${char.name}」`);
  };

  const handleDeleteCustomCharacter = (id: string) => {
    if (!window.confirm('確定要刪除此自訂角色？')) return;
    setCustomCharacters((prev) => prev.filter((c) => c.id !== id));
    deleteCustomCharacter(id).catch(() => undefined);
    showToast('已刪除自訂角色');
  };

  const handleExportBackup = () => {
    const bundle = createBackupBundle({
      settings,
      customCharacters,
      conversations: Array.from(conversations.values()),
      vocabulary,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTimestampedBackupFilename();
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 JSON 備份檔');
  };

  const handleImportBackup = async (file: File) => {
    try {
      const text = await file.text();
      const incoming = parseBackupBundle(text);
      const merged = mergeBackupData(
        {
          customCharacters,
          conversations: Array.from(conversations.values()),
          vocabulary,
        },
        incoming
      );

      setCustomCharacters(merged.customCharacters);
      const nextMap = new Map<string, ConversationThread>();
      for (const t of merged.conversations) nextMap.set(t.characterId, t);
      setConversations(nextMap);
      setVocabulary(merged.vocabulary);
      handleUpdateSettings(incoming.settings);

      await Promise.all([
        saveCustomCharactersBatch(merged.customCharacters),
        saveConversationsBatch(merged.conversations),
        saveVocabBatch(merged.vocabulary),
      ]);

      showToast(
        `匯入完成：+${merged.stats.addedCharacters} 角色、${merged.stats.updatedThreads} 對話、+${merged.stats.addedVocab} 生字`
      );
    } catch (err) {
      showToast(err instanceof Error ? `匯入失敗：${err.message}` : '匯入備份檔失敗');
    }
  };

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      {activeCharacter ? (
        <ChatView
          character={activeCharacter}
          messages={conversations.get(activeCharacter.id)?.messages ?? createInitialMessages(activeCharacter)}
          settings={settings}
          vocabulary={vocabulary}
          onUpdateMessages={handleUpdateMessages}
          onUpdateSettings={handleUpdateSettings}
          onAddVocab={handleAddVocab}
          onResetChat={handleResetChat}
          onBack={() => setActiveCharacterId(null)}
          onToast={showToast}
        />
      ) : (
        <>
          {tab === 'characters' && (
            <CharacterList
              characters={allCharacters}
              conversations={conversations}
              hasApiKey={Boolean(settings.apiKey.trim())}
              onSelectCharacter={handleSelectCharacter}
              onOpenSettings={() => setTab('settings')}
              onOpenCreateModal={() => setShowCreateModal(true)}
              onDeleteCustomCharacter={handleDeleteCustomCharacter}
            />
          )}

          {tab === 'vocab' && (
            <VocabView
              vocabulary={vocabulary}
              speechRate={settings.speechRate}
              onDelete={handleDeleteVocab}
            />
          )}

          {tab === 'settings' && (
            <SettingsView
              settings={settings}
              onUpdate={handleUpdateSettings}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
            />
          )}

          <nav className="bottom-nav" aria-label="主導覽">
            <button
              className={`nav-btn ${tab === 'characters' ? 'active' : ''}`}
              onClick={() => setTab('characters')}
              type="button"
            >
              <MessageCircle size={20} />
              角色對話
            </button>
            <button
              className={`nav-btn ${tab === 'vocab' ? 'active' : ''}`}
              onClick={() => setTab('vocab')}
              type="button"
            >
              <BookOpen size={20} />
              生字本
            </button>
            <button
              className={`nav-btn ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
              type="button"
            >
              <Settings size={20} />
              設定
            </button>
          </nav>
        </>
      )}

      {showCreateModal && (
        <CustomCharacterModal
          onCreate={handleCreateCustomCharacter}
          onClose={() => setShowCreateModal(false)}
        />
      )}
    </div>
  );
}
