import { describe, expect, it } from 'vitest';
import { BUILTIN_CHARACTERS } from '../src/core/characters';
import { getLanguageConfig, tokenizeDialogue } from '../src/core/languages';
import {
  buildRoleplaySystemInstruction,
  createDemoReply,
  createDemoWordLookup,
  formatConversationPrompt,
  parseAiTurnPayload,
  parseWordLookupPayload,
} from '../src/core/prompts';
import {
  buildTimestampedBackupFilename,
  createBackupBundle,
  mergeBackupData,
  parseBackupBundle,
} from '../src/core/backup';
import { DEFAULT_SETTINGS } from '../src/types';

describe('Languages & Tokenizer', () => {
  it('tokenizes English sentences preserving contractions and punctuation', () => {
    const tokens = tokenizeDialogue("Hey there! It's a little chilly, isn't it?");
    const words = tokens.filter((t) => t.isWord).map((t) => t.cleanWord);
    expect(words).toEqual(['Hey', 'there', "It's", 'a', 'little', 'chilly', "isn't", 'it']);
    expect(tokens.map((t) => t.text).join('')).toBe("Hey there! It's a little chilly, isn't it?");
  });

  it('tokenizes Korean sentences preserving Hangul words and spacing', () => {
    const text = '안녕하세요! 오늘 날씨가 정말 좋네요.';
    const tokens = tokenizeDialogue(text);
    const words = tokens.filter((t) => t.isWord).map((t) => t.cleanWord);
    expect(words).toEqual(['안녕하세요', '오늘', '날씨가', '정말', '좋네요']);
    expect(tokens.map((t) => t.text).join('')).toBe(text);
  });

  it('returns accurate language feature flags', () => {
    expect(getLanguageConfig('en').supportsRomanization).toBe(false);
    expect(getLanguageConfig('ko').supportsRomanization).toBe(true);
    expect(getLanguageConfig('ko').supportsPoliteness).toBe(true);
  });
});

describe('Prompts & Structured Output Parsing', () => {
  it('includes Korean politeness guidance for Korean characters', () => {
    const minji = BUILTIN_CHARACTERS.find((c) => c.language === 'ko')!;
    const casualPrompt = buildRoleplaySystemInstruction(minji, 'beginner', 'casual');
    const politePrompt = buildRoleplaySystemInstruction(minji, 'intermediate', 'polite');

    expect(casualPrompt).toContain('반말');
    expect(politePrompt).toContain('해요체');
  });

  it('parses valid JSON and markdown-fenced JSON payloads', () => {
    const raw = '```json\n{"action":"微笑","dialogue":"Hello!","translation":"你好！","romanization":"","correction":{"hasError":false,"original":"Hi","corrected":"Hi","explanation":"很自然"},"suggestions":["How are you?","Nice to meet you."]}\n```';
    const parsed = parseAiTurnPayload(raw);
    expect(parsed.dialogue).toBe('Hello!');
    expect(parsed.action).toBe('微笑');
    expect(parsed.suggestions).toHaveLength(2);
    expect(parsed.correction?.hasError).toBe(false);
  });

  it('throws on malformed or incomplete AI payloads', () => {
    expect(() => parseAiTurnPayload('{"action":"微笑"}')).toThrow();
    expect(() => parseWordLookupPayload('{}', 'hello')).toThrow();
  });

  it('generates offline demo replies and word lookups for en and ko', () => {
    const enChar = BUILTIN_CHARACTERS.find((c) => c.language === 'en')!;
    const koChar = BUILTIN_CHARACTERS.find((c) => c.language === 'ko')!;

    const enReply = createDemoReply(enChar, 'Hi!');
    const koReply = createDemoReply(koChar, '안녕하세요');

    expect(enReply.suggestions.length).toBeGreaterThanOrEqual(2);
    expect(koReply.romanization).toBeTruthy();
    expect(createDemoWordLookup('coffee', 'en').word).toBe('coffee');
    expect(createDemoWordLookup('커피', 'ko').word).toBe('커피');
  });

  it('limits conversation history window when formatting prompts', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      role: (i % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      timestamp: i,
      text: `msg-${i}`,
    }));
    const prompt = formatConversationPrompt(many, 'latest-msg', 4);
    expect(prompt).not.toContain('msg-0');
    expect(prompt).toContain('msg-19');
    expect(prompt).toContain('latest-msg');
  });
});

describe('Non-Destructive Backup & Merge', () => {
  it('strips apiKey when creating backup bundles', () => {
    const bundle = createBackupBundle({
      settings: { ...DEFAULT_SETTINGS, apiKey: 'SECRET-KEY-123' },
      customCharacters: [],
      conversations: [],
      vocabulary: [],
    });

    const serialized = JSON.stringify(bundle);
    expect(serialized).not.toContain('SECRET-KEY-123');
    expect(parseBackupBundle(serialized).version).toBe(1);
    expect(buildTimestampedBackupFilename()).toMatch(/^amiko-backup-\d{8}-\d{6}\.json$/);
  });

  it('merges incoming backup non-destructively and deduplicates vocabulary in O(n)', () => {
    const current = {
      customCharacters: [],
      conversations: [
        { characterId: 'en-emma-cafe', updatedAt: 100, messages: [] },
      ],
      vocabulary: [
        {
          id: 'v1',
          word: 'Latte',
          language: 'en' as const,
          meaning: '拿鐵',
          createdAt: 100,
        },
      ],
    };

    const incoming = createBackupBundle({
      settings: DEFAULT_SETTINGS,
      customCharacters: [
        {
          ...BUILTIN_CHARACTERS[0],
          id: 'custom-1',
          isCustom: true,
        },
      ],
      conversations: [
        { characterId: 'en-emma-cafe', updatedAt: 200, messages: [] },
      ],
      vocabulary: [
        {
          id: 'v2',
          word: 'latte', // duplicate case-insensitive
          language: 'en',
          meaning: '拿鐵',
          createdAt: 150,
        },
        {
          id: 'v3',
          word: '아메리카노',
          language: 'ko',
          meaning: '美式咖啡',
          createdAt: 200,
        },
      ],
    });

    const merged = mergeBackupData(current, incoming);
    expect(merged.stats.addedCharacters).toBe(1);
    expect(merged.stats.updatedThreads).toBe(1);
    expect(merged.stats.addedVocab).toBe(1);
    expect(merged.vocabulary).toHaveLength(2);
    expect(merged.conversations[0].updatedAt).toBe(200);
  });
});
