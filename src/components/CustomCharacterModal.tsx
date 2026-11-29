import { Camera, X } from 'lucide-react';
import { useRef, useState } from 'react';
import type { CharacterProfile, DifficultyLevel, KoreanPoliteness, LanguageCode } from '../types';
import { GEMINI_VOICE_OPTIONS } from '../types';
import { compressAvatarFile } from '../core/image';

interface CustomCharacterModalProps {
  onCreate: (character: CharacterProfile) => void;
  onClose: () => void;
}

const EMOJI_OPTIONS = ['🎭', '☕', '🎧', '✈️', '🍜', '📚', '💼', '🎸'];
const COLOR_OPTIONS = ['#6366f1', '#ec4899', '#10b981', '#f59e0b', '#06b6d4', '#8b5cf6'];

export function CustomCharacterModal({ onCreate, onClose }: CustomCharacterModalProps) {
  const [name, setName] = useState('');
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [roleTitle, setRoleTitle] = useState('');
  const [scenario, setScenario] = useState('');
  const [personality, setPersonality] = useState('');
  const [greetingDialogue, setGreetingDialogue] = useState('');
  const [avatarEmoji, setAvatarEmoji] = useState('🎭');
  const [avatarImage, setAvatarImage] = useState<string | undefined>(undefined);
  const [imageError, setImageError] = useState<string | null>(null);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('intermediate');
  const [politeness, setPoliteness] = useState<KoreanPoliteness>('polite');
  const [voiceName, setVoiceName] = useState<string>('Aoede');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (file: File) => {
    setImageError(null);
    try {
      const dataUrl = await compressAvatarFile(file);
      setAvatarImage(dataUrl);
    } catch (err) {
      setImageError(err instanceof Error ? err.message : '圖片處理失敗');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !scenario.trim()) return;

    const color = COLOR_OPTIONS[Math.floor(Math.random() * COLOR_OPTIONS.length)];
    const defaultGreeting =
      language === 'ko'
        ? '안녕하세요! 오늘 어떤 이야기를 나눠 볼까요?'
        : language === 'zh'
          ? '嗨！很高興認識你，今天想聊些什麼呢？'
          : "Hey! It's great to see you here. What's on your mind today?";
    const defaultTranslation =
      language === 'ko'
        ? '你好！今天想聊些什麼呢？'
        : language === 'zh'
          ? 'Hi! Nice to meet you, what would you like to talk about today?'
          : '嗨！很高興在這裡見到你。今天想聊些什麼？';

    const profile: CharacterProfile = {
      id: `custom-${Date.now()}`,
      name: name.trim(),
      avatarEmoji,
      avatarImage,
      accentColor: color,
      voiceName,
      language,
      scenario: scenario.trim(),
      roleTitle:
        roleTitle.trim() ||
        (language === 'ko' ? '韓文對話夥伴' : language === 'zh' ? '中文對話夥伴' : '英文對話夥伴'),
      personality: personality.trim() || '友善、健談、喜歡自然地引導對話並鼓勵練習。',
      greetingAction: `${name.trim()}微笑著看向你，準備好開始今天的對話。`,
      greetingDialogue: greetingDialogue.trim() || defaultGreeting,
      greetingTranslation: greetingDialogue.trim() ? '（自訂開場白）' : defaultTranslation,
      greetingRomanization:
        language === 'ko' && !greetingDialogue.trim()
          ? 'Annyeonghaseyo! Oneul eotteon iyagireul nanwo bolkkayo?'
          : undefined,
      defaultDifficulty: difficulty,
      defaultPoliteness: language === 'ko' ? politeness : undefined,
      isCustom: true,
    };

    onCreate(profile);
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="bottom-sheet" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.1rem' }}>建立自訂角色</h2>
          <button className="icon-btn" onClick={onClose} type="button">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label>角色頭像（可上傳圖片或選擇圖示）</label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
              <div
                className="char-avatar"
                style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}
              >
                {avatarImage ? (
                  <img src={avatarImage} alt="preview" className="char-avatar-img" />
                ) : (
                  avatarEmoji
                )}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => fileRef.current?.click()}
                >
                  <Camera size={15} />
                  上傳照片
                </button>
                {avatarImage && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setAvatarImage(undefined)}
                  >
                    清除圖片
                  </button>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileChange(file);
                  e.target.value = '';
                }}
              />
            </div>

            {imageError && <div className="hint" style={{ color: '#fca5a5' }}>{imageError}</div>}

            {!avatarImage && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {EMOJI_OPTIONS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    className={`icon-btn ${avatarEmoji === em ? 'active' : ''}`}
                    style={{ fontSize: '1.2rem' }}
                    onClick={() => setAvatarEmoji(em)}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="field">
            <label>角色名稱 *</label>
            <input
              className="input"
              placeholder="例如：Alex 或 서준 (Seojun)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field">
              <label>練習語言</label>
              <select
                className="select"
                value={language}
                onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              >
                <option value="en">🇺🇸 英文</option>
                <option value="ko">🇰🇷 韓文</option>
                <option value="zh">🇹🇼 中文</option>
              </select>
            </div>

            <div className="field">
              <label>預設難度</label>
              <select
                className="select"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
              >
                <option value="beginner">初級 (A1-A2)</option>
                <option value="intermediate">中級 (B1-B2)</option>
                <option value="advanced">進階 (C1)</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label>固定角色聲線（Gemini TTS）</label>
            <select
              className="select"
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
            >
              {GEMINI_VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          {language === 'ko' && (
            <div className="field">
              <label>韓文語氣</label>
              <select
                className="select"
                value={politeness}
                onChange={(e) => setPoliteness(e.target.value as KoreanPoliteness)}
              >
                <option value="polite">敬語（해요체・日常禮貌）</option>
                <option value="casual">平語（반말・朋友互動）</option>
                <option value="formal">正式敬語（합쇼체・職場）</option>
              </select>
            </div>
          )}

          <div className="field">
            <label>角色身分</label>
            <input
              className="input"
              placeholder="例如：面試官、健身教練、韓國室友"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
            />
          </div>

          <div className="field">
            <label>情境背景 *</label>
            <input
              className="input"
              placeholder="例如：明洞美妝店購物、軟體工程師英文面試"
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
              required
            />
          </div>

          <div className="field">
            <label>個性與說話風格</label>
            <textarea
              className="textarea"
              rows={2}
              placeholder="例如：親切有耐心、喜歡追問細節、偶爾開玩笑"
              value={personality}
              onChange={(e) => setPersonality(e.target.value)}
            />
          </div>

          <div className="field">
            <label>自訂開場白（選填）</label>
            <input
              className="input"
              placeholder="留空將自動使用預設開場白"
              value={greetingDialogue}
              onChange={(e) => setGreetingDialogue(e.target.value)}
            />
          </div>

          <button className="btn btn-primary" style={{ width: '100%', marginTop: 8 }} type="submit">
            建立並加入列表
          </button>
        </form>
      </div>
    </div>
  );
}
