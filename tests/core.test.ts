import { describe, expect, it } from 'vitest';
import { BUILTIN_CHARACTERS } from '../src/core/characters';
import { getLanguageConfig, tokenizeDialogue } from '../src/core/languages';
import {
  buildMemorySummaryPrompt,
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
import { getTtsCacheKey, pcm16Base64ToWavDataUrl } from '../src/core/gemini';
import { formatNextReviewLabel, getDueVocabItems, isVocabDue, rateVocabItem } from '../src/core/srs';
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

describe('Prompts, Memory & Structured Output Parsing', () => {
  it('includes Korean politeness guidance and long-term memory in system instruction', () => {
    const minji = BUILTIN_CHARACTERS.find((c) => c.language === 'ko')!;
    const casualPrompt = buildRoleplaySystemInstruction(minji, 'beginner', 'casual', '喜歡喝拿鐵');
    const politePrompt = buildRoleplaySystemInstruction(minji, 'intermediate', 'polite');

    expect(casualPrompt).toContain('반말');
    expect(casualPrompt).toContain('喜歡喝拿鐵');
    expect(politePrompt).toContain('해요체');
  });

  it('builds concise memory summary prompts', () => {
    const emma = BUILTIN_CHARACTERS[0];
    const prompt = buildMemorySummaryPrompt(emma, '• 喜歡美式咖啡', [
      { id: '1', role: 'user', timestamp: 1, text: 'I am planning a trip to Seattle.' },
    ]);
    expect(prompt).toContain('喜歡美式咖啡');
    expect(prompt).toContain('Seattle');
  });

  it('parses valid JSON and markdown-fenced JSON payloads', () => {
    const raw =
      '```json\n{"action":"微笑","dialogue":"Hello!","translation":"你好！","romanization":"","correction":{"hasError":false,"original":"Hi","corrected":"Hi","explanation":"很自然"},"suggestions":["How are you?","Nice to meet you."]}\n```';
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

describe('SRS SM-2 Spaced Repetition', () => {
  it('schedules intervals properly across again, good, and easy ratings', () => {
    const now = 1_700_000_000_000;
    const item = {
      id: 'v1',
      word: 'espresso',
      language: 'en' as const,
      meaning: '義式濃縮',
      createdAt: now,
    };

    expect(isVocabDue(item, now)).toBe(true);

    const afterGood1 = rateVocabItem(item, 'good', now);
    expect(afterGood1.intervalDays).toBe(1);
    expect(afterGood1.repetitions).toBe(1);
    expect(isVocabDue(afterGood1, now)).toBe(false);
    expect(formatNextReviewLabel(afterGood1, now)).toBe('明天複習');

    const afterGood2 = rateVocabItem(afterGood1, 'good', now + 86_400_000);
    expect(afterGood2.intervalDays).toBe(4);
    expect(afterGood2.repetitions).toBe(2);

    const afterAgain = rateVocabItem(afterGood2, 'again', now + 86_400_000 * 5);
    expect(afterAgain.repetitions).toBe(0);
    expect(afterAgain.intervalDays).toBe(0);

    const dueList = getDueVocabItems([item, afterGood1], now);
    expect(dueList.map((i) => i.id)).toEqual(['v1']);
  });
});

describe('TTS Audio Utilities', () => {
  it('wraps PCM16 base64 into a valid RIFF WAV data URL', () => {
    // 4 zero bytes (2 samples of 16-bit PCM)
    const wavUrl = pcm16Base64ToWavDataUrl('AAAAAA==', 24000);
    expect(wavUrl.startsWith('data:audio/wav;base64,')).toBe(true);
    const decoded = atob(wavUrl.replace('data:audio/wav;base64,', ''));
    expect(decoded.slice(0, 4)).toBe('RIFF');
    expect(decoded.slice(8, 12)).toBe('WAVE');
    expect(decoded.length).toBe(48);
  });

  it('produces deterministic TTS cache keys', () => {
    const k1 = getTtsCacheKey('gemini-3.8-flash-lite-tts', 'leda', 'ko', ' 안녕하세요 ');
    const k2 = getTtsCacheKey('gemini-3.8-flash-lite-tts', 'leda', 'ko', '안녕하세요');
    expect(k1).toBe(k2);
  });
});

describe('Non-Destructive Backup v1 & v2 Compatibility', () => {
  it('strips apiKey when creating v2 backup bundles and accepts v1 imports', () => {
    const bundle = createBackupBundle({
      settings: { ...DEFAULT_SETTINGS, apiKey: 'SECRET-KEY-123' },
      customCharacters: [],
      conversations: [],
      vocabulary: [],
      memories: [{ characterId: 'ko-minji-cafe', notes: '喜歡冰美式', updatedAt: 500 }],
      avatarOverrides: { 'ko-minji-cafe': 'data:image/jpeg;base64,abc' },
    });

    const serialized = JSON.stringify(bundle);
    expect(serialized).not.toContain('SECRET-KEY-123');
    expect(parseBackupBundle(serialized).version).toBe(4);
    expect(buildTimestampedBackupFilename()).toMatch(/^amiko-backup-\d{8}-\d{6}\.json$/);

    // Ensure v1 backup JSON still parses cleanly
    const v1Json = JSON.stringify({
      version: 1,
      exportedAt: '2026-11-29T00:00:00.000Z',
      settings: { model: 'gemini-3.5-flash-lite' },
      customCharacters: [],
      conversations: [],
      vocabulary: [],
    });
    const parsedV1 = parseBackupBundle(v1Json);
    expect(parsedV1.version).toBe(1);
    expect(parsedV1.memories).toEqual([]);
  });

  it('merges incoming v2 backup non-destructively in O(n)', () => {
    const current = {
      customCharacters: [],
      conversations: [{ characterId: 'en-emma-cafe', updatedAt: 100, messages: [] }],
      vocabulary: [
        {
          id: 'v1',
          word: 'Latte',
          language: 'en' as const,
          meaning: '拿鐵',
          createdAt: 100,
        },
      ],
      memories: [{ characterId: 'ko-minji-cafe', notes: '舊記憶', updatedAt: 100 }],
      avatarOverrides: {},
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
      conversations: [{ characterId: 'en-emma-cafe', updatedAt: 200, messages: [] }],
      vocabulary: [
        {
          id: 'v2',
          word: 'latte',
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
      memories: [{ characterId: 'ko-minji-cafe', notes: '新記憶', updatedAt: 300 }],
      avatarOverrides: { 'ko-minji-cafe': 'data:image/jpeg;base64,xyz' },
    });

    const merged = mergeBackupData(current, incoming);
    expect(merged.stats.addedCharacters).toBe(1);
    expect(merged.stats.updatedThreads).toBe(1);
    expect(merged.stats.addedVocab).toBe(1);
    expect(merged.stats.updatedMemories).toBe(1);
    expect(merged.stats.updatedAvatars).toBe(1);
    expect(merged.memories[0].notes).toBe('新記憶');
    expect(merged.avatarOverrides['ko-minji-cafe']).toBe('data:image/jpeg;base64,xyz');
  });
});

import {
  createDemoVideoLesson,
  extractYouTubeVideoId,
  formatSecondsToTimestamp,
  parseSrtOrTextTranscript,
  parseTimestampToSeconds,
  parseVideoTranscriptPayload,
} from '../src/core/youtube';

describe('V3 YouTube & SRT Transcript Parser', () => {
  it('extracts YouTube video IDs from watch, short, embed, and bare forms', () => {
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=9hE5-98ZeCg&t=12s')).toBe('9hE5-98ZeCg');
    expect(extractYouTubeVideoId('https://youtu.be/9hE5-98ZeCg')).toBe('9hE5-98ZeCg');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/9hE5-98ZeCg')).toBe('9hE5-98ZeCg');
    expect(extractYouTubeVideoId('9hE5-98ZeCg')).toBe('9hE5-98ZeCg');
    expect(extractYouTubeVideoId('https://example.com/not-youtube')).toBeNull();
  });

  it('converts timestamps between mm:ss, hh:mm:ss, and seconds', () => {
    expect(parseTimestampToSeconds('01:30')).toBe(90);
    expect(parseTimestampToSeconds('01:02:03,500')).toBe(3723.5);
    expect(formatSecondsToTimestamp(90)).toBe('01:30');
    expect(formatSecondsToTimestamp(3665)).toBe('1:01:05');
  });

  it('parses SRT blocks and plain text transcripts cleanly', () => {
    const srt = `1
00:00:01,000 --> 00:00:04,500
Hello everyone!

2
00:00:05,000 --> 00:00:08,000
Welcome back.`;

    const segs = parseSrtOrTextTranscript(srt);
    expect(segs).toHaveLength(2);
    expect(segs[0].startSec).toBe(1);
    expect(segs[0].endSec).toBe(4.5);
    expect(segs[1].text).toBe('Welcome back.');

    const plain = parseSrtOrTextTranscript('안녕하세요\n반갑습니다');
    expect(plain).toHaveLength(2);
    expect(plain[1].startSec).toBe(4);
  });

  it('parses structured video transcript JSON and creates demo lessons', () => {
    const raw =
      '```json\n{"title":"Cafe Vlog","lines":[{"startSec":10,"endSec":14,"text":"Second line","translation":"第二句"},{"startSec":2,"endSec":6,"text":"First line","translation":"第一句"}]}\n```';
    const parsed = parseVideoTranscriptPayload(raw);
    expect(parsed.title).toBe('Cafe Vlog');
    expect(parsed.lines[0].text).toBe('First line');
    expect(parsed.lines[1].text).toBe('Second line');

    const demoKo = createDemoVideoLesson('9hE5-98ZeCg', 'ko');
    expect(demoKo.lines.length).toBeGreaterThanOrEqual(3);
    expect(demoKo.lines[0].romanization).toBeTruthy();
  });

  it('supports v3 backups with videoLessons while staying compatible with v1/v2', () => {
    const demo = createDemoVideoLesson('9hE5-98ZeCg', 'en');
    const bundle = createBackupBundle({
      settings: DEFAULT_SETTINGS,
      customCharacters: [],
      conversations: [],
      vocabulary: [],
      videoLessons: [demo],
    });
    expect(bundle.version).toBe(4);

    const parsed = parseBackupBundle(JSON.stringify(bundle));
    const merged = mergeBackupData(
      { customCharacters: [], conversations: [], vocabulary: [], videoLessons: [] },
      parsed
    );
    expect(merged.stats.addedVideos).toBe(1);
    expect(merged.videoLessons).toHaveLength(1);
  });
});

import { normalizeVoiceName } from '../src/core/gemini';
import {
  buildPersonalizedTranslationPrompt,
  normalizeCorrectionEntry,
  parseTranslationPayload,
  selectRelevantCorrections,
  splitTextIntoParagraphs,
} from '../src/core/translate';

describe('V4 Native Language, Chinese Mode & Translation Memory', () => {
  it('supports Chinese learning mode with Pinyin flag and tokenization', () => {
    const zhConfig = getLanguageConfig('zh');
    expect(zhConfig.supportsRomanization).toBe(true);
    expect(zhConfig.speechLang).toBe('zh-TW');

    const tokens = tokenizeDialogue('黑糖珍珠鮮奶很好喝！');
    expect(tokens.some((t) => t.isWord)).toBe(true);
    expect(tokens.map((t) => t.text).join('')).toBe('黑糖珍珠鮮奶很好喝！');
  });

  it('switches nativeLanguage in roleplay prompt and normalizes voice names', () => {
    const zhChar = BUILTIN_CHARACTERS.find((c) => c.language === 'zh')!;
    const promptEn = buildRoleplaySystemInstruction(zhChar, 'beginner', 'polite', '', 'en');
    const promptJa = buildRoleplaySystemInstruction(zhChar, 'beginner', 'polite', '', 'ja');

    expect(promptEn).toContain('English');
    expect(promptEn).toContain('Hanyu Pinyin');
    expect(promptJa).toContain('Japanese (日本語)');
    expect(normalizeVoiceName('aoede', 'en')).toBe('Aoede');
    expect(normalizeVoiceName('PUCK', 'en')).toBe('Puck');
  });

  it('retrieves relevant personal translation corrections and builds personalized prompts', () => {
    const c1 = normalizeCorrectionEntry(
      {
        sourceText: 'Prompt engineering',
        aiTranslation: '提示工程',
        userCorrection: '提示詞工程',
        targetLanguage: 'zh-TW',
      },
      100
    );
    const c2 = normalizeCorrectionEntry(
      {
        sourceText: 'Weather forecast',
        aiTranslation: '氣象預報',
        userCorrection: '天氣預報',
        targetLanguage: 'zh-TW',
      },
      200
    );
    const cOtherLang = normalizeCorrectionEntry(
      {
        sourceText: 'Prompt engineering',
        aiTranslation: 'Prompt',
        userCorrection: 'プロンプト',
        targetLanguage: 'ja',
      },
      300
    );

    const picked = selectRelevantCorrections(
      'Good prompt engineering improves results.',
      'zh-TW',
      [c1, c2, cOtherLang],
      1
    );
    expect(picked).toHaveLength(1);
    expect(picked[0].userCorrection).toBe('提示詞工程');

    const paras = splitTextIntoParagraphs('First paragraph.\n\nSecond paragraph.');
    expect(paras).toEqual(['First paragraph.', 'Second paragraph.']);

    const prompt = buildPersonalizedTranslationPrompt({
      paragraphs: paras,
      targetLanguage: 'zh-TW',
      relevantCorrections: picked,
    });
    expect(prompt).toContain('提示詞工程');

    const parsed = parseTranslationPayload(
      '{"title":"Demo","paragraphs":[{"source":"First","translated":"第一段"}],"summary":"• 重點"}',
      ['First']
    );
    expect(parsed.paragraphs[0].translated).toBe('第一段');
    expect(parsed.summary).toBe('• 重點');
  });

  it('merges v4 translation corrections non-destructively in backup', () => {
    const corr = normalizeCorrectionEntry({
      sourceText: 'Agent',
      aiTranslation: '代理人',
      userCorrection: '智慧代理',
      targetLanguage: 'zh-TW',
    });
    const bundle = createBackupBundle({
      settings: DEFAULT_SETTINGS,
      customCharacters: [],
      conversations: [],
      vocabulary: [],
      translationCorrections: [corr],
    });
    const parsed = parseBackupBundle(JSON.stringify(bundle));
    const merged = mergeBackupData(
      {
        customCharacters: [],
        conversations: [],
        vocabulary: [],
        translationCorrections: [],
      },
      parsed
    );
    expect(merged.stats.addedCorrections).toBe(1);
    expect(merged.translationCorrections[0].userCorrection).toBe('智慧代理');
  });
});

import {
  buildVideoRecommendationPrompt,
  createDemoVideoRecommendations,
  parseVideoRecommendationsPayload,
} from '../src/core/youtube';

describe('V5 Video Recommendations & MM:SS Alignment', () => {
  it('parses native MM:SS start/end strings accurately in video transcript payload', () => {
    const raw = JSON.stringify({
      title: 'Seoul Supermarket',
      lines: [
        { start: '02:36', end: '02:41', text: '빵이 많아요.', translation: '麵包很多。' },
        { start: '00:12', end: '00:16', text: '안녕하세요.', translation: '你好。' },
      ],
    });
    const parsed = parseVideoTranscriptPayload(raw);
    expect(parsed.lines[0].startSec).toBe(12);
    expect(parsed.lines[1].startSec).toBe(156);
    expect(parsed.lines[1].endSec).toBe(161);
  });

  it('filters invalid URLs and deduplicates YouTube recommendations', () => {
    const raw = JSON.stringify({
      videos: [
        {
          url: 'https://youtu.be/9hE5-98ZeCg',
          title: 'Korean Vlog 1',
          channel: 'Seoul TV',
          reason: '語速適中',
          suggestedRange: '00:00-03:00',
        },
        {
          url: 'https://www.youtube.com/watch?v=9hE5-98ZeCg', // duplicate
          title: 'Duplicate',
          channel: 'Seoul TV',
          reason: 'dup',
        },
        {
          url: 'https://example.com/not-a-youtube-video', // invalid
          title: 'Invalid',
          channel: 'Bad',
          reason: 'bad',
        },
      ],
    });

    const recs = parseVideoRecommendationsPayload(raw, 'ko', 'intermediate');
    expect(recs).toHaveLength(1);
    expect(recs[0].videoId).toBe('9hE5-98ZeCg');
    expect(recs[0].url).toBe('https://www.youtube.com/watch?v=9hE5-98ZeCg');

    const prompt = buildVideoRecommendationPrompt({
      language: 'ko',
      difficulty: 'beginner',
      topic: '咖啡廳',
    });
    expect(prompt).toContain('Google Search');
    expect(prompt).toContain('咖啡廳');
    expect(createDemoVideoRecommendations('zh', 'beginner')).toHaveLength(1);
  });
});

import { I18N_DICT, nextUiLanguage, t } from '../src/core/i18n';

describe('V6 Trilingual UI i18n', () => {
  it('cycles zh-TW -> en -> ko -> zh-TW cleanly', () => {
    expect(nextUiLanguage('zh-TW')).toBe('en');
    expect(nextUiLanguage('en')).toBe('ko');
    expect(nextUiLanguage('ko')).toBe('zh-TW');
  });

  it('has 100% matching keys across zh-TW, en, and ko dictionaries', () => {
    const zhKeys = Object.keys(I18N_DICT['zh-TW']).sort();
    expect(Object.keys(I18N_DICT.en).sort()).toEqual(zhKeys);
    expect(Object.keys(I18N_DICT.ko).sort()).toEqual(zhKeys);
    expect(t('en', 'nav_chat')).toBe('Chat');
    expect(t('ko', 'nav_translate')).toBe('번역');
  });
});
