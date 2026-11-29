import {
  ArrowLeft,
  Brain,
  CheckCircle2,
  Languages,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  CharacterProfile,
  ChatMessage,
  KoreanPoliteness,
  VocabItem,
  WordLookupResult,
} from '../types';
import {
  lookupWordWithGemini,
  requestRoleplayTurn,
  summarizeCharacterMemory,
} from '../core/gemini';
import { getLanguageConfig, tokenizeDialogue } from '../core/languages';
import { speakSmart } from '../core/speech';
import { isSttSupported, startVoiceRecognition, stopSpeaking } from '../core/voice';
import { MemoryModal } from './MemoryModal';
import { WordLookupModal } from './WordLookupModal';

interface ChatViewProps {
  character: CharacterProfile;
  avatarSrc?: string;
  memoryNotes: string;
  messages: ChatMessage[];
  settings: AppSettings;
  vocabulary: VocabItem[];
  onUpdateMessages: (messages: ChatMessage[]) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onUpdateMemory: (notes: string) => void;
  onAddVocab: (item: VocabItem) => void;
  onResetChat: () => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export function ChatView({
  character,
  avatarSrc,
  memoryNotes,
  messages,
  settings,
  vocabulary,
  onUpdateMessages,
  onUpdateSettings,
  onUpdateMemory,
  onAddVocab,
  onResetChat,
  onBack,
  onToast,
}: ChatViewProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [showMemoryModal, setShowMemoryModal] = useState(false);
  const stopRecRef = useRef<(() => void) | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Word lookup modal state
  const [lookupWord, setLookupWord] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookupResult, setLookupResult] = useState<WordLookupResult | null>(null);

  const lang = getLanguageConfig(character.language);
  const sttAvailable = isSttSupported();

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  useEffect(() => {
    return () => {
      stopSpeaking();
      stopRecRef.current?.();
    };
  }, []);

  const latestSuggestions =
    [...messages].reverse().find((m) => m.role === 'assistant' && m.suggestions?.length)
      ?.suggestions ?? [];

  const handleSpeak = async (msgId: string, text: string) => {
    if (speakingMsgId === msgId || loadingAudioId === msgId) {
      stopSpeaking();
      setSpeakingMsgId(null);
      setLoadingAudioId(null);
      return;
    }

    setLoadingAudioId(msgId);
    const ok = await speakSmart({
      text,
      language: character.language,
      settings,
      voiceName: character.voiceName,
      onEnd: () => {
        setSpeakingMsgId((curr) => (curr === msgId ? null : curr));
        setLoadingAudioId((curr) => (curr === msgId ? null : curr));
      },
      onFallback: (reason) => onToast(reason),
    });

    setLoadingAudioId(null);
    if (ok) {
      setSpeakingMsgId(msgId);
    } else {
      setSpeakingMsgId(null);
      onToast('朗讀播放失敗，請檢查手機靜音鍵或瀏覽器權限');
    }
  };

  const handleToggleMic = () => {
    if (recording) {
      stopRecRef.current?.();
      setRecording(false);
      return;
    }
    const stop = startVoiceRecognition({
      language: character.language,
      onTranscript: (text) => {
        setInput(text);
      },
      onError: (msg) => {
        onToast(msg);
        setRecording(false);
      },
      onEnd: () => {
        setRecording(false);
      },
    });
    if (stop) {
      stopRecRef.current = stop;
      setRecording(true);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const textToSend = (overrideText ?? input).trim();
    if (!textToSend || sending) return;

    if (recording) {
      stopRecRef.current?.();
      setRecording(false);
    }

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      timestamp: Date.now(),
      text: textToSend,
    };

    const nextHistory = [...messages, userMsg];
    onUpdateMessages(nextHistory);
    setInput('');
    setSending(true);

    try {
      const payload = await requestRoleplayTurn({
        apiKey: settings.apiKey,
        model: settings.model,
        character,
        history: messages,
        userMessage: textToSend,
        difficulty: settings.difficulty,
        koreanPoliteness: settings.koreanPoliteness,
        memoryNotes,
        nativeLanguage: settings.nativeLanguage,
      });

      const assistantMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        timestamp: Date.now(),
        text: payload.dialogue,
        action: payload.action,
        translation: payload.translation,
        romanization: payload.romanization,
        correction: payload.correction,
        suggestions: payload.suggestions,
      };

      onUpdateMessages([...nextHistory, assistantMsg]);

      if (settings.autoSpeak) {
        void handleSpeak(assistantMsg.id, assistantMsg.text);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '呼叫 Gemini API 失敗';
      onToast(`傳送失敗：${message}`);
      onUpdateMessages(messages);
      setInput(textToSend);
    } finally {
      setSending(false);
    }
  };

