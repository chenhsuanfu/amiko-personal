import type { LanguageCode, NativeLanguageCode, TranscriptLine, VideoLesson } from '../types';
import { getNativeLanguageOption } from '../types';
import { getLanguageConfig } from './languages';

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Bare 11-character YouTube ID
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();

    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }

    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v');
      if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;

      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') && parts[1]) {
        return /^[A-Za-z0-9_-]{11}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    // Fallback regex
    const match = trimmed.match(/(?:v=|youtu\.be\/|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
    if (match?.[1]) return match[1];
  }

  return null;
}

export function normalizeYouTubeUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

export function parseTimestampToSeconds(raw: string | number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw * 10) / 10);
  }
  const str = String(raw ?? '').trim().replace(',', '.');
  if (!str) return 0;

  if (/^\d+(?:\.\d+)?$/.test(str)) {
    return Math.max(0, Math.round(parseFloat(str) * 10) / 10);
  }

  const parts = str.split(':').map((p) => parseFloat(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;

  if (parts.length === 2) {
    return Math.max(0, Math.round((parts[0] * 60 + parts[1]) * 10) / 10);
  }
  if (parts.length === 3) {
    return Math.max(0, Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 10) / 10);
  }
  return 0;
}

export function formatSecondsToTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export interface RawSubtitleSegment {
  startSec: number;
  endSec: number;
  text: string;
}

/**
 * Parses SRT, WebVTT, or plain newline-separated transcripts in O(n).
 */
export function parseSrtOrTextTranscript(raw: string): RawSubtitleSegment[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];

  const timeRangeRegex =
    /(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?)/;

  // SRT / VTT block parsing
  if (timeRangeRegex.test(normalized)) {
    const blocks = normalized.split(/\n{2,}/);
    const segments: RawSubtitleSegment[] = [];
    for (const block of blocks) {
      const lines = block
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const timeIdx = lines.findIndex((l) => timeRangeRegex.test(l));
      if (timeIdx === -1) continue;
      const match = lines[timeIdx].match(timeRangeRegex);
      if (!match) continue;
      const startSec = parseTimestampToSeconds(match[1]);
      const endSec = Math.max(startSec + 1, parseTimestampToSeconds(match[2]));
      const text = lines
        .slice(timeIdx + 1)
        .join(' ')
        .replace(/<[^>]+>/g, '')
        .trim();
      if (text) {
        segments.push({ startSec, endSec, text });
      }
    }
    return segments;
  }

  // Fallback: plain text lines with estimated 4s intervals
  const plainLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && l !== 'WEBVTT');

  return plainLines.map((text, idx) => ({
    startSec: idx * 4,
    endSec: idx * 4 + 4,
    text,
  }));
}

export const VIDEO_TRANSCRIPT_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short descriptive title for this video clip in Traditional Chinese or original language.',
    },
    lines: {
      type: 'array',
      description: 'Chronological sentence-by-sentence bilingual transcript.',
      items: {
        type: 'object',
        properties: {
          startSec: {
            type: 'number',
            description: 'Start timestamp in seconds (e.g. 12.5).',
          },
          endSec: {
            type: 'number',
            description: 'End timestamp in seconds (e.g. 16.0).',
          },
          text: {
            type: 'string',
            description: 'Spoken sentence in the target language.',
          },
          translation: {
            type: 'string',
            description: 'Natural Traditional Chinese (繁體中文) translation.',
          },
          romanization: {
            type: 'string',
            description: 'Revised Romanization if Korean; empty string for English.',
          },
          note: {
            type: 'string',
            description: 'Optional concise note on an idiom, grammar point, or slang in Traditional Chinese.',
          },
        },
        required: ['startSec', 'endSec', 'text', 'translation'],
      },
    },
  },
  required: ['title', 'lines'],
};

export function buildYouTubeTranscriptPrompt(
  language: LanguageCode,
  startRange?: string,
  endRange?: string,
  nativeLanguage: NativeLanguageCode = 'zh-TW'
): string {
  const lang = getLanguageConfig(language);
  const native = getNativeLanguageOption(nativeLanguage);
  const rangeInstruction =
    startRange?.trim() || endRange?.trim()
      ? `Focus ONLY on the video segment from ${startRange?.trim() || '00:00'} to ${endRange?.trim() || 'the end'}.`
      : 'Transcribe and translate the spoken content of this video (if longer than 5 minutes, focus on the first 4 minutes clearly).';

  const romRule =
    language === 'ko'
      ? `For every line, include Revised Romanization in "romanization".`
      : language === 'zh'
        ? `For every line, include Hanyu Pinyin with tone marks in "romanization".`
        : `Leave "romanization" as an empty string for English.`;

  return [
    `You are a bilingual language tutor creating a 4YOU-style line-by-line interactive video lesson.`,
    `Target spoken language: ${lang.nativeLabel} (${lang.code}).`,
    `Learner native language for translations and notes: ${native.promptName}.`,
    rangeInstruction,
    `Break the speech into natural, study-friendly sentences (roughly 3-8 seconds per line) with accurate startSec and endSec in seconds.`,
    romRule,
    `Whenever a line contains a useful idiom, phrasal verb, or grammar nuance, add a brief explanation in ${native.promptName} in "note" (otherwise leave "note" empty).`,
    `Return strictly valid JSON matching the schema.`,
  ].join('\n');
}

