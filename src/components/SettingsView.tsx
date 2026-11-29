import { Download, Eye, EyeOff, KeyRound, Settings as SettingsIcon, Sliders, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import type { AppSettings, DifficultyLevel, KoreanPoliteness } from '../types';
import { RECOMMENDED_MODELS } from '../types';

interface SettingsViewProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function SettingsView({
  settings,
  onUpdate,
  onExportBackup,
  onImportBackup,
}: SettingsViewProps) {
  const [showKey, setShowKey] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <SettingsIcon size={20} color="#38bdf8" />
          設定與備份
        </h1>
      </header>

      <div className="scroll-content">
        <section className="card">
          <h3>
            <KeyRound size={17} color="#818cf8" />
            Gemini API 設定（BYOK）
          </h3>
          <div className="field">
            <label>GEMINI_API_KEY</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input"
                type={showKey ? 'text' : 'password'}
                placeholder="貼上你的 Gemini API Key（AIza...）"
                value={settings.apiKey}
                onChange={(e) => onUpdate({ apiKey: e.target.value })}
                autoComplete="off"
              />
              <button
                className="icon-btn"
                onClick={() => setShowKey((s) => !s)}
                title={showKey ? '隱藏' : '顯示'}
                type="button"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <div className="hint">
              金鑰僅儲存在你目前瀏覽器的 localStorage，不會上傳至任何第三方伺服器，匯出備份時也會自動剔除。
            </div>
          </div>

          <div className="field">
            <label>對話模型</label>
            <select
              className="select"
              value={settings.model}
              onChange={(e) => onUpdate({ model: e.target.value })}
            >
              {RECOMMENDED_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        <section className="card">
          <h3>
            <Sliders size={17} color="#10b981" />
            學習與語音偏好
          </h3>

          <div className="field">
            <label>對話難度</label>
            <select
              className="select"
              value={settings.difficulty}
              onChange={(e) => onUpdate({ difficulty: e.target.value as DifficultyLevel })}
            >
              <option value="beginner">初級（短句、高頻日常詞彙）</option>
              <option value="intermediate">中級（自然口語、常用片語）</option>
              <option value="advanced">進階（母語者細膩表達與幽默）</option>
            </select>
          </div>

          <div className="field">
            <label>韓文預設敬語等級</label>
            <select
              className="select"
              value={settings.koreanPoliteness}
              onChange={(e) => onUpdate({ koreanPoliteness: e.target.value as KoreanPoliteness })}
            >
              <option value="polite">敬語（해요체・最常用）</option>
              <option value="casual">平語（반말・朋友）</option>
              <option value="formal">正式敬語（합쇼체・職場）</option>
            </select>
          </div>

          <div className="toggle-row">
            <span>預設顯示中文翻譯</span>
            <input
              type="checkbox"
              checked={settings.showTranslation}
              onChange={(e) => onUpdate({ showTranslation: e.target.checked })}
            />
          </div>

          <div className="toggle-row">
            <span>韓文顯示羅馬拼音</span>
            <input
              type="checkbox"
              checked={settings.showRomanization}
              onChange={(e) => onUpdate({ showRomanization: e.target.checked })}
            />
          </div>

          <div className="toggle-row">
            <span>AI 回覆後自動朗讀</span>
            <input
              type="checkbox"
              checked={settings.autoSpeak}
              onChange={(e) => onUpdate({ autoSpeak: e.target.checked })}
            />
          </div>

          <div className="field" style={{ marginTop: 10 }}>
            <label>語音朗讀語速：{settings.speechRate.toFixed(2)}x</label>
            <input
              type="range"
              min="0.65"
              max="1.3"
              step="0.05"
              style={{ width: '100%' }}
              value={settings.speechRate}
              onChange={(e) => onUpdate({ speechRate: parseFloat(e.target.value) })}
            />
          </div>
        </section>

        <section className="card">
          <h3>資料備份與還原（IndexedDB）</h3>
          <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
            匯出檔案包含自訂角色、對話紀錄與生字本（不含 API Key），匯入時採非破壞性合併。
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <button className="btn btn-secondary" onClick={onExportBackup} type="button">
              <Download size={16} />
              匯出 JSON
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => fileRef.current?.click()}
              type="button"
            >
              <Upload size={16} />
              匯入合併
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onImportBackup(file);
                e.target.value = '';
              }
            }}
          />
        </section>
      </div>
    </>
  );
}
