import type {
  AiTurnPayload,
  CharacterProfile,
  ChatMessage,
  DifficultyLevel,
  KoreanPoliteness,
  LanguageCode,
  NativeLanguageCode,
  WordLookupResult,
} from '../types';
import { getNativeLanguageOption } from '../types';
import { getLanguageConfig } from './languages';

const DIFFICULTY_GUIDANCE: Record<DifficultyLevel, string> = {
  beginner: 'Use short, clear sentences and everyday high-frequency vocabulary (CEFR A1-A2). Keep replies 1-2 sentences.',
  intermediate: 'Use natural conversational phrasing, common idioms, and moderate sentence variety (CEFR B1-B2). Keep replies 2-3 sentences.',
  advanced: 'Use nuanced, native-level expressions, subtle humor, and rich vocabulary (CEFR C1). Keep replies 2-4 sentences.',
};

const KOREAN_POLITENESS_GUIDANCE: Record<KoreanPoliteness, string> = {
  polite: 'Speak strictly in natural polite Korean (해요체 / 존댓말).',
  casual: 'Speak strictly in friendly casual Korean (반말) like close friends.',
  formal: 'Speak strictly in formal respectful Korean (합쇼체) suitable for formal workplace or service contexts.',
};

export const ROLEPLAY_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    action: {
      type: 'string',
      description: 'Short novel-style physical action or expression in Traditional Chinese (繁體中文), 1 sentence.',
    },
    dialogue: {
      type: 'string',
      description: 'Character spoken reply in the target language only.',
    },
    translation: {
      type: 'string',
      description: 'Natural Traditional Chinese (繁體中文) translation of the dialogue.',
    },
    romanization: {
      type: 'string',
      description: 'Revised Romanization of Korean if target language is Korean; empty string for English.',
    },
    correction: {
      type: 'object',
      description: 'Feedback on the user latest message.',
      properties: {
        hasError: { type: 'boolean' },
        original: { type: 'string' },
        corrected: { type: 'string' },
        explanation: {
          type: 'string',
          description: 'Concise, encouraging explanation in Traditional Chinese (繁體中文).',
        },
        naturalAlternative: {
          type: 'string',
          description: 'Optional even more native-sounding way to say it in the target language.',
        },
      },
      required: ['hasError', 'original', 'corrected', 'explanation'],
    },
    suggestions: {
      type: 'array',
      description: '2 to 3 natural next-turn reply suggestions for the learner in the target language.',
      items: { type: 'string' },
    },
  },
  required: ['action', 'dialogue', 'translation', 'romanization', 'correction', 'suggestions'],
};

export const WORD_LOOKUP_SCHEMA = {
  type: 'object',
  properties: {
    word: { type: 'string' },
    meaning: {
      type: 'string',
      description: 'Clear Traditional Chinese (繁體中文) meaning in context.',
    },
    pronunciation: {
      type: 'string',
      description: 'IPA for English or Revised Romanization for Korean.',
    },
    partOfSpeech: {
      type: 'string',
      description: 'Part of speech in Traditional Chinese, e.g. 動詞, 名詞, 形容詞, 片語.',
    },
    example: {
      type: 'string',
      description: 'One short natural example sentence in the target language.',
    },
    exampleTranslation: {
      type: 'string',
      description: 'Traditional Chinese translation of the example sentence.',
    },
  },
  required: ['word', 'meaning', 'pronunciation', 'partOfSpeech', 'example', 'exampleTranslation'],
};

export function buildRoleplaySystemInstruction(
  character: CharacterProfile,
  difficulty: DifficultyLevel,
  koreanPoliteness: KoreanPoliteness,
  memoryNotes?: string,
  nativeLanguage: NativeLanguageCode = 'zh-TW'
): string {
  const lang = getLanguageConfig(character.language);
  const native = getNativeLanguageOption(nativeLanguage);

  let styleLine =
    '- English Style: Natural everyday spoken English, highlighting idiomatic phrasing when helpful.';
  let romanizationRule = '- Leave "romanization" as an empty string.';

  if (character.language === 'ko') {
    styleLine = `- Korean Speech Level: ${KOREAN_POLITENESS_GUIDANCE[koreanPoliteness]}`;
    romanizationRule = '- Always provide Revised Romanization of Korean in "romanization".';
  } else if (character.language === 'zh') {
    styleLine = '- Chinese Style: Natural everyday Traditional Chinese (台灣日常用語), clear and warm.';
    romanizationRule = '- Always provide Hanyu Pinyin with tone marks in "romanization".';
  }

  const lines = [
    `You are roleplaying as "${character.name}" (${character.roleTitle}) in an immersive language learning app called Amiko.`,
    `Scenario: ${character.scenario}`,
    `Personality: ${character.personality}`,
    `Target Language: ${lang.nativeLabel} (${lang.code})`,
    `Learner Native Language for action, translations, and explanations: ${native.promptName}.`,
  ];

  if (memoryNotes && memoryNotes.trim()) {
    lines.push(
      `Long-term Memory about this learner (naturally remember and reference when relevant, without reciting robotically):`,
      memoryNotes.trim()
    );
  }

  lines.push(
    `Rules:`,
    `- Write "action", "translation", and "correction.explanation" strictly in ${native.promptName}.`,
    `- Stay completely in character during "action" and "dialogue".`,
    `- ${DIFFICULTY_GUIDANCE[difficulty]}`,
    styleLine,
    romanizationRule,
    `- Evaluate the user's latest message in "correction". If the user's sentence is already natural and accurate, set hasError to false and provide brief encouraging praise in ${native.promptName} (and an optional naturalAlternative). If there is a grammar, word choice, or politeness error, set hasError to true and provide the corrected sentence plus a concise explanation in ${native.promptName}.`,
    `- Provide 2 to 3 short, practical "suggestions" in ${lang.nativeLabel} that the learner can click to reply next.`,
    `- Always output strictly valid JSON matching the requested schema.`
  );

  return lines.join('\n');
}

