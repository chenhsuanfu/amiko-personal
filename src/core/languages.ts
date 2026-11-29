import type { LanguageCode, LanguageConfig } from '../types';

export const LANGUAGES: Record<LanguageCode, LanguageConfig> = {
  en: {
    code: 'en',
    label: '英文',
    nativeLabel: 'English',
    speechLang: 'en-US',
    supportsRomanization: false,
    supportsPoliteness: false,
    flag: '🇺🇸',
  },
  ko: {
    code: 'ko',
    label: '韓文',
    nativeLabel: '한국어',
    speechLang: 'ko-KR',
    supportsRomanization: true,
    supportsPoliteness: true,
    flag: '🇰🇷',
  },
};

export const LANGUAGE_LIST: LanguageConfig[] = Object.values(LANGUAGES);

export function getLanguageConfig(code: LanguageCode): LanguageConfig {
  return LANGUAGES[code] ?? LANGUAGES.en;
}

export interface TextToken {
  text: string;
  isWord: boolean;
  cleanWord: string;
}

/**
 * Splits a dialogue line into clickable word tokens and non-word punctuation/spaces
 * while preserving original spacing for both English and Korean.
 */
export function tokenizeDialogue(text: string): TextToken[] {
  const regex = /([A-Za-z]+(?:['’-][A-Za-z]+)*|[\uAC00-\uD7A3]+)/g;
  const tokens: TextToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(regex)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      tokens.push({
        text: text.slice(lastIndex, index),
        isWord: false,
        cleanWord: '',
      });
    }
    const word = match[0];
    tokens.push({
      text: word,
      isWord: true,
      cleanWord: word.trim(),
    });
    lastIndex = index + word.length;
  }

  if (lastIndex < text.length) {
    tokens.push({
      text: text.slice(lastIndex),
      isWord: false,
      cleanWord: '',
    });
  }

  return tokens;
}
