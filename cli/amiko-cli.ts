#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BUILTIN_CHARACTERS } from '../src/core/characters.ts';
import {
  ROLEPLAY_RESPONSE_SCHEMA,
  buildRoleplaySystemInstruction,
  createDemoReply,
  formatConversationPrompt,
} from '../src/core/prompts.ts';
import {
  recommendYouTubeVideosWithGemini,
  requestRoleplayTurn,
  transcribeYouTubeWithGemini,
  translateTextWithMemory,
} from '../src/core/gemini.ts';
import { parseBackupBundle } from '../src/core/backup.ts';
import { formatNextReviewLabel, rateVocabItem } from '../src/core/srs.ts';
import {
  buildPersonalizedTranslationPrompt,
  createDemoTranslationResult,
  normalizeCorrectionEntry,
  selectRelevantCorrections,
  splitTextIntoParagraphs,
} from '../src/core/translate.ts';
import {
  buildVideoRecommendationPrompt,
  buildYouTubeTranscriptPrompt,
  createDemoVideoLesson,
  createDemoVideoRecommendations,
  extractYouTubeVideoId,
  normalizeYouTubeUrl,
} from '../src/core/youtube.ts';
import type {
  DifficultyLevel,
  KoreanPoliteness,
  LanguageCode,
  NativeLanguageCode,
  SrsRating,
  VocabItem,
} from '../src/types.ts';
import { DEFAULT_SETTINGS } from '../src/types.ts';

interface CliOptions {
  command: string;
  headless: boolean;
  dryRun: boolean;
  json: boolean;
  lang?: LanguageCode;
  characterId?: string;
  message?: string;
  memory?: string;
  difficulty: DifficultyLevel;
  politeness: KoreanPoliteness;
  model: string;
  rating: SrsRating;
  url?: string;
  startRange?: string;
  endRange?: string;
  text?: string;
  topic?: string;
  target: NativeLanguageCode;
  inputPath?: string;
  outDir?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    command: 'help',
    headless: false,
    dryRun: false,
    json: false,
    difficulty: DEFAULT_SETTINGS.difficulty,
    politeness: DEFAULT_SETTINGS.koreanPoliteness,
    model: DEFAULT_SETTINGS.model,
    rating: 'good',
    target: 'zh-TW',
  };

  const positional: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--headless' || arg === '--non-interactive') {
      opts.headless = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--lang' && argv[i + 1]) {
      opts.lang = argv[++i] as LanguageCode;
    } else if (arg === '--character' && argv[i + 1]) {
      opts.characterId = argv[++i];
    } else if (arg === '--message' && argv[i + 1]) {
      opts.message = argv[++i];
    } else if (arg === '--memory' && argv[i + 1]) {
      opts.memory = argv[++i];
    } else if (arg === '--difficulty' && argv[i + 1]) {
      opts.difficulty = argv[++i] as DifficultyLevel;
    } else if (arg === '--politeness' && argv[i + 1]) {
      opts.politeness = argv[++i] as KoreanPoliteness;
    } else if (arg === '--model' && argv[i + 1]) {
      opts.model = argv[++i];
    } else if (arg === '--rating' && argv[i + 1]) {
      opts.rating = argv[++i] as SrsRating;
    } else if (arg === '--url' && argv[i + 1]) {
      opts.url = argv[++i];
    } else if (arg === '--start' && argv[i + 1]) {
      opts.startRange = argv[++i];
    } else if (arg === '--end' && argv[i + 1]) {
      opts.endRange = argv[++i];
    } else if (arg === '--text' && argv[i + 1]) {
      opts.text = argv[++i];
    } else if (arg === '--topic' && argv[i + 1]) {
      opts.topic = argv[++i];
    } else if (arg === '--target' && argv[i + 1]) {
      opts.target = argv[++i] as NativeLanguageCode;
    } else if (arg === '--input' && argv[i + 1]) {
      opts.inputPath = argv[++i];
    } else if (arg === '--out-dir' && argv[i + 1]) {
      opts.outDir = argv[++i];
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
    }
  }

  if (positional[0]) {
    opts.command = positional[0];
  }
  return opts;
}

function emit(opts: CliOptions, payload: Record<string, unknown>, humanText: string): void {
  if (opts.json) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stdout.write(`${humanText}\n`);
  }
}

