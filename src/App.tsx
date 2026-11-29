import { BookOpen, Languages, MessageCircle, Settings, Youtube } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  AppSettings,
  CharacterMemory,
  CharacterProfile,
  ChatMessage,
  ConversationThread,
  SrsRating,
  TranslationCorrection,
  TranslationRecord,
  VideoLesson,
  VocabItem,
} from './types';
import { BUILTIN_CHARACTERS } from './core/characters';
import { UI_LANGUAGE_META, nextUiLanguage, t } from './core/i18n';
import {
  buildTimestampedBackupFilename,
  createBackupBundle,
  mergeBackupData,
  parseBackupBundle,
} from './core/backup';
import { compressAvatarFile } from './core/image';
import { rateVocabItem } from './core/srs';
import {
  deleteConversation,
  deleteCustomCharacter,
  deleteTranslationCorrection,
  deleteTranslationRecord,
  deleteVideoLesson,
  deleteVocabItem,
  loadAllAvatarOverrides,
  loadAllConversations,
  loadAllMemories,
  loadAllTranslationCorrections,
  loadAllVideoLessons,
  loadAllVocabulary,
  loadCustomCharacters,
  loadSettings,
  loadTranslationHistory,
  saveAvatarOverride,
  saveAvatarOverridesBatch,
  saveCharacterMemory,
  saveConversation,
  saveConversationsBatch,
  saveCustomCharacter,
  saveCustomCharactersBatch,
  saveMemoriesBatch,
  saveSettings,
  saveTranslationCorrection,
  saveTranslationCorrectionsBatch,
  saveTranslationHistoryBatch,
  saveTranslationRecord,
  saveVideoLesson,
  saveVideoLessonsBatch,
  saveVocabBatch,
  saveVocabItem,
} from './core/storage';
import { CharacterList } from './components/CharacterList';
import { ChatView } from './components/ChatView';
import { CustomCharacterModal } from './components/CustomCharacterModal';
import { SettingsView } from './components/SettingsView';
import { TranslateView } from './components/TranslateView';
import { VideoLessonView } from './components/VideoLessonView';
import { VideoLibraryView } from './components/VideoLibraryView';
import { VocabView } from './components/VocabView';

type Tab = 'characters' | 'videos' | 'translate' | 'vocab' | 'settings';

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
          : char.language === 'zh'
            ? ['你好！很高興認識你。', '請問今天有什麼推薦的嗎？', '可以說慢一點嗎？']
            : ['Hey! Nice to meet you.', 'What would you recommend today?', "I'm excited to chat with you!"],
    },
  ];
}

