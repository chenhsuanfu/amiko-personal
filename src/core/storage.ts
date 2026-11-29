import type {
  AppSettings,
  CharacterAvatarOverride,
  CharacterMemory,
  CharacterProfile,
  ConversationThread,
  VideoLesson,
  VocabItem,
} from '../types';
import { DEFAULT_SETTINGS } from '../types';

const DB_NAME = 'amiko_personal_db';
const DB_VERSION = 3;
const SETTINGS_KEY = 'amiko_settings_v1';

const STORES = {
  conversations: 'conversations',
  vocabulary: 'vocabulary',
  customCharacters: 'custom_characters',
  memories: 'character_memories',
  avatars: 'character_avatars',
  videoLessons: 'video_lessons',
} as const;

type StoreName = (typeof STORES)[keyof typeof STORES];

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.conversations)) {
        db.createObjectStore(STORES.conversations, { keyPath: 'characterId' });
      }
      if (!db.objectStoreNames.contains(STORES.vocabulary)) {
        db.createObjectStore(STORES.vocabulary, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.customCharacters)) {
        db.createObjectStore(STORES.customCharacters, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORES.memories)) {
        db.createObjectStore(STORES.memories, { keyPath: 'characterId' });
      }
      if (!db.objectStoreNames.contains(STORES.avatars)) {
        db.createObjectStore(STORES.avatars, { keyPath: 'characterId' });
      }
      if (!db.objectStoreNames.contains(STORES.videoLessons)) {
        db.createObjectStore(STORES.videoLessons, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function getAllFromStore<T>(storeName: StoreName): Promise<T[]> {
  try {
    const db = await openDb();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result as T[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

async function putInStore<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putManyInStore<T>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    for (const value of values) {
      store.put(value);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteFromStore(storeName: StoreName, key: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore quota errors in restricted browsing modes
  }
}

export async function loadAllConversations(): Promise<ConversationThread[]> {
  return getAllFromStore<ConversationThread>(STORES.conversations);
}

export async function saveConversation(thread: ConversationThread): Promise<void> {
  await putInStore(STORES.conversations, thread);
}

export async function saveConversationsBatch(threads: ConversationThread[]): Promise<void> {
  await putManyInStore(STORES.conversations, threads);
}

export async function deleteConversation(characterId: string): Promise<void> {
  await deleteFromStore(STORES.conversations, characterId);
}

export async function loadAllVocabulary(): Promise<VocabItem[]> {
  const items = await getAllFromStore<VocabItem>(STORES.vocabulary);
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveVocabItem(item: VocabItem): Promise<void> {
  await putInStore(STORES.vocabulary, item);
}

export async function saveVocabBatch(items: VocabItem[]): Promise<void> {
  await putManyInStore(STORES.vocabulary, items);
}

export async function deleteVocabItem(id: string): Promise<void> {
  await deleteFromStore(STORES.vocabulary, id);
}

export async function loadCustomCharacters(): Promise<CharacterProfile[]> {
  return getAllFromStore<CharacterProfile>(STORES.customCharacters);
}

export async function saveCustomCharacter(character: CharacterProfile): Promise<void> {
  await putInStore(STORES.customCharacters, { ...character, isCustom: true });
}

export async function saveCustomCharactersBatch(characters: CharacterProfile[]): Promise<void> {
  await putManyInStore(
    STORES.customCharacters,
    characters.map((c) => ({ ...c, isCustom: true }))
  );
}

export async function deleteCustomCharacter(id: string): Promise<void> {
  await deleteFromStore(STORES.customCharacters, id);
}

export async function loadAllMemories(): Promise<CharacterMemory[]> {
  return getAllFromStore<CharacterMemory>(STORES.memories);
}

export async function saveCharacterMemory(memory: CharacterMemory): Promise<void> {
  await putInStore(STORES.memories, memory);
}

export async function saveMemoriesBatch(memories: CharacterMemory[]): Promise<void> {
  await putManyInStore(STORES.memories, memories);
}

export async function loadAllAvatarOverrides(): Promise<CharacterAvatarOverride[]> {
  return getAllFromStore<CharacterAvatarOverride>(STORES.avatars);
}

export async function saveAvatarOverride(override: CharacterAvatarOverride): Promise<void> {
  await putInStore(STORES.avatars, override);
}

export async function saveAvatarOverridesBatch(overrides: CharacterAvatarOverride[]): Promise<void> {
  await putManyInStore(STORES.avatars, overrides);
}

export async function deleteAvatarOverride(characterId: string): Promise<void> {
  await deleteFromStore(STORES.avatars, characterId);
}

export async function loadAllVideoLessons(): Promise<VideoLesson[]> {
  const lessons = await getAllFromStore<VideoLesson>(STORES.videoLessons);
  return lessons.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveVideoLesson(lesson: VideoLesson): Promise<void> {
  await putInStore(STORES.videoLessons, lesson);
}

export async function saveVideoLessonsBatch(lessons: VideoLesson[]): Promise<void> {
  await putManyInStore(STORES.videoLessons, lessons);
}

export async function deleteVideoLesson(id: string): Promise<void> {
  await deleteFromStore(STORES.videoLessons, id);
}
