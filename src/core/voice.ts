import type { LanguageCode } from '../types';
import { getLanguageConfig } from './languages';

// Retain active utterance reference to prevent Safari/Chrome GC from dropping onend
let activeUtterance: SpeechSynthesisUtterance | null = null;
// Reusable Audio element improves iOS Safari playback reliability after async calls
let sharedAudioElement: HTMLAudioElement | null = null;
let pendingAudioEnd: (() => void) | null = null;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedAudioElement) {
    sharedAudioElement = new Audio();
    sharedAudioElement.setAttribute('playsinline', 'true');
  }
  return sharedAudioElement;
}

/**
 * Call synchronously inside a user tap handler before awaiting Gemini TTS
 * so iOS Safari unlocks the shared HTMLAudioElement for playback.
 */
export function prepareMobileAudio(): void {
  const audio = getSharedAudio();
  if (!audio) return;
  try {
    audio.load();
  } catch {
    // Ignore on restricted browsers
  }
}

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (sharedAudioElement) {
    try {
      sharedAudioElement.pause();
      sharedAudioElement.currentTime = 0;
    } catch {
      // Ignore
    }
  }
  if (pendingAudioEnd) {
    const cb = pendingAudioEnd;
    pendingAudioEnd = null;
    cb();
  }
  if (isTtsSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
  activeUtterance = null;
}

export async function playAudioDataUrl(
  dataUrl: string,
  rate = 1.0,
  onEnd?: () => void
): Promise<boolean> {
  const audio = getSharedAudio();
  if (!audio) return false;

  stopSpeaking();

  const finish = () => {
    if (pendingAudioEnd) {
      pendingAudioEnd = null;
    }
    onEnd?.();
  };

  pendingAudioEnd = onEnd ?? null;
  audio.src = dataUrl;
  audio.playbackRate = Math.min(1.4, Math.max(0.65, rate));
  audio.onended = finish;
  audio.onerror = finish;

  try {
    await audio.play();
    return true;
  } catch {
    finish();
    return false;
  }
}

/**
 * Mobile-safe Web Speech API playback:
 * - Avoids calling cancel() synchronously when idle (which drops utterances on iOS Safari)
 * - Calls resume() in case iOS Safari suspended the speech queue
 * - Retains activeUtterance to prevent premature GC
 */
function pickConsistentBrowserVoice(
  voices: SpeechSynthesisVoice[],
  language: LanguageCode,
  speechLang: string,
  voiceSeed?: string
): SpeechSynthesisVoice | undefined {
  const exact = voices.filter((v) => v.lang.toLowerCase() === speechLang.toLowerCase());
  const pool =
    exact.length > 0
      ? exact
      : voices.filter((v) => v.lang.toLowerCase().startsWith(language.toLowerCase()));
  if (pool.length === 0) return undefined;

  // Sort deterministically by voiceURI so order never shifts between calls
  const sorted = [...pool].sort((a, b) => a.voiceURI.localeCompare(b.voiceURI));
  if (!voiceSeed) return sorted[0];

  let hash = 0;
  for (let i = 0; i < voiceSeed.length; i += 1) {
    hash = (hash * 31 + voiceSeed.charCodeAt(i)) >>> 0;
  }
  return sorted[hash % sorted.length];
}

export function speakWithBrowserTts(
  text: string,
  language: LanguageCode,
  rate = 0.95,
  onEnd?: () => void,
  voiceSeed?: string
): boolean {
  if (!isTtsSupported() || !text.trim()) return false;

  const synth = window.speechSynthesis;
  const langConfig = getLanguageConfig(language);

  const launch = () => {
    try {
      const utterance = new SpeechSynthesisUtterance(text.trim());
      utterance.lang = langConfig.speechLang;
      utterance.rate = Math.min(1.4, Math.max(0.6, rate));

      const voices = synth.getVoices();
      if (voices.length > 0) {
        const preferredVoice = pickConsistentBrowserVoice(
          voices,
          language,
          langConfig.speechLang,
          voiceSeed
        );
        if (preferredVoice) {
          utterance.voice = preferredVoice;
        }
      }

      const done = () => {
        if (activeUtterance === utterance) {
          activeUtterance = null;
        }
        onEnd?.();
      };

      utterance.onend = done;
      utterance.onerror = done;
      activeUtterance = utterance;

      if (synth.paused) {
        synth.resume();
      }
      synth.speak(utterance);
    } catch {
      activeUtterance = null;
      onEnd?.();
    }
  };

  if (synth.speaking || synth.pending) {
    synth.cancel();
    window.setTimeout(launch, 70);
  } else {
    launch();
  }

  return true;
}

// Backwards-compatible alias
export const speakText = speakWithBrowserTts;

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string;
      };
      isFinal?: boolean;
    };
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSttSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function startVoiceRecognition(params: {
  language: LanguageCode;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    params.onError('目前瀏覽器不支援語音輸入，請直接打字或改用 Chrome / Safari。');
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = getLanguageConfig(params.language).speechLang;
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onresult = (event) => {
    let combined = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i += 1) {
      combined += event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        isFinal = true;
      }
    }
    params.onTranscript(combined.trim(), isFinal);
  };

  recognition.onerror = (event) => {
    const code = event.error ?? 'unknown';
    if (code === 'not-allowed') {
      params.onError('尚未允許麥克風權限，請在瀏覽器設定中開啟。');
    } else if (code !== 'no-speech' && code !== 'aborted') {
      params.onError(`語音辨識發生錯誤 (${code})`);
    }
  };

  recognition.onend = () => {
    params.onEnd();
  };

  recognition.start();
  return () => {
    try {
      recognition.stop();
    } catch {
      // Ignore if already stopped
    }
  };
}