  const handleTapWord = async (word: string, contextSentence: string) => {
    setLookupWord(word);
    setLookupResult(null);
    setLookupError(null);
    setLookupLoading(true);
    try {
      const res = await lookupWordWithGemini({
        apiKey: settings.apiKey,
        model: settings.model,
        word,
        contextSentence,
        language: character.language,
        nativeLanguage: settings.nativeLanguage,
      });
      setLookupResult(res);
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : '查詢失敗，請確認 API Key 或網路狀態');
    } finally {
      setLookupLoading(false);
    }
  };

  const handleSaveVocab = (res: WordLookupResult) => {
    const item: VocabItem = {
      id: `${character.language}-${res.word.toLowerCase()}-${Date.now()}`,
      word: res.word,
      language: character.language,
      meaning: res.meaning,
      pronunciation: res.pronunciation,
      partOfSpeech: res.partOfSpeech,
      example: res.example,
      exampleTranslation: res.exampleTranslation,
      characterId: character.id,
      createdAt: Date.now(),
    };
    onAddVocab(item);
    onToast(`已將「${res.word}」加入生字本`);
  };

  const alreadySaved = lookupWord
    ? vocabulary.some(
        (v) =>
          v.language === character.language &&
          v.word.toLowerCase() === (lookupResult?.word || lookupWord).toLowerCase()
      )
    : false;

  return (
    <>
      <header className="top-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button className="icon-btn" onClick={onBack} title="返回角色列表" type="button">
            <ArrowLeft size={18} />
          </button>
          <div className="header-avatar">
            {avatarSrc ? (
              <img src={avatarSrc} alt={character.name} className="char-avatar-img" />
            ) : (
              character.avatarEmoji
            )}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: '0.96rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {character.name}
            </div>
            <div className="hint" style={{ margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {lang.flag} {character.scenario}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {lang.supportsPoliteness && (
            <select
              aria-label="韓文語氣"
              className="select"
              style={{ width: 'auto', padding: '5px 8px', fontSize: '0.78rem' }}
              value={settings.koreanPoliteness}
              onChange={(e) =>
                onUpdateSettings({ koreanPoliteness: e.target.value as KoreanPoliteness })
              }
            >
              <option value="polite">敬語</option>
              <option value="casual">平語</option>
              <option value="formal">正式</option>
            </select>
          )}

          <button
            className={`icon-btn ${memoryNotes.trim() ? 'active' : ''}`}
            title="角色長期記憶"
            onClick={() => setShowMemoryModal(true)}
            type="button"
          >
            <Brain size={16} />
          </button>

          <button
            className={`icon-btn ${settings.showTranslation ? 'active' : ''}`}
            title="切換翻譯顯示"
            onClick={() => onUpdateSettings({ showTranslation: !settings.showTranslation })}
            type="button"
          >
            <Languages size={16} />
          </button>

          <button
            className="icon-btn"
            title="重新開始對話"
            onClick={() => {
              if (window.confirm('確定要清空與此角色的對話紀錄並重新開始嗎？（長期記憶會保留）')) {
                onResetChat();
              }
            }}
            type="button"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      </header>

      <div className="chat-messages">
        <div className="hint" style={{ textAlign: 'center', margin: '0 0 4px' }}>
          提示：點擊角色台詞任一單字可查義收藏；點右上角 🧠 可管理角色記憶
        </div>

        {messages.map((msg) => (
          <div key={msg.id} className={`msg-row ${msg.role}`}>
            {msg.role === 'assistant' && msg.correction && (
              <div className={`correction-card ${msg.correction.hasError ? 'fix' : 'ok'}`}>
                <div className="correction-title">
                  {msg.correction.hasError ? (
                    <>
                      <Sparkles size={14} color="#fbbf24" />
                      表達建議
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} color="#34d399" />
                      表達很自然！
                    </>
                  )}
                </div>
                {msg.correction.hasError && msg.correction.corrected && (
                  <div style={{ marginBottom: 4 }}>
                    <span style={{ color: '#fde68a', fontWeight: 600 }}>
                      → {msg.correction.corrected}
                    </span>
                  </div>
                )}
                <div style={{ color: '#e2e8f0' }}>{msg.correction.explanation}</div>
                {msg.correction.naturalAlternative && (
                  <div className="hint" style={{ color: '#bfdbfe', marginTop: 4 }}>
                    更道地說法：{msg.correction.naturalAlternative}
                  </div>
                )}
              </div>
            )}

            <div className="msg-bubble" style={{ marginTop: msg.correction ? 6 : 0 }}>
              {msg.role === 'assistant' && msg.action && (
                <div className="msg-action">*{msg.action}*</div>
              )}

              <div>
                {msg.role === 'assistant'
                  ? tokenizeDialogue(msg.text).map((tok, idx) =>
                      tok.isWord ? (
                        <span
                          key={idx}
                          className="word-token"
                          onClick={() => handleTapWord(tok.cleanWord, msg.text)}
                        >
                          {tok.text}
                        </span>
                      ) : (
                        <span key={idx}>{tok.text}</span>
                      )
                    )
                  : msg.text}
              </div>

              {msg.role === 'assistant' &&
                lang.supportsRomanization &&
                settings.showRomanization &&
                msg.romanization && <div className="msg-romanization">{msg.romanization}</div>}

              {msg.role === 'assistant' && settings.showTranslation && msg.translation && (
                <div className="msg-translation">{msg.translation}</div>
              )}

              {msg.role === 'assistant' && (
                <div className="msg-tools">
                  <button
                    className="tiny-btn"
                    onClick={() => handleSpeak(msg.id, msg.text)}
                    type="button"
                  >
                    {loadingAudioId === msg.id ? (
                      <Loader2 size={14} className="spin" />
                    ) : speakingMsgId === msg.id ? (
                      <VolumeX size={14} />
                    ) : (
                      <Volume2 size={14} />
                    )}
                    {loadingAudioId === msg.id
                      ? '合成中...'
                      : speakingMsgId === msg.id
                        ? '停止'
                        : '朗讀'}
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}

        {sending && (
          <div className="msg-row assistant">
            <div className="msg-bubble" style={{ color: '#94a3b8' }}>
              {character.name} 正在回覆中...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {latestSuggestions.length > 0 && !sending && (
        <div className="suggestions-bar" aria-label="建議回覆">
          {latestSuggestions.map((s, i) => (
            <button
              key={i}
              className="suggestion-chip"
              onClick={() => setInput(s)}
              type="button"
              title="點擊填入回覆框"
            >
              💡 {s}
            </button>
          ))}
        </div>
      )}

      <div className="composer">
        {sttAvailable && (
          <button
            className={`icon-btn mic-btn ${recording ? 'recording' : ''}`}
            onClick={handleToggleMic}
            title={recording ? '停止語音輸入' : '語音輸入'}
            type="button"
          >
            {recording ? <MicOff size={18} /> : <Mic size={18} />}
          </button>
        )}

        <textarea
          className="composer-input"
          rows={1}
          placeholder={`用${lang.label}回覆 ${character.name}...`}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
        />

        <button
          className="btn btn-primary"
          style={{ padding: '10px 12px' }}
          disabled={!input.trim() || sending}
          onClick={() => handleSend()}
          type="button"
        >
          <Send size={17} />
        </button>
      </div>

      {lookupWord && (
        <WordLookupModal
          word={lookupWord}
          language={character.language}
          settings={settings}
          loading={lookupLoading}
          error={lookupError}
          result={lookupResult}
          alreadySaved={alreadySaved}
          onSave={handleSaveVocab}
          onClose={() => setLookupWord(null)}
          onToast={onToast}
        />
      )}

      {showMemoryModal && (
        <MemoryModal
          character={character}
          notes={memoryNotes}
          canAutoSummarize={messages.some((m) => m.role === 'user')}
          onSave={(notes) => {
            onUpdateMemory(notes);
            onToast('已儲存角色長期記憶');
          }}
          onAutoSummarize={() =>
            summarizeCharacterMemory({
              apiKey: settings.apiKey,
              model: settings.model,
              character,
              existingNotes: memoryNotes,
              messages,
              nativeLanguage: settings.nativeLanguage,
            })
          }
          onClose={() => setShowMemoryModal(false)}
        />
      )}
    </>
  );
}
