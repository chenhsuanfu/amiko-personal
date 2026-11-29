import type {
  AppSettings,
  BackupBundle,
  CharacterMemory,
  CharacterProfile,
  ConversationThread,
  TranslationCorrection,
  TranslationRecord,
  VideoLesson,
  VocabItem,
} from '../types';
import { DEFAULT_SETTINGS } from '../types';

export const BACKUP_SCHEMA_VERSION = 4;

export function createBackupBundle(params: {
  settings: AppSettings;
  customCharacters: CharacterProfile[];
  conversations: ConversationThread[];
  vocabulary: VocabItem[];
  memories?: CharacterMemory[];
  avatarOverrides?: Record<string, string>;
  videoLessons?: VideoLesson[];
  translationCorrections?: TranslationCorrection[];
  translationHistory?: TranslationRecord[];
}): BackupBundle {
  const { apiKey: _strippedApiKey, ...safeSettings } = params.settings;
  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    customCharacters: params.customCharacters,
    conversations: params.conversations,
    vocabulary: params.vocabulary,
    memories: params.memories ?? [],
    avatarOverrides: params.avatarOverrides ?? {},
    videoLessons: params.videoLessons ?? [],
    translationCorrections: params.translationCorrections ?? [],
    translationHistory: (params.translationHistory ?? []).slice(0, 30),
  };
}

export function parseBackupBundle(rawJson: string): BackupBundle {
  const parsed = JSON.parse(rawJson) as Partial<BackupBundle>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('備份檔案格式無效（非 JSON 物件）');
  }
  if (typeof parsed.version !== 'number' || parsed.version < 1 || parsed.version > BACKUP_SCHEMA_VERSION) {
    throw new Error(`不支援的備份版本：${String(parsed.version)}`);
  }

  const customCharacters = Array.isArray(parsed.customCharacters) ? parsed.customCharacters : [];
  const conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
  const vocabulary = Array.isArray(parsed.vocabulary) ? parsed.vocabulary : [];
  const memories = Array.isArray(parsed.memories) ? parsed.memories : [];
  const avatarOverrides =
    parsed.avatarOverrides && typeof parsed.avatarOverrides === 'object'
      ? parsed.avatarOverrides
      : {};
  const videoLessons = Array.isArray(parsed.videoLessons) ? parsed.videoLessons : [];
  const translationCorrections = Array.isArray(parsed.translationCorrections)
    ? parsed.translationCorrections
    : [];
  const translationHistory = Array.isArray(parsed.translationHistory)
    ? parsed.translationHistory
    : [];

  const { apiKey: _defaultKey, ...defaultSafeSettings } = DEFAULT_SETTINGS;
  const mergedSettings = {
    ...defaultSafeSettings,
    ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
  };

  return {
    version: parsed.version,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    settings: mergedSettings,
    customCharacters,
    conversations,
    vocabulary,
    memories,
    avatarOverrides,
    videoLessons,
    translationCorrections,
    translationHistory,
  };
}

/**
 * Non-destructive merge using hash maps/sets (O(n)) compatible with v1–v4 backups.
 */
