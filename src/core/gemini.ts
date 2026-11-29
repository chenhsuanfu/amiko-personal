import { GoogleGenAI } from '@google/genai';
import type {
  AiTurnPayload,
  CharacterProfile,
  ChatMessage,
  DifficultyLevel,
  KoreanPoliteness,
  LanguageCode,
  WordLookupResult,
} from '../types';
import {
  ROLEPLAY_RESPONSE_SCHEMA,
  WORD_LOOKUP_SCHEMA,
  buildRoleplaySystemInstruction,
  buildWordLookupPrompt,
  createDemoReply,
  createDemoWordLookup,
  formatConversationPrompt,
  parseAiTurnPayload,
  parseWordLookupPayload,
} from './prompts';

export interface RoleplayRequestOptions {
  apiKey: string;
  model: string;
  character: CharacterProfile;
  history: ChatMessage[];
  userMessage: string;
  difficulty: DifficultyLevel;
  koreanPoliteness: KoreanPoliteness;
}

export async function requestRoleplayTurn(options: RoleplayRequestOptions): Promise<AiTurnPayload> {
  const { apiKey, model, character, history, userMessage, difficulty, koreanPoliteness } = options;

  if (!apiKey.trim()) {
    return createDemoReply(character, userMessage);
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const systemInstruction = buildRoleplaySystemInstruction(character, difficulty, koreanPoliteness);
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
}): Promise<WordLookupResult> {
  const { apiKey, model, word, contextSentence, language } = params;

  if (!apiKey.trim()) {
    return createDemoWordLookup(word, language);
  }

  const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
  const prompt = buildWordLookupPrompt(word, contextSentence, language);

  const interaction = await ai.interactions.create({
    model,
    system_instruction:
      'You are a concise bilingual dictionary assistant for Traditional Chinese learners studying English and Korean. Output strictly valid JSON.',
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
