import { GoogleGenAI } from '@google/genai';
import type {
  AiTurnPayload,
  CharacterProfile,
  ChatMessage,
  DifficultyLevel,
  KoreanPoliteness,
  LanguageCode,
  NativeLanguageCode,
  RecommendedVideo,
  TranscriptLine,
  TranslationCorrection,
  TranslationParagraph,
  WordLookupResult,
} from '../types';
import { getLanguageConfig } from './languages';
import {
  ROLEPLAY_RESPONSE_SCHEMA,
  WORD_LOOKUP_SCHEMA,
  buildMemorySummaryPrompt,
  buildRoleplaySystemInstruction,
  buildWordLookupPrompt,
  createDemoMemorySummary,
  createDemoReply,
  createDemoWordLookup,
  formatConversationPrompt,
  parseAiTurnPayload,
  parseWordLookupPayload,
} from './prompts';
import {
  TRANSLATION_RESPONSE_SCHEMA,
  buildPersonalizedTranslationPrompt,
  createDemoTranslationResult,
  parseTranslationPayload,
  selectRelevantCorrections,
  splitTextIntoParagraphs,
} from './translate';
import {
  VIDEO_TRANSCRIPT_SCHEMA,
  buildManualTranscriptPrompt,
  buildVideoRecommendationPrompt,
  buildYouTubeTranscriptPrompt,
  createDemoVideoRecommendations,
  extractYouTubeVideoId,
  normalizeYouTubeUrl,
  parseSrtOrTextTranscript,
  parseVideoRecommendationsPayload,
  parseVideoTranscriptPayload,
} from './youtube';

export interface RoleplayRequestOptions {
  apiKey: string;
  model: string;
  character: CharacterProfile;
  history: ChatMessage[];
  userMessage: string;
  difficulty: DifficultyLevel;
  koreanPoliteness: KoreanPoliteness;
  memoryNotes?: string;
  nativeLanguage?: NativeLanguageCode;
}

export async function requestRoleplayTurn(options: RoleplayRequestOptions): Promise<AiTurnPayload> {
  const {
    apiKey,
    model,
    character,
    history,
    userMessage,
    difficulty,
    koreanPoliteness,
    memoryNotes,
    nativeLanguage = 'zh-TW',
  } = options;

  if (!apiKey.trim()) {
    return createDemoReply(character, userMessage);
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const systemInstruction = buildRoleplaySystemInstruction(
    character,
    difficulty,
    koreanPoliteness,
    memoryNotes,
    nativeLanguage
  );
  const prompt = formatConversationPrompt(history, userMessage);

  const interaction = await ai.interactions.create({
    model,
    system_instruction: systemInstruction,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: ROLEPLAY_RESPONSE_SCHEMA,
    },
  });

  const text = interaction.output_text;
  if (!text) {
    throw new Error('Gemini 沒有回傳文字內容，請稍後重試。');
  }

  return parseAiTurnPayload(text);
}

export async function lookupWordWithGemini(params: {
  apiKey: string;
  model: string;
  word: string;
  contextSentence: string;
  language: LanguageCode;
  nativeLanguage?: NativeLanguageCode;
}): Promise<WordLookupResult> {
  const { apiKey, model, word, contextSentence, language, nativeLanguage = 'zh-TW' } = params;

  if (!apiKey.trim()) {
    return createDemoWordLookup(word, language);
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const prompt = buildWordLookupPrompt(word, contextSentence, language, nativeLanguage);

  const interaction = await ai.interactions.create({
    model,
    system_instruction:
      'You are a concise bilingual dictionary assistant for language learners. Output strictly valid JSON.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: WORD_LOOKUP_SCHEMA,
    },
  });

  const text = interaction.output_text;
  if (!text) {
    throw new Error('查詢單字時未收到回應，請重試。');
  }

  return parseWordLookupPayload(text, word);
}