export function mergeBackupData(
  current: {
    customCharacters: CharacterProfile[];
    conversations: ConversationThread[];
    vocabulary: VocabItem[];
    memories?: CharacterMemory[];
    avatarOverrides?: Record<string, string>;
    videoLessons?: VideoLesson[];
    translationCorrections?: TranslationCorrection[];
    translationHistory?: TranslationRecord[];
  },
  incoming: BackupBundle
): {
  customCharacters: CharacterProfile[];
  conversations: ConversationThread[];
  vocabulary: VocabItem[];
  memories: CharacterMemory[];
  avatarOverrides: Record<string, string>;
  videoLessons: VideoLesson[];
  translationCorrections: TranslationCorrection[];
  translationHistory: TranslationRecord[];
  stats: {
    addedCharacters: number;
    updatedThreads: number;
    addedVocab: number;
    updatedMemories: number;
    updatedAvatars: number;
    addedVideos: number;
    addedCorrections: number;
  };
} {
  const charMap = new Map<string, CharacterProfile>();
  for (const c of current.customCharacters) charMap.set(c.id, c);
  let addedCharacters = 0;
  for (const c of incoming.customCharacters) {
    if (!charMap.has(c.id)) {
      charMap.set(c.id, { ...c, isCustom: true });
      addedCharacters += 1;
    }
  }

  const threadMap = new Map<string, ConversationThread>();
  for (const t of current.conversations) threadMap.set(t.characterId, t);
  let updatedThreads = 0;
  for (const t of incoming.conversations) {
    const existing = threadMap.get(t.characterId);
    if (!existing || t.updatedAt > existing.updatedAt) {
      threadMap.set(t.characterId, t);
      updatedThreads += 1;
    }
  }

  const vocabKeySet = new Set<string>(
    current.vocabulary.map((v) => `${v.language}:${v.word.toLowerCase()}`)
  );
  const mergedVocab = [...current.vocabulary];
  let addedVocab = 0;
  for (const v of incoming.vocabulary) {
    const key = `${v.language}:${v.word.toLowerCase()}`;
    if (!vocabKeySet.has(key)) {
      vocabKeySet.add(key);
      mergedVocab.push(v);
      addedVocab += 1;
    }
  }

  const memMap = new Map<string, CharacterMemory>();
  for (const m of current.memories ?? []) memMap.set(m.characterId, m);
  let updatedMemories = 0;
  for (const m of incoming.memories ?? []) {
    const existing = memMap.get(m.characterId);
    if (!existing || m.updatedAt > existing.updatedAt) {
      memMap.set(m.characterId, m);
      updatedMemories += 1;
    }
  }

  const mergedAvatars: Record<string, string> = { ...(current.avatarOverrides ?? {}) };
  let updatedAvatars = 0;
  for (const [charId, dataUrl] of Object.entries(incoming.avatarOverrides ?? {})) {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') && !mergedAvatars[charId]) {
      mergedAvatars[charId] = dataUrl;
      updatedAvatars += 1;
    }
  }

  const videoMap = new Map<string, VideoLesson>();
  for (const v of current.videoLessons ?? []) videoMap.set(v.id, v);
  let addedVideos = 0;
  for (const v of incoming.videoLessons ?? []) {
    const existing = videoMap.get(v.id);
    if (!existing || v.updatedAt > existing.updatedAt) {
      videoMap.set(v.id, v);
      addedVideos += 1;
    }
  }

  const corrMap = new Map<string, TranslationCorrection>();
  for (const c of current.translationCorrections ?? []) corrMap.set(c.id, c);
  let addedCorrections = 0;
  for (const c of incoming.translationCorrections ?? []) {
    const existing = corrMap.get(c.id);
    if (!existing || c.updatedAt > existing.updatedAt) {
      corrMap.set(c.id, c);
      addedCorrections += 1;
    }
  }

  const histMap = new Map<string, TranslationRecord>();
  for (const h of current.translationHistory ?? []) histMap.set(h.id, h);
  for (const h of incoming.translationHistory ?? []) {
    if (!histMap.has(h.id)) histMap.set(h.id, h);
  }

  return {
    customCharacters: Array.from(charMap.values()),
    conversations: Array.from(threadMap.values()),
    vocabulary: mergedVocab.sort((a, b) => b.createdAt - a.createdAt),
    memories: Array.from(memMap.values()),
    avatarOverrides: mergedAvatars,
    videoLessons: Array.from(videoMap.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    translationCorrections: Array.from(corrMap.values()).sort((a, b) => b.updatedAt - a.updatedAt),
    translationHistory: Array.from(histMap.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30),
    stats: {
      addedCharacters,
      updatedThreads,
      addedVocab,
      updatedMemories,
      updatedAvatars,
      addedVideos,
      addedCorrections,
    },
  };
}

export function buildTimestampedBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `amiko-backup-${stamp}.json`;
}