function writeNonDestructiveOutput(outDir: string, prefix: string, data: unknown): string {
  const resolvedDir = resolve(outDir);
  mkdirSync(resolvedDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = join(resolvedDir, `${prefix}-${stamp}.json`);
  writeFileSync(outPath, `${JSON.stringify(data, null, 2)}\n`, 'utf-8');
  return outPath;
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.command === 'help') {
    const usage = [
      'Amiko CLI v2 (Human & Agent Dual-Track)',
      '',
      'Commands:',
      '  list-characters [--lang en|ko] [--json] [--headless]',
      '  simulate-turn --character <id> --message <text> [--memory <notes>] [--difficulty beginner|intermediate|advanced] [--politeness polite|casual|formal] [--dry-run] [--json] [--headless] [--out-dir ./output]',
      '  test-srs [--rating again|hard|good|easy] [--dry-run] [--json] [--headless]',
      '  validate-backup --input <backup.json> [--dry-run] [--json] [--headless]',
      '',
      'Exit Codes: 0 = success, 1 = runtime/validation error, 2 = usage/config error',
    ].join('\n');
    emit(
      opts,
      {
        status: 'ok',
        commands: ['list-characters', 'simulate-turn', 'test-srs', 'validate-backup'],
        flags: ['--headless', '--non-interactive', '--dry-run', '--json', '--memory', '--out-dir'],
      },
      usage
    );
    process.exit(0);
  }

  if (opts.command === 'list-characters') {
    const chars = BUILTIN_CHARACTERS.filter((c) => (opts.lang ? c.language === opts.lang : true));
    const human = chars
      .map((c) => `- [${c.language}] ${c.id}: ${c.name} (${c.roleTitle} / voice=${c.voiceName ?? 'default'})`)
      .join('\n');
    emit(opts, { status: 'ok', count: chars.length, characters: chars }, human);
    process.exit(0);
  }

  if (opts.command === 'test-srs') {
    const sample: VocabItem = {
      id: 'srs-sample',
      word: '아메리카노',
      language: 'ko',
      meaning: '美式咖啡',
      createdAt: Date.now(),
    };
    const updated = rateVocabItem(sample, opts.rating);
    const label = formatNextReviewLabel(updated);
    emit(
      opts,
      {
        status: 'ok',
        dryRun: opts.dryRun,
        rating: opts.rating,
        nextReviewLabel: label,
        updated,
      },
      `[SRS] rating=${opts.rating} -> intervalDays=${updated.intervalDays}, ease=${updated.easeFactor}, label=${label}`
    );
    process.exit(0);
  }

  if (opts.command === 'simulate-turn') {
    const character =
      BUILTIN_CHARACTERS.find((c) => c.id === opts.characterId) ?? BUILTIN_CHARACTERS[0];
    const message = opts.message?.trim();

    if (!message) {
      emit(
        opts,
        { status: 'error', code: 2, message: 'Missing required --message argument' },
        '錯誤：請提供 --message "<訊息內容>"'
      );
      process.exit(2);
    }

    const systemInstruction = buildRoleplaySystemInstruction(
      character,
      opts.difficulty,
      opts.politeness,
      opts.memory
    );
    const prompt = formatConversationPrompt([], message);

    if (opts.dryRun) {
      const demo = createDemoReply(character, message);
      const result: Record<string, unknown> = {
        status: 'ok',
        mode: 'dry-run',
        headless: opts.headless,
        characterId: character.id,
        language: character.language,
        model: opts.model,
        memoryInjected: Boolean(opts.memory?.trim()),
        systemInstructionPreview: systemInstruction,
        promptPreview: prompt,
        schemaRequiredFields: ROLEPLAY_RESPONSE_SCHEMA.required,
        sampleReply: demo,
      };

      if (opts.outDir) {
        result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-dry-run', result);
      }

      emit(
        opts,
        result,
        `[DRY-RUN] 角色：${character.name} (${character.language})\n` +
          `記憶注入：${opts.memory?.trim() ? '是' : '否'}\n` +
          `動作：${demo.action}\n` +
          `台詞：${demo.dialogue}\n` +
          `翻譯：${demo.translation}` +
          (result.outputFile ? `\n輸出檔案：${String(result.outputFile)}` : '')
      );
      process.exit(0);
    }

    const apiKey = process.env.GEMINI_API_KEY ?? '';
    if (!apiKey.trim()) {
      emit(
        opts,
        {
          status: 'error',
          code: 2,
          message: 'GEMINI_API_KEY environment variable is not set. Use --dry-run for offline test.',
        },
        '錯誤：未設定 GEMINI_API_KEY 環境變數（若要離線測試請加上 --dry-run）。'
      );
      process.exit(2);
    }

    const reply = await requestRoleplayTurn({
      apiKey,
      model: opts.model,
      character,
      history: [],
      userMessage: message,
      difficulty: opts.difficulty,
      koreanPoliteness: opts.politeness,
      memoryNotes: opts.memory,
    });

    const result: Record<string, unknown> = {
      status: 'ok',
      mode: 'live',
      characterId: character.id,
      model: opts.model,
      reply,
    };

    if (opts.outDir) {
      result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-turn', result);
    }

    emit(
      opts,
      result,
      `[${character.name}] ${reply.action}\n${reply.dialogue}\n翻譯：${reply.translation}`
    );
    process.exit(0);
  }

  if (opts.command === 'parse-youtube') {
    const lang: LanguageCode = opts.lang ?? 'en';
    const videoId = opts.url ? extractYouTubeVideoId(opts.url) : null;
    if (!videoId) {
      emit(
        opts,
        { status: 'error', code: 2, message: 'Missing or invalid --url <YouTube URL>' },
        '錯誤：請提供有效的 --url <YouTube 連結>'
      );
      process.exit(2);
    }

    const canonicalUrl = normalizeYouTubeUrl(videoId);
    const promptPreview = buildYouTubeTranscriptPrompt(lang, opts.startRange, opts.endRange);

    if (opts.dryRun) {
      const demo = createDemoVideoLesson(videoId, lang, 'youtube');
      const result: Record<string, unknown> = {
        status: 'ok',
        mode: 'dry-run',
        headless: opts.headless,
        videoId,
        url: canonicalUrl,
        language: lang,
        startRange: opts.startRange ?? null,
        endRange: opts.endRange ?? null,
        promptPreview,
        sampleLesson: demo,
      };
      if (opts.outDir) {
        result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-youtube-dry-run', result);
      }
      emit(
        opts,
        result,
        `[DRY-RUN YouTube] videoId=${videoId} (${lang}), lines=${demo.lines.length}` +
          (result.outputFile ? `\n輸出檔案：${String(result.outputFile)}` : '')
      );
      process.exit(0);
    }

    const apiKey = process.env.GEMINI_API_KEY ?? '';
    if (!apiKey.trim()) {
      emit(
        opts,
        {
          status: 'error',
          code: 2,
          message: 'GEMINI_API_KEY environment variable is not set. Use --dry-run for offline test.',
        },
        '錯誤：未設定 GEMINI_API_KEY（若要離線測試請加上 --dry-run）。'
      );
      process.exit(2);
    }

    const parsed = await transcribeYouTubeWithGemini({
      apiKey,
      model: opts.model,
      url: canonicalUrl,
      language: lang,
      startRange: opts.startRange,
      endRange: opts.endRange,
    });
    const result: Record<string, unknown> = { status: 'ok', mode: 'live', ...parsed };
    if (opts.outDir) {
      result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-youtube', result);
    }
    emit(opts, result, `[YouTube] ${parsed.title} (${parsed.lines.length} 句)`);
    process.exit(0);
  }

  if (opts.command === 'translate-text') {
    const raw = opts.text?.trim();
    if (!raw) {
      emit(
        opts,
        { status: 'error', code: 2, message: 'Missing required --text "<content>" argument' },
        '錯誤：請提供 --text "<要翻譯的文字>"'
      );
      process.exit(2);
    }

    const paragraphs = splitTextIntoParagraphs(raw);
    const sampleCorrections = [
      normalizeCorrectionEntry({
        sourceText: 'Prompt',
        aiTranslation: '提示',
        userCorrection: '提示詞',
        targetLanguage: opts.target,
      }),
    ];
    const relevant = selectRelevantCorrections(raw, opts.target, sampleCorrections);

    if (opts.dryRun) {
      const promptPreview = buildPersonalizedTranslationPrompt({
        paragraphs,
        targetLanguage: opts.target,
        relevantCorrections: relevant,
      });
      const sample = createDemoTranslationResult(paragraphs, opts.target, relevant.length);
      const result: Record<string, unknown> = {
        status: 'ok',
        mode: 'dry-run',
        headless: opts.headless,
        targetLanguage: opts.target,
        paragraphCount: paragraphs.length,
        usedCorrectionsCount: relevant.length,
        promptPreview,
        sample,
      };
      if (opts.outDir) {
        result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-translate-dry-run', result);
      }
      emit(
        opts,
        result,
        `[DRY-RUN Translate] target=${opts.target}, paragraphs=${paragraphs.length}, corrections=${relevant.length}`
      );
      process.exit(0);
    }

    const apiKey = process.env.GEMINI_API_KEY ?? '';
    if (!apiKey.trim()) {
      emit(
        opts,
        {
          status: 'error',
          code: 2,
          message: 'GEMINI_API_KEY environment variable is not set. Use --dry-run for offline test.',
        },
        '錯誤：未設定 GEMINI_API_KEY（若要離線測試請加上 --dry-run）。'
      );
      process.exit(2);
    }

    const res = await translateTextWithMemory({
      apiKey,
      model: opts.model,
      rawText: raw,
      targetLanguage: opts.target,
      allCorrections: [],
    });
    emit(opts, { status: 'ok', mode: 'live', ...res }, `[Translate] ${res.title}\n${res.summary}`);
    process.exit(0);
  }

  if (opts.command === 'recommend-videos') {
    const lang: LanguageCode = opts.lang ?? 'en';
    const promptPreview = buildVideoRecommendationPrompt({
      language: lang,
      difficulty: opts.difficulty,
      topic: opts.topic,
      nativeLanguage: opts.target,
    });

    if (opts.dryRun) {
      const sample = createDemoVideoRecommendations(lang, opts.difficulty);
      const result: Record<string, unknown> = {
        status: 'ok',
        mode: 'dry-run',
        headless: opts.headless,
        language: lang,
        difficulty: opts.difficulty,
        topic: opts.topic ?? null,
        promptPreview,
        recommendations: sample,
      };
      if (opts.outDir) {
        result.outputFile = writeNonDestructiveOutput(opts.outDir, 'amiko-recommend-dry-run', result);
      }
      emit(
        opts,
        result,
        `[DRY-RUN Recommend] lang=${lang}, difficulty=${opts.difficulty}, count=${sample.length}`
      );
      process.exit(0);
    }

    const apiKey = process.env.GEMINI_API_KEY ?? '';
    if (!apiKey.trim()) {
      emit(
        opts,
        {
          status: 'error',
          code: 2,
          message: 'GEMINI_API_KEY environment variable is not set. Use --dry-run for offline test.',
        },
        '錯誤：未設定 GEMINI_API_KEY（若要離線測試請加上 --dry-run）。'
      );
      process.exit(2);
    }

    const recs = await recommendYouTubeVideosWithGemini({
      apiKey,
      model: opts.model,
      language: lang,
      difficulty: opts.difficulty,
      topic: opts.topic,
      nativeLanguage: opts.target,
    });
    emit(opts, { status: 'ok', mode: 'live', count: recs.length, recommendations: recs }, `推薦了 ${recs.length} 支影片`);
    process.exit(0);
  }

  if (opts.command === 'validate-backup') {
    if (!opts.inputPath) {
      emit(
        opts,
        { status: 'error', code: 2, message: 'Missing required --input <path> argument' },
        '錯誤：請提供 --input <備份檔路徑>'
      );
      process.exit(2);
    }

    const raw = readFileSync(resolve(opts.inputPath), 'utf-8');
    const bundle = parseBackupBundle(raw);
    const summary = {
      status: 'ok',
      dryRun: opts.dryRun,
      version: bundle.version,
      exportedAt: bundle.exportedAt,
      counts: {
        customCharacters: bundle.customCharacters.length,
        conversations: bundle.conversations.length,
        vocabulary: bundle.vocabulary.length,
        memories: bundle.memories?.length ?? 0,
        avatarOverrides: Object.keys(bundle.avatarOverrides ?? {}).length,
      },
    };
    emit(
      opts,
      summary,
      `備份檔驗證通過 (v${bundle.version})：${bundle.customCharacters.length} 自訂角色、${bundle.conversations.length} 對話串、${bundle.vocabulary.length} 生字、${bundle.memories?.length ?? 0} 記憶`
    );
    process.exit(0);
  }

  emit(
    opts,
    { status: 'error', code: 2, message: `Unknown command: ${opts.command}` },
    `錯誤：未知指令 "${opts.command}"，請執行 help 查看用法。`
  );
  process.exit(2);
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  if (process.argv.includes('--json')) {
    process.stdout.write(`${JSON.stringify({ status: 'error', code: 1, message }, null, 2)}\n`);
  } else {
    process.stderr.write(`執行失敗：${message}\n`);
  }
  process.exit(1);
});
