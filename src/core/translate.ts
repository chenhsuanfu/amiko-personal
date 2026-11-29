import type {
  NativeLanguageCode,
  TranslationCorrection,
  TranslationParagraph,
} from '../types';
import { getNativeLanguageOption } from '../types';

const MAX_INJECTED_CORRECTIONS = 12;
const MAX_CORRECTION_TEXT_LEN = 500;

export function splitTextIntoParagraphs(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length > 1) return blocks;

  // Single block with newline-separated lines
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return lines.length > 1 ? lines : [normalized];
}

function extractKeywords(text: string): Set<string> {
  const lower = text.toLowerCase();
  const tokens = lower.match(/[a-z0-9]{2,}|[\uac00-\ud7a3]{2,}|[\u4e00-\u9fff]{2}/g) ?? [];
  return new Set(tokens);
}

/**
 * Selects up to 12 most relevant user corrections for the current source text
 * and target language using O(n) keyword overlap + recency tie-breaking.
 */
export function selectRelevantCorrections(
  sourceText: string,
  targetLanguage: NativeLanguageCode,
  allCorrections: TranslationCorrection[],
  limit = MAX_INJECTED_CORRECTIONS
): TranslationCorrection[] {
  const sameTarget = allCorrections.filter((c) => c.targetLanguage === targetLanguage);
  if (sameTarget.length <= limit) {
    return [...sameTarget].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  const sourceWords = extractKeywords(sourceText);

  const scored = sameTarget.map((item) => {
    const itemWords = extractKeywords(item.sourceText);
    let overlap = 0;
    for (const w of itemWords) {
      if (sourceWords.has(w)) overlap += 1;
    }
    const exactSubstringBonus = sourceText
      .toLowerCase()
      .includes(item.sourceText.trim().toLowerCase())
      ? 5
      : 0;
    return { item, score: overlap + exactSubstringBonus };
  });

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return b.item.updatedAt - a.item.updatedAt;
    })
    .slice(0, limit)
    .map((s) => s.item);
}

export function normalizeCorrectionEntry(
  entry: Omit<TranslationCorrection, 'id' | 'updatedAt'>,
  now = Date.now()
): TranslationCorrection {
  const cleanSource = entry.sourceText.trim().slice(0, MAX_CORRECTION_TEXT_LEN);
  const cleanAi = entry.aiTranslation.trim().slice(0, MAX_CORRECTION_TEXT_LEN);
  const cleanUser = entry.userCorrection.trim().slice(0, MAX_CORRECTION_TEXT_LEN);
  const keyHash = `${entry.targetLanguage}:${cleanSource.toLowerCase()}`;
  return {
    id: `corr-${keyHash}`,
    sourceText: cleanSource,
    aiTranslation: cleanAi,
    userCorrection: cleanUser,
    targetLanguage: entry.targetLanguage,
    note: entry.note?.trim().slice(0, 200),
    updatedAt: now,
  };
}

export const TRANSLATION_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short descriptive title for this translated content.',
    },
    paragraphs: {
      type: 'array',
      description: 'Paragraph-by-paragraph aligned translation.',
      items: {
        type: 'object',
        properties: {
          source: { type: 'string' },
          translated: { type: 'string' },
        },
        required: ['source', 'translated'],
      },
    },
    summary: {
      type: 'string',
      description: 'Concise 2-4 bullet-point summary in the target language.',
    },
  },
  required: ['title', 'paragraphs', 'summary'],
};

export function buildPersonalizedTranslationPrompt(params: {
  paragraphs: string[];
  targetLanguage: NativeLanguageCode;
  relevantCorrections: TranslationCorrection[];
}): string {
  const target = getNativeLanguageOption(params.targetLanguage);
  const lines: string[] = [
    `You are a professional personal translator. Translate the following paragraphs naturally into ${target.promptName}.`,
    `Also produce a concise bullet-point "summary" in ${target.promptName}.`,
    `Preserve paragraph boundaries 1-to-1 so the user can review and refine each paragraph.`,
  ];

  if (params.relevantCorrections.length > 0) {
    lines.push(
      `\nIMPORTANT — User Personal Translation Memory (MUST follow these preferred terms, phrasing, and tone whenever applicable):`
    );
    for (const c of params.relevantCorrections) {
      const notePart = c.note ? ` (Note: ${c.note})` : '';
      lines.push(
        `- Source: "${c.sourceText}" | Avoid: "${c.aiTranslation}" -> Prefer: "${c.userCorrection}"${notePart}`
      );
    }
  }

  lines.push(`\nParagraphs to translate (${params.paragraphs.length} total):`);
  params.paragraphs.forEach((p, idx) => {
    lines.push(`[P${idx + 1}] ${p}`);
  });

  lines.push(`\nReturn strictly valid JSON matching the schema.`);
  return lines.join('\n');
}

function extractJson(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  if (first !== -1 && last > first) return trimmed.slice(first, last + 1);
  return trimmed;
}

export function parseTranslationPayload(
  rawText: string,
  fallbackSources: string[]
): { title: string; paragraphs: TranslationParagraph[]; summary: string } {
  const cleaned = extractJson(rawText);
  const parsed = JSON.parse(cleaned) as {
    title?: unknown;
    paragraphs?: Array<{ source?: unknown; translated?: unknown }>;
    summary?: unknown;
  };

  if (!parsed || !Array.isArray(parsed.paragraphs) || parsed.paragraphs.length === 0) {
    throw new Error('翻譯結果格式不完整，請重試。');
  }

  const paragraphs: TranslationParagraph[] = parsed.paragraphs.map((p, idx) => ({
    id: `p-${idx}-${Date.now()}`,
    source:
      typeof p.source === 'string' && p.source.trim()
        ? p.source.trim()
        : fallbackSources[idx] ?? '',
    translated: typeof p.translated === 'string' ? p.translated.trim() : '',
  }));

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : '個人翻譯文件',
    paragraphs,
    summary: typeof parsed.summary === 'string' ? parsed.summary.trim() : '',
  };
}

export function createDemoTranslationResult(
  paragraphs: string[],
  targetLanguage: NativeLanguageCode,
  usedCorrectionsCount: number
): { title: string; paragraphs: TranslationParagraph[]; summary: string } {
  const target = getNativeLanguageOption(targetLanguage);
  return {
    title: `離線試玩翻譯（目標：${target.label}）`,
    paragraphs: paragraphs.map((src, idx) => ({
      id: `demo-p-${idx}`,
      source: src,
      translated: `【離線示範 → ${target.label}】${src}（填入 Gemini API Key 後即會參考你的 ${usedCorrectionsCount} 條修正記憶進行真實翻譯）`,
    })),
    summary: `• 共輸入 ${paragraphs.length} 個段落\n• 本次已比對 ${usedCorrectionsCount} 條個人翻譯修正記憶\n• 設定 Gemini API Key 後即可啟用完整翻譯與摘要`,
  };
}