export function App() {
  const [tab, setTab] = useState<Tab>('characters');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [customCharacters, setCustomCharacters] = useState<CharacterProfile[]>([]);
  const [conversations, setConversations] = useState<Map<string, ConversationThread>>(new Map());
  const [vocabulary, setVocabulary] = useState<VocabItem[]>([]);
  const [memories, setMemories] = useState<Map<string, CharacterMemory>>(new Map());
  const [avatarOverrides, setAvatarOverrides] = useState<Record<string, string>>({});
  const [videoLessons, setVideoLessons] = useState<VideoLesson[]>([]);
  const [translationCorrections, setTranslationCorrections] = useState<TranslationCorrection[]>([]);
  const [translationHistory, setTranslationHistory] = useState<TranslationRecord[]>([]);
  const [activeCharacterId, setActiveCharacterId] = useState<string | null>(null);
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  useEffect(() => {
    let mounted = true;
    Promise.all([
      loadCustomCharacters(),
      loadAllConversations(),
      loadAllVocabulary(),
      loadAllMemories(),
      loadAllAvatarOverrides(),
      loadAllVideoLessons(),
      loadAllTranslationCorrections(),
      loadTranslationHistory(),
    ])
      .then(([chars, threads, vocab, mems, avatars, videos, corrs, trHistory]) => {
        if (!mounted) return;
        setCustomCharacters(chars);
        const threadMap = new Map<string, ConversationThread>();
        for (const t of threads) threadMap.set(t.characterId, t);
        setConversations(threadMap);
        setVocabulary(vocab);

        const memMap = new Map<string, CharacterMemory>();
        for (const m of mems) memMap.set(m.characterId, m);
        setMemories(memMap);

        const avatarRecord: Record<string, string> = {};
        for (const a of avatars) avatarRecord[a.characterId] = a.dataUrl;
        setAvatarOverrides(avatarRecord);

        setVideoLessons(videos);
        setTranslationCorrections(corrs);
        setTranslationHistory(trHistory);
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

  const activeVideoLesson = useMemo(
    () => videoLessons.find((v) => v.id === activeVideoId) ?? null,
    [videoLessons, activeVideoId]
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

  const handleUpdateMemory = (notes: string) => {
    if (!activeCharacter) return;
    const mem: CharacterMemory = {
      characterId: activeCharacter.id,
      notes,
      updatedAt: Date.now(),
    };
    setMemories((prev) => {
      const next = new Map(prev);
      next.set(activeCharacter.id, mem);
      return next;
    });
    saveCharacterMemory(mem).catch(() => undefined);
  };

  const handleUploadAvatar = async (characterId: string, file: File) => {
    try {
      const dataUrl = await compressAvatarFile(file);
      setAvatarOverrides((prev) => ({ ...prev, [characterId]: dataUrl }));
      await saveAvatarOverride({ characterId, dataUrl, updatedAt: Date.now() });
      showToast('已更新角色頭像');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '頭像上傳失敗');
    }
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

  const handleRateVocab = (item: VocabItem, rating: SrsRating) => {
    const updated = rateVocabItem(item, rating);
    setVocabulary((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    saveVocabItem(updated).catch(() => undefined);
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

  const handleCreateVideoLesson = (lesson: VideoLesson) => {
    setVideoLessons((prev) => [lesson, ...prev]);
    saveVideoLesson(lesson).catch(() => undefined);
  };

  const handleUpdateVideoLesson = (updated: VideoLesson) => {
    setVideoLessons((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
    saveVideoLesson(updated).catch(() => undefined);
  };

  const handleDeleteVideoLesson = (id: string) => {
    if (!window.confirm('確定要刪除此影片課程？')) return;
    setVideoLessons((prev) => prev.filter((v) => v.id !== id));
    deleteVideoLesson(id).catch(() => undefined);
    showToast('已刪除影片課程');
  };

  const handleSaveTranslationCorrection = (item: TranslationCorrection) => {
    setTranslationCorrections((prev) => {
      const rest = prev.filter((c) => c.id !== item.id);
      return [item, ...rest];
    });
    saveTranslationCorrection(item).catch(() => undefined);
  };

  const handleImportTranslationCorrections = (items: TranslationCorrection[]) => {
    setTranslationCorrections((prev) => {
      const map = new Map<string, TranslationCorrection>();
      for (const c of prev) map.set(c.id, c);
      for (const c of items) map.set(c.id, c);
      return Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
    });
    saveTranslationCorrectionsBatch(items).catch(() => undefined);
  };

  const handleDeleteTranslationCorrection = (id: string) => {
    setTranslationCorrections((prev) => prev.filter((c) => c.id !== id));
    deleteTranslationCorrection(id).catch(() => undefined);
  };

  const handleSaveTranslationRecord = (record: TranslationRecord) => {
    setTranslationHistory((prev) => {
      const rest = prev.filter((r) => r.id !== record.id);
      return [record, ...rest].slice(0, 30);
    });
    saveTranslationRecord(record).catch(() => undefined);
  };

  const handleDeleteTranslationRecord = (id: string) => {
    setTranslationHistory((prev) => prev.filter((r) => r.id !== id));
    deleteTranslationRecord(id).catch(() => undefined);
  };

  const handleExportBackup = () => {
    const bundle = createBackupBundle({
      settings,
      customCharacters,
      conversations: Array.from(conversations.values()),
      vocabulary,
      memories: Array.from(memories.values()),
      avatarOverrides,
      videoLessons,
      translationCorrections,
      translationHistory,
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildTimestampedBackupFilename();
    a.click();
    URL.revokeObjectURL(url);
    showToast('已匯出 JSON 備份檔（v4）');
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
          memories: Array.from(memories.values()),
          avatarOverrides,
          videoLessons,
          translationCorrections,
          translationHistory,
        },
        incoming
      );

      setCustomCharacters(merged.customCharacters);
      const nextThreadMap = new Map<string, ConversationThread>();
      for (const t of merged.conversations) nextThreadMap.set(t.characterId, t);
      setConversations(nextThreadMap);
      setVocabulary(merged.vocabulary);

      const nextMemMap = new Map<string, CharacterMemory>();
      for (const m of merged.memories) nextMemMap.set(m.characterId, m);
      setMemories(nextMemMap);
      setAvatarOverrides(merged.avatarOverrides);
      setVideoLessons(merged.videoLessons);
      setTranslationCorrections(merged.translationCorrections);
      setTranslationHistory(merged.translationHistory);
      handleUpdateSettings(incoming.settings);

      await Promise.all([
        saveCustomCharactersBatch(merged.customCharacters),
        saveConversationsBatch(merged.conversations),
        saveVocabBatch(merged.vocabulary),
        saveMemoriesBatch(merged.memories),
        saveAvatarOverridesBatch(
          Object.entries(merged.avatarOverrides).map(([characterId, dataUrl]) => ({
            characterId,
            dataUrl,
            updatedAt: Date.now(),
          }))
        ),
        saveVideoLessonsBatch(merged.videoLessons),
        saveTranslationCorrectionsBatch(merged.translationCorrections),
        saveTranslationHistoryBatch(merged.translationHistory),
      ]);

      showToast(
        `匯入完成：+${merged.stats.addedVocab} 生字、+${merged.stats.addedVideos} 影片、+${merged.stats.addedCorrections} 翻譯修正`
      );
    } catch (err) {
      showToast(err instanceof Error ? `匯入失敗：${err.message}` : '匯入備份檔失敗');
    }
  };

  const handleForceRefresh = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
    } catch {
      // Ignore cleanup errors and still reload
    }
    const url = new URL(window.location.href);
    url.searchParams.set('_refresh', String(Date.now()));
    window.location.replace(url.toString());
  };

  const handleToggleUiLanguage = () => {
    const next = nextUiLanguage(settings.uiLanguage);
    handleUpdateSettings({ uiLanguage: next });
    showToast(`UI: ${UI_LANGUAGE_META[next].fullLabel}`);
  };

  return (
    <div className="app-shell">
      {toast && <div className="toast">{toast}</div>}

      {activeCharacter ? (
        <ChatView
          character={activeCharacter}
          avatarSrc={avatarOverrides[activeCharacter.id] || activeCharacter.avatarImage}
          memoryNotes={memories.get(activeCharacter.id)?.notes ?? ''}
          messages={conversations.get(activeCharacter.id)?.messages ?? createInitialMessages(activeCharacter)}
          settings={settings}
          vocabulary={vocabulary}
          onUpdateMessages={handleUpdateMessages}
          onUpdateSettings={handleUpdateSettings}
          onUpdateMemory={handleUpdateMemory}
          onAddVocab={handleAddVocab}
          onResetChat={handleResetChat}
          onBack={() => setActiveCharacterId(null)}
          onToast={showToast}
        />
      ) : activeVideoLesson ? (
        <VideoLessonView
          lesson={activeVideoLesson}
          settings={settings}
          vocabulary={vocabulary}
          onUpdateSettings={handleUpdateSettings}
          onUpdateLesson={handleUpdateVideoLesson}
          onAddVocab={handleAddVocab}
          onBack={() => setActiveVideoId(null)}
          onToast={showToast}
        />
      ) : (
        <>
          {tab === 'characters' && (
            <CharacterList
              uiLanguage={settings.uiLanguage}
              onToggleUiLanguage={handleToggleUiLanguage}
              characters={allCharacters}
              conversations={conversations}
              memories={memories}
              avatarOverrides={avatarOverrides}
              hasApiKey={Boolean(settings.apiKey.trim())}
              onSelectCharacter={handleSelectCharacter}
              onUploadAvatar={handleUploadAvatar}
              onOpenSettings={() => setTab('settings')}
              onOpenCreateModal={() => setShowCreateModal(true)}
              onDeleteCustomCharacter={handleDeleteCustomCharacter}
            />
          )}

          {tab === 'videos' && (
            <VideoLibraryView
              lessons={videoLessons}
              settings={settings}
              onToggleUiLanguage={handleToggleUiLanguage}
              onCreateLesson={handleCreateVideoLesson}
              onSelectLesson={(lesson) => setActiveVideoId(lesson.id)}
              onDeleteLesson={handleDeleteVideoLesson}
              onToast={showToast}
            />
          )}

          {tab === 'translate' && (
            <TranslateView
              settings={settings}
              onToggleUiLanguage={handleToggleUiLanguage}
              corrections={translationCorrections}
              history={translationHistory}
              onSaveCorrection={handleSaveTranslationCorrection}
              onImportCorrections={handleImportTranslationCorrections}
              onDeleteCorrection={handleDeleteTranslationCorrection}
              onSaveRecord={handleSaveTranslationRecord}
              onDeleteRecord={handleDeleteTranslationRecord}
              onToast={showToast}
            />
          )}

          {tab === 'vocab' && (
            <VocabView
              vocabulary={vocabulary}
              settings={settings}
              onToggleUiLanguage={handleToggleUiLanguage}
              onRateVocab={handleRateVocab}
              onDelete={handleDeleteVocab}
              onToast={showToast}
            />
          )}

          {tab === 'settings' && (
            <SettingsView
              settings={settings}
              onToggleUiLanguage={handleToggleUiLanguage}
              onUpdate={handleUpdateSettings}
              onExportBackup={handleExportBackup}
              onImportBackup={handleImportBackup}
              onForceRefresh={() => {
                void handleForceRefresh();
              }}
            />
          )}

          <nav className="bottom-nav" aria-label="主導覽">
            <button
              className={`nav-btn ${tab === 'characters' ? 'active' : ''}`}
              onClick={() => setTab('characters')}
              type="button"
            >
              <MessageCircle size={18} />
              {t(settings.uiLanguage, 'nav_chat')}
            </button>
            <button
              className={`nav-btn ${tab === 'videos' ? 'active' : ''}`}
              onClick={() => setTab('videos')}
              type="button"
            >
              <Youtube size={18} />
              {t(settings.uiLanguage, 'nav_video')}
            </button>
            <button
              className={`nav-btn ${tab === 'translate' ? 'active' : ''}`}
              onClick={() => setTab('translate')}
              type="button"
            >
              <Languages size={18} />
              {t(settings.uiLanguage, 'nav_translate')}
            </button>
            <button
              className={`nav-btn ${tab === 'vocab' ? 'active' : ''}`}
              onClick={() => setTab('vocab')}
              type="button"
            >
              <BookOpen size={18} />
              {t(settings.uiLanguage, 'nav_vocab')}
            </button>
            <button
              className={`nav-btn ${tab === 'settings' ? 'active' : ''}`}
              onClick={() => setTab('settings')}
              type="button"
            >
              <Settings size={18} />
              {t(settings.uiLanguage, 'nav_settings')}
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