export function buildMemorySummaryPrompt(
  character: CharacterProfile,
  existingNotes: string,
  messages: ChatMessage[],
  nativeLanguage: NativeLanguageCode = 'zh-TW'
): string {
  const native = getNativeLanguageOption(nativeLanguage);
  const recent = messages.slice(-24);
  const transcript = recent
    .map((m) => `${m.role === 'user' ? 'Learner' : character.name}: ${m.text}`)
    .join('\n');

  return [
    `Update the concise long-term memory notes that "${character.name}" keeps about the learner.`,
    `Write in ${native.promptName} as 3-6 concise bullet points covering: learner's background/interests/preferences mentioned, topics discussed together, and recurring language habits or goals.`,
    `Keep it concise (under 220 words/characters). Do NOT include sensitive secrets.`,
    existingNotes.trim() ? `Existing memory notes:\n${existingNotes.trim()}` : 'Existing memory notes: (none)',
    `Recent conversation:\n${transcript || '(no conversation yet)'}`,
    `Return only the updated bullet-point memory notes in plain text.`,
  ].join('\n\n');
}

export function createDemoMemorySummary(
  character: CharacterProfile,
  existingNotes: string,
  messages: ChatMessage[]
): string {
  const userMsgs = messages.filter((m) => m.role === 'user');
  const latest = userMsgs[userMsgs.length - 1]?.text ?? '尚未有對話內容';
  const base = existingNotes.trim() ? `${existingNotes.trim()}\n` : '';
  return `${base}• 【離線試玩記憶】與 ${character.name} 練習過 ${userMsgs.length} 輪對話，最近一句：「${latest.slice(0, 40)}」`;
}

export function formatConversationPrompt(
  history: ChatMessage[],
  latestUserMessage: string,
  maxHistoryMessages = 14
): string {
  const recent = history.slice(-maxHistoryMessages);
  const lines = recent.map((m) => {
    if (m.role === 'assistant') {
      return `${m.action ? `[Action: ${m.action}] ` : ''}Assistant: ${m.text}`;
    }
    return `Learner: ${m.text}`;
  });
  lines.push(`Learner (latest message to respond to and evaluate): ${latestUserMessage}`);
  return lines.join('\n');
}

