import type {
  AppSettings,
  BackupBundle,
  CharacterProfile,
  ConversationThread,
  VocabItem,
} from '../types';
import { DEFAULT_SETTINGS } from '../types';

export const BACKUP_SCHEMA_VERSION = 1;

export function createBackupBundle(params: {
  settings: AppSettings;
  customCharacters: CharacterProfile[];
  conversations: ConversationThread[];
  vocabulary: VocabItem[];
}): BackupBundle {
  const { apiKey: _strippedApiKey, ...safeSettings } = params.settings;
  return {
    version: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: safeSettings,
    customCharacters: params.customCharacters,
    conversations: params.conversations,
    vocabulary: params.vocabulary,
  };
}

export function parseBackupBundle(rawJson: string): BackupBundle {
  const parsed = JSON.parse(rawJson) as Partial<BackupBundle>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('備份檔案格式無效（非 JSON 物件）');
  }
  if (typeof parsed.version !== 'number' || parsed.version > BACKUP_SCHEMA_VERSION) {
    throw new Error(`不支援的備份版本：${String(parsed.version)}`);
  }

  const customCharacters = Array.isArray(parsed.customCharacters) ? parsed.customCharacters : [];
  const conversations = Array.isArray(parsed.conversations) ? parsed.conversations : [];
  const vocabulary = Array.isArray(parsed.vocabulary) ? parsed.vocabulary : [];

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
  };
}

/**
 * Non-destructive merge using hash maps/sets (O(n)) so existing records are preserved
 * and incoming newer records are cleanly integrated.
 */
export function mergeBackupData(
  current: {
    customCharacters: CharacterProfile[];
    conversations: ConversationThread[];
    vocabulary: VocabItem[];
  },
  incoming: BackupBundle
): {
  customCharacters: CharacterProfile[];
  conversations: ConversationThread[];
  vocabulary: VocabItem[];
  stats: { addedCharacters: number; updatedThreads: number; addedVocab: number };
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

  return {
    customCharacters: Array.from(charMap.values()),
    conversations: Array.from(threadMap.values()),
    vocabulary: mergedVocab.sort((a, b) => b.createdAt - a.createdAt),
    stats: { addedCharacters, updatedThreads, addedVocab },
  };
}

export function buildTimestampedBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours()
  )}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `amiko-backup-${stamp}.json`;
}
