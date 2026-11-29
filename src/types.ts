export type LanguageCode = 'en' | 'ko';

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';

export type KoreanPoliteness = 'polite' | 'casual' | 'formal';

export interface LanguageConfig {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  speechLang: string;
  supportsRomanization: boolean;
  supportsPoliteness: boolean;
  flag: string;
}

export interface CharacterProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  accentColor: string;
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
}

export interface AppSettings {
  apiKey: string;
  model: string;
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

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  model: 'gemini-3.5-flash-lite',
  showTranslation: true,
  showRomanization: true,
  autoSpeak: false,
  speechRate: 0.95,
  difficulty: 'intermediate',
  koreanPoliteness: 'polite',
};
