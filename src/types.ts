export type LanguageCode = 'en' | 'ko' | 'zh';

export type NativeLanguageCode = 'zh-TW' | 'en' | 'ko' | 'ja';

export type UiLanguageCode = 'zh-TW' | 'en' | 'ko';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type KoreanPoliteness = 'polite' | 'casual' | 'formal';

export type TtsEngine = 'gemini' | 'browser';

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export interface LanguageConfig {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLang: string;
  supportsRomanization: boolean;
  romanizationLabel: string;
  supportsPoliteness: boolean;
  flag: string;
}

export interface NativeLanguageOption {
  code: NativeLanguageCode;
  label: string;
  promptName: string;
  flag: string;
}

export const NATIVE_LANGUAGES: NativeLanguageOption[] = [
  { code: 'zh-TW', label: '繁體中文', promptName: 'Traditional Chinese (繁體中文)', flag: '🇹🇼' },
  { code: 'en', label: 'English', promptName: 'English', flag: '🇺🇸' },
  { code: 'ko', label: '한국어', promptName: 'Korean (한국어)', flag: '🇰🇷' },
  { code: 'ja', label: '日本語', promptName: 'Japanese (日本語)', flag: '🇯🇵' },
];

export const GEMINI_VOICE_OPTIONS = [
  { id: 'Aoede', label: 'Aoede（明亮女聲）' },
  { id: 'Kore', label: 'Kore（知性女聲）' },
  { id: 'Leda', label: 'Leda（溫柔女聲）' },
  { id: 'Zephyr', label: 'Zephyr（活潑中性）' },
  { id: 'Puck', label: 'Puck（親切男聲）' },
  { id: 'Fenrir', label: 'Fenrir（沉穩男聲）' },
] as const;

export function getNativeLanguageOption(code: NativeLanguageCode): NativeLanguageOption {
  return NATIVE_LANGUAGES.find((n) => n.code === code) ?? NATIVE_LANGUAGES[0];
}

export interface CharacterProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  avatarImage?: string;
  accentColor: string;
  voiceName?: string;
  language: LanguageCode;
  scenario: string;
  roleTitle: string;
  personality: string;
  greetingAction: string;
  greetingDialogue: string;
  greetingTranslation: string;
  greetingRomanization?: string;
  defaultDifficulty: DifficultyLevel;
  defaultPoliteness?: KoreanPoliteness;
  isCustom?: boolean;
}

export interface CharacterMemory {
  characterId: string;
  notes: string;
  updatedAt: number;
}

export interface CharacterAvatarOverride {
  characterId: string;
  dataUrl: string;
  updatedAt: number;
}

export interface CorrectionFeedback {
  hasError: boolean;
  original: string;
  corrected: string;
  explanation: string;
  naturalAlternative?: string;
}

export interface AiTurnPayload {
  action: string;
  dialogue: string;
  translation: string;
  romanization?: string;
  correction?: CorrectionFeedback | null;
  suggestions: string[];
}

export interface WordLookupResult {
  word: string;
  meaning: string;
  pronunciation: string;
  partOfSpeech: string;
  example: string;
  exampleTranslation: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  timestamp: number;
  text: string;
  action?: string;
  translation?: string;
  romanization?: string;
  correction?: CorrectionFeedback | null;
  suggestions?: string[];
}

export interface ConversationThread {
  characterId: string;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface VocabItem {
  id: string;
  word: string;
  language: LanguageCode;
  meaning: string;
  pronunciation?: string;
  partOfSpeech?: string;
  example?: string;
  exampleTranslation?: string;
  characterId?: string;
  createdAt: number;
  // V2 SRS spaced repetition fields
  intervalDays?: number;
  easeFactor?: number;
  repetitions?: number;
  nextReviewAt?: number;
  lastReviewedAt?: number;
}

export interface TranscriptLine {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  translation: string;
  romanization?: string;
  note?: string;
}

export interface VideoLesson {
  id: string;
  videoId: string;
  url: string;
  title: string;
  language: LanguageCode;
  startRange?: string;
  endRange?: string;
  timeOffsetSec?: number;
  sourceMode: 'youtube' | 'transcript';
  lines: TranscriptLine[];
  createdAt: number;
  updatedAt: number;
}

export interface RecommendedVideo {
  videoId: string;
  url: string;
  title: string;
  channel: string;
  reason: string;
  suggestedRange?: string;
  language: LanguageCode;
  difficulty: DifficultyLevel;
}

export interface TranslationParagraph {
  id: string;
  source: string;
  translated: string;
  edited?: boolean;
}

export interface TranslationCorrection {
  id: string;
  sourceText: string;
  aiTranslation: string;
  userCorrection: string;
  targetLanguage: NativeLanguageCode;
  note?: string;
  updatedAt: number;
}

export interface TranslationRecord {
  id: string;
  title: string;
  targetLanguage: NativeLanguageCode;
  paragraphs: TranslationParagraph[];
  summary: string;
  usedCorrectionsCount: number;
  createdAt: number;
}

export interface AppSettings {
  apiKey: string;
  model: string;
  uiLanguage: UiLanguageCode;
  nativeLanguage: NativeLanguageCode;
  ttsEngine: TtsEngine;
  ttsModel: string;
  showTranslation: boolean;
  showRomanization: boolean;
  autoSpeak: boolean;
  speechRate: number;
  difficulty: DifficultyLevel;
  koreanPoliteness: KoreanPoliteness;
}

export interface BackupBundle {
  version: number;
  exportedAt: string;
  settings: Omit<AppSettings, 'apiKey'>;
  customCharacters: CharacterProfile[];
  conversations: ConversationThread[];
  vocabulary: VocabItem[];
  memories?: CharacterMemory[];
  avatarOverrides?: Record<string, string>;
  videoLessons?: VideoLesson[];
  translationCorrections?: TranslationCorrection[];
  translationHistory?: TranslationRecord[];
}

export const RECOMMENDED_MODELS = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite（最省額度・極速）',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen（均衡自然・推薦）',
  },
  {
    id: 'gemini-4-argon',
    label: 'Gemini 4 Argon（高階對話・細膩糾錯）',
  },
] as const;

export const RECOMMENDED_TTS_MODELS = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash-Lite TTS（高速省額度・推薦）',
  },
  {
    id: 'gemini-3.8-flash-tts',
    label: 'Gemini 3.8 Flash TTS（極致情感表現）',
  },
] as const;

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  uiLanguage: 'zh-TW',
  nativeLanguage: 'zh-TW',
  ttsEngine: 'gemini',
  ttsModel: 'gemini-3.8-flash-lite-tts',
  showTranslation: true,
  showRomanization: true,
  autoSpeak: false,
  speechRate: 0.95,
  difficulty: 'intermediate',
  koreanPoliteness: 'polite',
};