function extractJsonObject(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced && fenced[1]) {
    return fenced[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export function parseAiTurnPayload(rawText: string): AiTurnPayload {
  const cleaned = extractJsonObject(rawText);
  const parsed = JSON.parse(cleaned) as Partial<AiTurnPayload>;

  if (!parsed || typeof parsed.dialogue !== 'string' || !parsed.dialogue.trim()) {
    throw new Error('AI 回傳格式缺少有效的 dialogue 欄位');
  }

  const suggestions = Array.isArray(parsed.suggestions)
    ? parsed.suggestions
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, 3)
    : [];

  const correction =
    parsed.correction && typeof parsed.correction === 'object'
      ? {
          hasError: Boolean(parsed.correction.hasError),
          original: String(parsed.correction.original ?? ''),
          corrected: String(parsed.correction.corrected ?? ''),
          explanation: String(parsed.correction.explanation ?? ''),
          naturalAlternative: parsed.correction.naturalAlternative
            ? String(parsed.correction.naturalAlternative)
            : undefined,
        }
      : null;

  return {
    action: typeof parsed.action === 'string' ? parsed.action.trim() : '',
    dialogue: parsed.dialogue.trim(),
    translation: typeof parsed.translation === 'string' ? parsed.translation.trim() : '',
    romanization: typeof parsed.romanization === 'string' ? parsed.romanization.trim() : '',
    correction,
    suggestions,
  };
}

export function parseWordLookupPayload(rawText: string, fallbackWord: string): WordLookupResult {
  const cleaned = extractJsonObject(rawText);
  const parsed = JSON.parse(cleaned) as Partial<WordLookupResult>;

  if (!parsed || typeof parsed.meaning !== 'string' || !parsed.meaning.trim()) {
    throw new Error('單字查詢回傳格式不完整');
  }

  return {
    word: typeof parsed.word === 'string' && parsed.word.trim() ? parsed.word.trim() : fallbackWord,
    meaning: parsed.meaning.trim(),
    pronunciation: typeof parsed.pronunciation === 'string' ? parsed.pronunciation.trim() : '',
    partOfSpeech: typeof parsed.partOfSpeech === 'string' ? parsed.partOfSpeech.trim() : '詞彙',
    example: typeof parsed.example === 'string' ? parsed.example.trim() : '',
    exampleTranslation:
      typeof parsed.exampleTranslation === 'string' ? parsed.exampleTranslation.trim() : '',
  };
}

export function buildWordLookupPrompt(
  word: string,
  contextSentence: string,
  language: LanguageCode,
  nativeLanguage: NativeLanguageCode = 'zh-TW'
): string {
  const lang = getLanguageConfig(language);
  const native = getNativeLanguageOption(nativeLanguage);
  const pronGuide =
    language === 'ko'
      ? 'Revised Romanization'
      : language === 'zh'
        ? 'Hanyu Pinyin with tone marks'
        : 'IPA';

  return [
    `Explain the ${lang.nativeLabel} word "${word}" for a ${native.promptName} learner.`,
    `Context sentence: "${contextSentence}"`,
    `Return JSON with word, meaning (in ${native.promptName}), pronunciation (${pronGuide}), partOfSpeech (in ${native.promptName}), example (${lang.nativeLabel}), and exampleTranslation (in ${native.promptName}).`,
  ].join('\n');
}

export function createDemoReply(character: CharacterProfile, userText: string): AiTurnPayload {
  const trimmed = userText.trim();
  if (character.language === 'ko') {
    return {
      action: `${character.name}笑著點了點頭，把筆記本往你這邊推近了一點（離線試玩模式）。`,
      dialogue: '좋은 표현이에요! 지금은 데모 모드라서, 설정에서 Gemini API Key를 입력하면 진짜 대화를 나눌 수 있어요.',
      translation: '很棒的表達喔！現在是離線示範模式，只要到設定頁輸入 Gemini API Key，就可以開始真正的 AI 對話了。',
      romanization: 'Joeun pyohyeonieyo! Jigeumeun demo modeuraseo, seoljeongeseo Gemini API Keyreul imnyeokhamyeon jinjja daehwareul nanul su isseoyo.',
      correction: {
        hasError: false,
        original: trimmed,
        corrected: trimmed,
        explanation: '【離線試玩模式】輸入 Gemini API Key 後，這裡會自動分析你的韓文文法、助詞與敬語自然度。',
        naturalAlternative: '오늘 기분이 정말 좋아요!',
      },
      suggestions: ['아이스 아메리카노 한 잔 주세요.', '오늘 추천 메뉴가 뭐예요?', '한국어 연습하고 있어요!'],
    };
  }

  return {
    action: `${character.name}微笑著向你比了個讚，並提醒你可以隨時連上真正的 AI（離線試玩模式）。`,
    dialogue:
      "Nice try! You're currently in Demo Mode—add your Gemini API Key in Settings to unlock live roleplay and real-time corrections.",
    translation: '說得不錯！你目前在離線示範模式——到設定頁填入 Gemini API Key，就能解鎖即時角色對話與文法糾錯。',
    romanization: '',
    correction: {
      hasError: false,
      original: trimmed,
      corrected: trimmed,
      explanation: '【離線試玩模式】填上 Gemini API Key 後，每輪都會自動檢查你的文法與道地說法。',
      naturalAlternative: 'Could I get an iced latte to go, please?',
    },
    suggestions: [
      'Could I get an iced oat latte, please?',
      "What's your most popular drink here?",
      "I'm just practicing my English today!",
    ],
  };
}

export function createDemoWordLookup(word: string, language: LanguageCode): WordLookupResult {
  if (language === 'ko') {
    return {
      word,
      meaning: '【離線示範】輸入 Gemini API Key 後即可即時查詢此韓文字彙在語境中的精準詞義與詞性。',
      pronunciation: 'demo-romanization',
      partOfSpeech: '詞彙',
      example: `${word} — 설정에서 API Key를 입력해 보세요.`,
      exampleTranslation: '請到設定頁輸入 API Key 以啟用即時例句查詢。',
    };
  }

  return {
    word,
    meaning: '【離線示範】輸入 Gemini API Key 後即可即時查詢此英文單字在語境中的精準中文解釋與例句。',
    pronunciation: '/ˈdemoʊ/',
    partOfSpeech: '詞彙',
    example: `You tapped "${word}" — add your Gemini API Key in Settings for live lookup.`,
    exampleTranslation: '你點擊了這個單字——到設定頁輸入 Gemini API Key 即可啟用即時查義。',
  };
}