export function buildManualTranscriptPrompt(
  language: LanguageCode,
  segments: RawSubtitleSegment[],
  nativeLanguage: NativeLanguageCode = 'zh-TW'
): string {
  const lang = getLanguageConfig(language);
  const native = getNativeLanguageOption(nativeLanguage);
  const limited = segments.slice(0, 120);
  const serialized = limited
    .map((s) => `[${s.startSec} -> ${s.endSec}] ${s.text}`)
    .join('\n');

  const romRule =
    language === 'ko'
      ? 'Korean Revised Romanization in "romanization", '
      : language === 'zh'
        ? 'Hanyu Pinyin with tone marks in "romanization", '
        : 'empty "romanization", ';

  return [
    `You are a bilingual language tutor translating a ${lang.nativeLabel} transcript line by line for a ${native.promptName} learner.`,
    `Preserve each line's startSec, endSec, and original text. Add natural ${native.promptName} "translation", ${romRule}and brief "note" in ${native.promptName} when a useful idiom or grammar point appears.`,
    `Return strictly valid JSON matching the schema.`,
    `\nTranscript:\n${serialized}`,
  ].join('\n');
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

export function parseVideoTranscriptPayload(rawText: string): {
  title: string;
  lines: TranscriptLine[];
} {
  const cleaned = extractJson(rawText);
  const parsed = JSON.parse(cleaned) as {
    title?: unknown;
    lines?: Array<Partial<TranscriptLine> & { start?: string | number; end?: string | number }>;
  };

  if (!parsed || !Array.isArray(parsed.lines) || parsed.lines.length === 0) {
    throw new Error('影片逐句解析結果為空，請確認影片為公開且包含語音。');
  }

  const normalizedLines: TranscriptLine[] = parsed.lines
    .filter((item) => item && typeof item.text === 'string' && item.text.trim().length > 0)
    .map((item, idx) => {
      const startSec = parseTimestampToSeconds(item.startSec ?? item.start ?? idx * 4);
      const rawEnd = parseTimestampToSeconds(item.endSec ?? item.end ?? startSec + 4);
      const endSec = rawEnd > startSec ? rawEnd : startSec + 3;
      return {
        id: `line-${idx}-${Math.round(startSec * 10)}`,
        startSec,
        endSec,
        text: String(item.text).trim(),
        translation: typeof item.translation === 'string' ? item.translation.trim() : '',
        romanization: typeof item.romanization === 'string' ? item.romanization.trim() : '',
        note: typeof item.note === 'string' ? item.note.trim() : '',
      };
    })
    .sort((a, b) => a.startSec - b.startSec);

  if (normalizedLines.length === 0) {
    throw new Error('無法從回傳內容提取有效字幕句子。');
  }

  return {
    title:
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim()
        : 'YouTube 逐句精聽課程',
    lines: normalizedLines,
  };
}

export function createDemoVideoLesson(
  videoId: string,
  language: LanguageCode,
  sourceMode: 'youtube' | 'transcript' = 'youtube'
): VideoLesson {
  const now = Date.now();
  const lines: TranscriptLine[] =
    language === 'ko'
      ? [
          {
            id: 'demo-ko-1',
            startSec: 0,
            endSec: 4,
            text: '안녕하세요 여러분! 오늘도 서울 브이로그에 오신 걸 환영해요.',
            translation: '大家好！歡迎來到今天的首爾 Vlog。',
            romanization: 'Annyeonghaseyo yeoreobun! Oneuldo Seoul beuirogeue osin geol hwanyeonghaeyo.',
            note: '오신 걸 환영해요 = 歡迎來到（敬語口語常見縮寫）',
          },
          {
            id: 'demo-ko-2',
            startSec: 4,
            endSec: 9,
            text: '오늘은 성수동에서 제일 유명한 카페에 가 보려고 해요.',
            translation: '今天我打算去聖水洞最有名的咖啡廳看看。',
            romanization: 'Oneureun Seongsudongeseo jeil yumyeonghan kapee ga boryeogo haeyo.',
            note: '-(으)려고 하다 = 打算做某事；-아/어 보다 = 試試看',
          },
          {
            id: 'demo-ko-3',
            startSec: 9,
            endSec: 14,
            text: '【離線試玩】在設定頁填入 Gemini API Key 後，即可真實解析任意公開 YouTube 影片！',
            translation: '輸入 Gemini API Key 就能逐句解析真實 YouTube 影片的語音與時間軸。',
            romanization: '',
            note: '',
          },
        ]
      : [
          {
            id: 'demo-en-1',
            startSec: 0,
            endSec: 4,
            text: "Hey everyone, welcome back to the channel! Today we're exploring a cozy cafe.",
            translation: '嗨大家，歡迎回到頻道！今天我們要探索一家溫馨的咖啡廳。',
            note: 'cozy = 溫馨舒適的（日常 Vlog 超高頻詞）',
          },
          {
            id: 'demo-en-2',
            startSec: 4,
            endSec: 9,
            text: "I've been meaning to try their signature iced oat latte for weeks.",
            translation: '我這幾週一直很想試試看他們的招牌冰燕麥拿鐵。',
            note: "have been meaning to + V = 一直打算要做某事",
          },
          {
            id: 'demo-en-3',
            startSec: 9,
            endSec: 14,
            text: 'Add your Gemini API Key in Settings to transcribe any public YouTube video line by line!',
            translation: '【離線試玩】到設定頁輸入 Gemini API Key，即可真實解析任意公開 YouTube 影片！',
            note: '',
          },
        ];

  return {
    id: `video-${videoId}-${now}`,
    videoId,
    url: normalizeYouTubeUrl(videoId),
    title: language === 'ko' ? '首爾咖啡廳精聽示範（離線試玩）' : 'Cafe Vlog 精聽示範（離線試玩）',
    language,
    sourceMode,
    lines,
    createdAt: now,
    updatedAt: now,
  };
}
