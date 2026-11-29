import { Download, Eye, EyeOff, KeyRound, RefreshCw, Settings as SettingsIcon, Sliders, Upload, Volume2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  AppSettings,
  DifficultyLevel,
  KoreanPoliteness,
  NativeLanguageCode,
  TtsEngine,
  UiLanguageCode,
} from '../types';
import { NATIVE_LANGUAGES, RECOMMENDED_MODELS, RECOMMENDED_TTS_MODELS } from '../types';
import { UI_LANGUAGE_META, UI_LANGUAGE_ORDER, t } from '../core/i18n';
import { UiLangButton } from './UiLangButton';

export const APP_VERSION = 'v6.0';

interface SettingsViewProps {
  settings: AppSettings;
  onToggleUiLanguage: () => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onForceRefresh: () => void;
}

export function SettingsView({
  settings,
  onToggleUiLanguage,
  onUpdate,
  onExportBackup,
  onImportBackup,
  onForceRefresh,
}: SettingsViewProps) {
  const [showKey, setShowKey] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <SettingsIcon size={20} color="#38bdf8" />
          {t(settings.uiLanguage, 'settings_title')}
        </h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <UiLangButton uiLanguage={settings.uiLanguage} onToggle={onToggleUiLanguage} />
          <span className="badge">{APP_VERSION}</span>
        </div>
      </header>

      <div className="scroll-content">
        <section className="card">
          <h3>
            <RefreshCw size={17} color="#38bdf8" />
            {t(settings.uiLanguage, 'settings_update_title')} ({APP_VERSION})
          </h3>
          <div className="field">
            <label>{t(settings.uiLanguage, 'settings_ui_lang')}</label>
            <select
              className="select"
              value={settings.uiLanguage}
              onChange={(e) => onUpdate({ uiLanguage: e.target.value as UiLanguageCode })}
            >
              {UI_LANGUAGE_ORDER.map((code) => (
                <option key={code} value={code}>
                  {UI_LANGUAGE_META[code].fullLabel}
                </option>
              ))}
            </select>
          </div>
          <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
            若手機版畫面異常或想立即套用最新更新，點此清除 PWA 快取並重新載入（不會刪除 API Key、對話與生字本）。
          </p>
          <button
            className="btn btn-secondary"
            style={{ width: '100%' }}
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true);
              onForceRefresh();
            }}
            type="button"
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} />
            {refreshing ? 'Refreshing...' : t(settings.uiLanguage, 'settings_force_refresh')}
          </button>
        </section>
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
            <Volume2 size={17} color="#f472b6" />
            語音朗讀引擎（TTS）
          </h3>

          <div className="field">
            <label>朗讀引擎</label>
            <select
              className="select"
              value={settings.ttsEngine}
              onChange={(e) => onUpdate({ ttsEngine: e.target.value as TtsEngine })}
            >
              <option value="gemini">Gemini 真人語音（推薦・手機最穩定自然）</option>
              <option value="browser">瀏覽器內建語音（免費免額度）</option>
            </select>
            <div className="hint">
              Gemini 語音已內建快取，重複點同一句不會重複計費；未設 Key 或離線時會自動改用瀏覽器語音。
            </div>
          </div>

          {settings.ttsEngine === 'gemini' && (
            <div className="field">
              <label>Gemini 語音模型</label>
              <select
                className="select"
                value={settings.ttsModel}
                onChange={(e) => onUpdate({ ttsModel: e.target.value })}
              >
                {RECOMMENDED_TTS_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          )}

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
          <h3>
            <Sliders size={17} color="#10b981" />
            母語與學習偏好
          </h3>

          <div className="field">
            <label>我的母語（AI 翻譯、糾錯與解說語言）</label>
            <select
              className="select"
              value={settings.nativeLanguage}
              onChange={(e) => onUpdate({ nativeLanguage: e.target.value as NativeLanguageCode })}
            >
              {NATIVE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.flag} {l.label}
                </option>
              ))}
            </select>
          </div>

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
            <span>顯示拼音（韓文羅馬拼音／中文漢語拼音）</span>
            <input
              type="checkbox"
              checked={settings.showRomanization}
              onChange={(e) => onUpdate({ showRomanization: e.target.checked })}
            />
          </div>
        </section>

        <section className="card">
          <h3>資料備份與還原（IndexedDB v2）</h3>
          <p className="hint" style={{ marginTop: 0, marginBottom: 12 }}>
            匯出檔案包含自訂角色、角色頭像、長期記憶、對話紀錄與生字本（不含 API Key），相容匯入 V1 與 V2 備份檔。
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