export async function summarizeCharacterMemory(params: {
  apiKey: string;
  model: string;
  character: CharacterProfile;
  existingNotes: string;
  messages: ChatMessage[];
  nativeLanguage?: NativeLanguageCode;
}): Promise<string> {
  const { apiKey, model, character, existingNotes, messages, nativeLanguage = 'zh-TW' } = params;

  if (!apiKey.trim()) {
    return createDemoMemorySummary(character, existingNotes, messages);
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const prompt = buildMemorySummaryPrompt(character, existingNotes, messages, nativeLanguage);

  const interaction = await ai.interactions.create({
    model,
    system_instruction: 'You maintain concise, accurate memory notes for a language learning partner.',
    input: prompt,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('無法產生記憶摘要，請稍後重試。');
  }
  return text;
}

// In-memory TTS cache & locked working TTS model for consistent character voice
const ttsAudioCache = new Map<string, string>();
const MAX_TTS_CACHE_ITEMS = 40;
let lockedTtsModel: string | null = null;

export function clearTtsCache(): void {
  ttsAudioCache.clear();
  lockedTtsModel = null;
}

export function normalizeVoiceName(voiceName?: string, language: LanguageCode = 'en'): string {
  const fallback = language === 'ko' ? 'Leda' : language === 'zh' ? 'Aoede' : 'Aoede';
  const raw = (voiceName || fallback).trim();
  if (!raw) return fallback;
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

export function getTtsCacheKey(
  ttsModel: string,
  voiceName: string,
  language: LanguageCode,
  text: string
): string {
  return `${ttsModel}|${voiceName}|${language}|${text.trim()}`;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Wraps raw 16-bit PCM (audio/l16) in a standard 44-byte RIFF WAV header
 * so iOS Safari and Android Chrome can play it natively in HTMLAudioElement.
 */
export function pcm16Base64ToWavDataUrl(base64Pcm: string, sampleRate = 24000): string {
  const pcmBytes = base64ToUint8Array(base64Pcm);
  const wav = new Uint8Array(44 + pcmBytes.length);
  const view = new DataView(wav.buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  wav.set(pcmBytes, 44);

  return `data:audio/wav;base64,${uint8ArrayToBase64(wav)}`;
}

export async function synthesizeSpeechWithGemini(params: {
  apiKey: string;
  ttsModel: string;
  text: string;
  language: LanguageCode;
  voiceName?: string;
}): Promise<string> {
  const { apiKey, ttsModel, text, language } = params;
  const voiceName = normalizeVoiceName(params.voiceName, language);
  const effectiveModel = lockedTtsModel ?? ttsModel;
  const cacheKey = getTtsCacheKey(effectiveModel, voiceName, language, text);

  const cached = ttsAudioCache.get(cacheKey);
  if (cached) return cached;

  if (!apiKey.trim()) {
    throw new Error('未設定 Gemini API Key，無法使用 Gemini 語音');
  }

  const langConfig = getLanguageConfig(language);
  const aiBeta = new GoogleGenAI({ apiKey: apiKey.trim(), apiVersion: 'v1beta' });

  const candidateModels = Array.from(
    new Set([effectiveModel, ttsModel, 'gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'])
  );

  let audio: { data?: string; mime_type?: string } | null = null;
  let usedModel = effectiveModel;
  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      const interaction = await aiBeta.interactions.create({
        model: candidate,
        input: text.trim(),
        store: false,
        response_modalities: ['audio'],
        generation_config: {
          speech_config: [{ voice: voiceName, language: langConfig.speechLang }],
        },
      });
      if (interaction.output_audio?.data) {
        audio = interaction.output_audio;
        usedModel = candidate;
        lockedTtsModel = candidate;
        break;
      }
    } catch (err) {
      lastError = err;
    }
  }

  if (!audio?.data) {
    const rawMsg = lastError instanceof Error ? lastError.message : '';
    if (rawMsg.includes('not found') || rawMsg.includes('404')) {
      throw new Error('此 API Key 尚未開放 Gemini 雲端語音模型');
    }
    throw new Error('Gemini 雲端語音暫時無法連線');
  }

  const mime = (audio.mime_type || 'audio/wav').toLowerCase();
  const dataUrl =
    mime.includes('l16') || mime.includes('pcm')
      ? pcm16Base64ToWavDataUrl(audio.data, 24000)
      : `data:${audio.mime_type || 'audio/wav'};base64,${audio.data}`;

  const finalKey = getTtsCacheKey(usedModel, voiceName, language, text);
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(finalKey, dataUrl);

  return dataUrl;
}

export async function transcribeYouTubeWithGemini(params: {
  apiKey: string;
  model: string;
  url: string;
  language: LanguageCode;
  startRange?: string;
  endRange?: string;
  nativeLanguage?: NativeLanguageCode;
}): Promise<{ title: string; videoId: string; url: string; lines: TranscriptLine[] }> {
  const videoId = extractYouTubeVideoId(params.url);
  if (!videoId) {
    throw new Error('請輸入有效的 YouTube 影片網址（支援 youtube.com / youtu.be / shorts）');
  }
  const canonicalUrl = normalizeYouTubeUrl(videoId);

  if (!params.apiKey.trim()) {
    throw new Error('未設定 Gemini API Key');
  }

  // YouTube video input requires v1beta; prefer gemini-4-hydrogen for tighter MM:SS audio alignment,
  // with automatic fallback to user's selected model / gemini-3.5-flash-lite on 503/429 spikes
  const aiBeta = new GoogleGenAI({ apiKey: params.apiKey.trim(), apiVersion: 'v1beta' });
  const preferredModel = params.model.startsWith('gemini-4-') ? params.model : 'gemini-4-hydrogen';
  const candidateModels = Array.from(
    new Set([preferredModel, params.model, 'gemini-3.5-flash-lite'])
  );
  const prompt = buildYouTubeTranscriptPrompt(
    params.language,
    params.startRange,
    params.endRange,
    params.nativeLanguage ?? 'zh-TW'
  );

  let text: string | null | undefined = null;
  let lastError: unknown = null;

  for (const candidate of candidateModels) {
    try {
      const interaction = await aiBeta.interactions.create({
        model: candidate,
        input: [
          { type: 'text', text: prompt },
          { type: 'video', uri: canonicalUrl },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: VIDEO_TRANSCRIPT_SCHEMA,
        },
      });
      if (interaction.output_text) {
        text = interaction.output_text;
        break;
      }
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('503') && !msg.includes('429') && !msg.toLowerCase().includes('high demand')) {
        throw err;
      }
    }
  }

  if (!text) {
    const rawMsg = lastError instanceof Error ? lastError.message : '';
    if (rawMsg.includes('503') || rawMsg.toLowerCase().includes('high demand')) {
      throw new Error('Gemini 伺服器目前暫時尖峰忙碌（503），請過 10 秒再按一次即可。');
    }
    throw new Error('Gemini 未回傳字幕內容，請確認該 YouTube 影片為公開且可存取。');
  }

  const parsed = parseVideoTranscriptPayload(text);
  return {
    title: parsed.title,
    videoId,
    url: canonicalUrl,
    lines: parsed.lines,
  };
}

export async function translateTranscriptWithGemini(params: {
  apiKey: string;
  model: string;
  rawTranscript: string;
  language: LanguageCode;
  nativeLanguage?: NativeLanguageCode;
}): Promise<{ title: string; lines: TranscriptLine[] }> {
  const segments = parseSrtOrTextTranscript(params.rawTranscript);
  if (segments.length === 0) {
    throw new Error('請貼上至少一句字幕或 SRT 內容');
  }
  if (!params.apiKey.trim()) {
    throw new Error('未設定 Gemini API Key');
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const prompt = buildManualTranscriptPrompt(
    params.language,
    segments,
    params.nativeLanguage ?? 'zh-TW'
  );

  const interaction = await ai.interactions.create({
    model: params.model,
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: VIDEO_TRANSCRIPT_SCHEMA,
    },
  });

  const text = interaction.output_text;
  if (!text) {
    throw new Error('字幕翻譯未收到回應，請稍後重試。');
  }

  return parseVideoTranscriptPayload(text);
}

export async function translateTextWithMemory(params: {
  apiKey: string;
  model: string;
  rawText: string;
  targetLanguage: NativeLanguageCode;
  allCorrections: TranslationCorrection[];
}): Promise<{
  title: string;
  paragraphs: TranslationParagraph[];
  summary: string;
  usedCorrectionsCount: number;
}> {
  const paragraphs = splitTextIntoParagraphs(params.rawText);
  if (paragraphs.length === 0) {
    throw new Error('請輸入或上傳要翻譯的文字內容');
  }

  const relevant = selectRelevantCorrections(
    params.rawText,
    params.targetLanguage,
    params.allCorrections
  );

  if (!params.apiKey.trim()) {
    const demo = createDemoTranslationResult(paragraphs, params.targetLanguage, relevant.length);
    return { ...demo, usedCorrectionsCount: relevant.length };
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const prompt = buildPersonalizedTranslationPrompt({
    paragraphs,
    targetLanguage: params.targetLanguage,
    relevantCorrections: relevant,
  });

  const interaction = await ai.interactions.create({
    model: params.model,
    system_instruction:
      'You are an accurate, style-consistent personal translator who strictly respects user translation memory preferences.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: TRANSLATION_RESPONSE_SCHEMA,
    },
  });

  const text = interaction.output_text;
  if (!text) {
    throw new Error('翻譯未收到回應，請稍後重試。');
  }

  const parsed = parseTranslationPayload(text, paragraphs);
  return { ...parsed, usedCorrectionsCount: relevant.length };
}

export async function recommendYouTubeVideosWithGemini(params: {
  apiKey: string;
  model: string;
  language: LanguageCode;
  difficulty: DifficultyLevel;
  topic?: string;
  nativeLanguage?: NativeLanguageCode;
}): Promise<RecommendedVideo[]> {
  if (!params.apiKey.trim()) {
    return createDemoVideoRecommendations(params.language, params.difficulty);
  }

  const ai = new GoogleGenAI({ apiKey: params.apiKey.trim() });
  const prompt = buildVideoRecommendationPrompt({
    language: params.language,
    difficulty: params.difficulty,
    topic: params.topic,
    nativeLanguage: params.nativeLanguage,
  });

  try {
    const interaction = await ai.interactions.create({
      model: params.model,
      input: prompt,
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const text = interaction.output_text;
    if (text) {
      return parseVideoRecommendationsPayload(text, params.language, params.difficulty);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
      throw new Error(
        'Gemini 免費版「聯網搜尋」額度已達上限（429），請使用下方「直接開啟 YouTube 搜尋」挑片後貼上連結，或稍候再試。'
      );
    }
    throw err;
  }

  throw new Error('推薦影片未收到回應，請稍後重試。');
}
