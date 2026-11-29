import type { AppSettings, LanguageCode } from '../types';
import { synthesizeSpeechWithGemini } from './gemini';
import { playAudioDataUrl, prepareMobileAudio, speakWithBrowserTts } from './voice';

export interface SmartSpeakOptions {
  text: string;
  language: LanguageCode;
  settings: AppSettings;
  voiceName?: string;
  onEnd?: () => void;
  onFallback?: (reason: string) => void;
}

/**
 * Unified dual-engine speech playback:
 * 1. Unlocks iOS Safari HTMLAudioElement synchronously on tap.
 * 2. Uses Gemini TTS when enabled and API key is configured.
 * 3. Falls back cleanly to mobile-safe Browser Web Speech API if needed.
 */
export async function speakSmart(options: SmartSpeakOptions): Promise<boolean> {
  const { text, language, settings, voiceName, onEnd, onFallback } = options;
  if (!text.trim()) return false;

  const useGemini = settings.ttsEngine === 'gemini' && Boolean(settings.apiKey.trim());
  if (useGemini) {
    prepareMobileAudio();
    try {
      const dataUrl = await synthesizeSpeechWithGemini({
        apiKey: settings.apiKey,
        ttsModel: settings.ttsModel,
        text,
        language,
        voiceName,
      });
      const played = await playAudioDataUrl(dataUrl, settings.speechRate, onEnd);
      if (played) return true;
      onFallback?.('手機瀏覽器阻擋了音訊播放，已改用系統語音。');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gemini 語音暫時無法使用';
      onFallback?.(`${msg}，已改用瀏覽器語音。`);
    }
  }

  const browserOk = speakWithBrowserTts(text, language, settings.speechRate, onEnd, voiceName);
  if (!browserOk) {
    onEnd?.();
  }
  return browserOk;
}
