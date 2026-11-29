import type { LanguageCode } from '../types';
import { getLanguageConfig } from './languages';

export function isTtsSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (!isTtsSupported()) return;
  window.speechSynthesis.cancel();
}

export function speakText(
  text: string,
  language: LanguageCode,
  rate = 0.95,
  onEnd?: () => void
): boolean {
  if (!isTtsSupported() || !text.trim()) return false;
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const langConfig = getLanguageConfig(language);
  utterance.lang = langConfig.speechLang;
  utterance.rate = Math.min(1.4, Math.max(0.6, rate));

  const voices = window.speechSynthesis.getVoices();
  const preferredVoice =
    voices.find((v) => v.lang.toLowerCase() === langConfig.speechLang.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().startsWith(language.toLowerCase()));
  if (preferredVoice) {
    utterance.voice = preferredVoice;
  }

  if (onEnd) {
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
  }

  window.speechSynthesis.speak(utterance);
  return true;
}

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
