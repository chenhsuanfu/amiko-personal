import {
  BookMarked,
  Check,
  Copy,
  Download,
  Edit3,
  FileUp,
  Languages,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type {
  AppSettings,
  NativeLanguageCode,
  TranslationCorrection,
  TranslationParagraph,
  TranslationRecord,
} from '../types';
import { NATIVE_LANGUAGES, getNativeLanguageOption } from '../types';
import { translateTextWithMemory } from '../core/gemini';
import { t } from '../core/i18n';
import { normalizeCorrectionEntry } from '../core/translate';
import { UiLangButton } from './UiLangButton';

interface TranslateViewProps {
  settings: AppSettings;
  onToggleUiLanguage: () => void;
  corrections: TranslationCorrection[];
  history: TranslationRecord[];
  onSaveCorrection: (item: TranslationCorrection) => void;
  onImportCorrections: (items: TranslationCorrection[]) => void;
  onDeleteCorrection: (id: string) => void;
  onSaveRecord: (record: TranslationRecord) => void;
  onDeleteRecord: (id: string) => void;
  onToast: (msg: string) => void;
}

export function TranslateView({
  settings,
  onToggleUiLanguage,
  corrections,
  history,
  onSaveCorrection,
  onImportCorrections,
  onDeleteCorrection,
  onSaveRecord,
  onDeleteRecord,
  onToast,
}: TranslateViewProps) {
  const [subTab, setSubTab] = useState<'translate' | 'memory'>('translate');
  const [rawText, setRawText] = useState('');
  const [targetLang, setTargetLang] = useState<NativeLanguageCode>(settings.nativeLanguage);
  const [loading, setLoading] = useState(false);
  const [activeRecord, setActiveRecord] = useState<TranslationRecord | null>(history[0] ?? null);

  // Inline paragraph edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editNote, setEditNote] = useState('');

  // Manual glossary add state
  const [manualSource, setManualSource] = useState('');
  const [manualPreferred, setManualPreferred] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [pasteJsonDraft, setPasteJsonDraft] = useState('');

  const uploadTextRef = useRef<HTMLInputElement | null>(null);
  const importCorrRef = useRef<HTMLInputElement | null>(null);

  const extractionPromptTemplate = `你是一位專業翻譯記憶庫整理專家。請閱讀我接下來提供的「過去翻譯紀錄（包含原文與我最終滿意的譯文）」，幫我萃取出值得長期記住的專有名詞對照、慣用語與翻譯風格修正規則，並**只輸出純 JSON**（不要加任何多餘說明），格式必須完全符合以下 Amiko 規格：

\`\`\`json
{
  "type": "amiko-translation-corrections",
  "version": 1,
  "corrections": [
    {
      "sourceText": "原文詞彙或關鍵句（500字內）",
      "aiTranslation": "常見但不夠理想的直譯（可留空字串）",
      "userCorrection": "我偏好的最終譯法",
      "targetLanguage": "${targetLang}",
      "note": "簡短備註使用情境或語氣偏好（選填）"
    }
  ]
}
\`\`\`

規則：
1. targetLanguage 請依目標語言填寫 "zh-TW"、"en"、"ko" 或 "ja"。
2. 只萃取具代表性且可重複套用的術語或句型（建議 5～30 條），避免把整篇無關內文塞進來。
3. 請先閱讀以下我的過去翻譯紀錄並產出 JSON：
（請在此貼上你的過去翻譯紀錄）`;

  const handleCopyExtractionPrompt = () => {
    navigator.clipboard
      ?.writeText(extractionPromptTemplate)
      .then(() => onToast('已複製專用提示詞！請貼給 Gemini 並附上你的過去翻譯紀錄'))
      .catch(() => onToast('複製失敗，請手動選取複製'));
  };

  const handleImportPastedJson = () => {
    const raw = pasteJsonDraft.trim();
    if (!raw) return;
    try {
      const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const cleaned = fenced?.[1] ? fenced[1].trim() : raw;
      const parsed = JSON.parse(cleaned) as {
        corrections?: Array<{
          sourceText?: string;
          aiTranslation?: string;
          userCorrection?: string;
          targetLanguage?: NativeLanguageCode;
          note?: string;
        }>;
      };
      if (!Array.isArray(parsed.corrections) || parsed.corrections.length === 0) {
        throw new Error('找不到有效的 corrections 陣列');
      }
      const normalized = parsed.corrections
        .filter((c) => c.sourceText?.trim() && c.userCorrection?.trim())
        .map((c) =>
          normalizeCorrectionEntry({
            sourceText: c.sourceText!,
            aiTranslation: c.aiTranslation ?? '',
            userCorrection: c.userCorrection!,
            targetLanguage: c.targetLanguage ?? targetLang,
            note: c.note,
          })
        );
      if (normalized.length === 0) {
        throw new Error('沒有可匯入的有效條目');
      }
      onImportCorrections(normalized);
      setPasteJsonDraft('');
      onToast(`成功匯入 ${normalized.length} 條個人修正記憶！`);
    } catch (err) {
      onToast(err instanceof Error ? `JSON 解析失敗：${err.message}` : 'JSON 格式不正確');
    }
  };

  const handleFileUpload = async (file: File) => {
    try {
      const content = await file.text();
      setRawText(content);
      onToast(`已載入檔案「${file.name}」`);
    } catch {
      onToast('讀取文字檔失敗');
    }
  };

  const handleTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawText.trim() || loading) return;

    setLoading(true);
    try {
      const res = await translateTextWithMemory({
        apiKey: settings.apiKey,
        model: settings.model,
        rawText,
        targetLanguage: targetLang,
        allCorrections: corrections,
      });

      const record: TranslationRecord = {
        id: `tr-${Date.now()}`,
        title: res.title,
        targetLanguage: targetLang,
        paragraphs: res.paragraphs,
        summary: res.summary,
        usedCorrectionsCount: res.usedCorrectionsCount,
        createdAt: Date.now(),
      };
      setActiveRecord(record);
      onSaveRecord(record);
      onToast(
        res.usedCorrectionsCount > 0
          ? `翻譯完成（已參考 ${res.usedCorrectionsCount} 條個人修正記憶）`
          : '翻譯與摘要已完成'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : '翻譯失敗，請稍後重試');
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (p: TranslationParagraph) => {
    setEditingId(p.id);
    setEditDraft(p.translated);
    setEditNote('');
  };

  const commitEditAndRemember = (p: TranslationParagraph) => {
    if (!activeRecord || !editDraft.trim()) return;
    const updatedText = editDraft.trim();

    // Save into personal correction memory
    const corr = normalizeCorrectionEntry({
      sourceText: p.source,
      aiTranslation: p.translated,
      userCorrection: updatedText,
      targetLanguage: activeRecord.targetLanguage,
      note: editNote.trim() || undefined,
    });
    onSaveCorrection(corr);

    // Update active record in place
    const updatedRecord: TranslationRecord = {
      ...activeRecord,
      paragraphs: activeRecord.paragraphs.map((item) =>
        item.id === p.id ? { ...item, translated: updatedText, edited: true } : item
      ),
    };
    setActiveRecord(updatedRecord);
    onSaveRecord(updatedRecord);
    setEditingId(null);
    onToast('已更新譯文並存入修正記憶庫，下次翻譯將自動參考');
  };

  const handleAddManualCorrection = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualSource.trim() || !manualPreferred.trim()) return;
    const entry = normalizeCorrectionEntry({
      sourceText: manualSource,
      aiTranslation: '(手動術語偏好)',
      userCorrection: manualPreferred,
      targetLanguage: targetLang,
      note: manualNote.trim() || undefined,
    });
    onSaveCorrection(entry);
    setManualSource('');
    setManualPreferred('');
    setManualNote('');
    onToast('已新增個人翻譯偏好');
  };

  const handleExportCorrections = () => {
    const payload = {
      type: 'amiko-translation-corrections',
      version: 1,
      exportedAt: new Date().toISOString(),
      corrections,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amiko-corrections-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('已匯出修正記憶檔');
  };

  const handleImportCorrectionsFile = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as { corrections?: TranslationCorrection[] };
      if (!Array.isArray(parsed.corrections)) {
        throw new Error('檔案格式錯誤');
      }
      onImportCorrections(parsed.corrections);
      onToast(`已匯入 ${parsed.corrections.length} 條修正記憶`);
    } catch {
      onToast('匯入修正檔失敗，請確認格式');
    }
  };

  const copyAllTranslation = () => {
    if (!activeRecord) return;
    const text = activeRecord.paragraphs.map((p) => p.translated).join('\n\n');
    navigator.clipboard?.writeText(text).then(() => onToast('已複製全部譯文'));
  };

  return (
    <>
      <header className="top-header">
        <h1 className="top-title">
          <Languages size={20} color="#34d399" />
          {t(settings.uiLanguage, 'translate_title')}
        </h1>
        <UiLangButton uiLanguage={settings.uiLanguage} onToggle={onToggleUiLanguage} />
      </header>

      <div className="scroll-content">
        <div className="pill-row">
          <button
            className={`pill ${subTab === 'translate' ? 'active' : ''}`}
            onClick={() => setSubTab('translate')}
            type="button"
          >
            {t(settings.uiLanguage, 'translate_tab_main')}
          </button>
          <button
            className={`pill ${subTab === 'memory' ? 'active' : ''}`}
            onClick={() => setSubTab('memory')}
            type="button"
          >
            <BookMarked size={13} style={{ marginRight: 4, verticalAlign: 'middle' }} />
            {t(settings.uiLanguage, 'translate_tab_memory')} ({corrections.length})
          </button>
        </div>

        {subTab === 'translate' ? (
          <>
            <section className="card">
              <form onSubmit={handleTranslate}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <select
                    aria-label="翻譯目標語言"
                    className="select"
                    style={{ width: 'auto', padding: '6px 10px', fontSize: '0.84rem' }}
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as NativeLanguageCode)}
                  >
                    {NATIVE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        譯成 {l.flag} {l.label}
                      </option>
                    ))}
                  </select>

                  <button
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '0.8rem' }}
                    onClick={() => uploadTextRef.current?.click()}
                    type="button"
                  >
                    <FileUp size={14} />
                    上傳文字檔
                  </button>
                  <input
                    ref={uploadTextRef}
                    type="file"
                    accept=".txt,.md,.srt,.vtt,text/plain"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFileUpload(file);
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="field">
                  <textarea
                    className="textarea"
                    rows={4}
                    placeholder="貼上需要翻譯的文章、筆記或字幕（空行自動分段，支援後續逐段修正並記住你的翻譯偏好）..."
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                  />
                </div>

                <button
                  className="btn btn-primary"
                  style={{ width: '100%' }}
                  disabled={!rawText.trim() || loading}
                  type="submit"
                >
                  {loading ? <Loader2 size={16} className="spin" /> : <Sparkles size={16} />}
                  {loading ? '正在參考修正記憶並翻譯中...' : '開始翻譯並產出摘要'}
                </button>
              </form>
            </section>

            {activeRecord && (
              <>
                <section className="card" style={{ borderColor: 'rgba(52, 211, 153, 0.35)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                    <h3 style={{ margin: 0 }}>📌 重點摘要</h3>
                    <button className="tiny-btn" onClick={copyAllTranslation} type="button">
                      <Copy size={13} />
                      複製譯文
                    </button>
                  </div>
                  <div style={{ whiteSpace: 'pre-line', fontSize: '0.88rem', color: '#e2e8f0' }}>
                    {activeRecord.summary || '（無摘要）'}
                  </div>
                  {activeRecord.usedCorrectionsCount > 0 && (
                    <div className="hint" style={{ color: '#6ee7b7', marginTop: 8 }}>
                      ✓ 本次翻譯已自動套用 {activeRecord.usedCorrectionsCount} 條個人修正記憶
                    </div>
                  )}
                </section>

                <div style={{ marginBottom: 14 }}>
                  {activeRecord.paragraphs.map((p, idx) => (
                    <div key={p.id} className="card" style={{ padding: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span className="badge">段落 {idx + 1}</span>
                        {editingId !== p.id && (
                          <button className="tiny-btn" onClick={() => startEdit(p)} type="button">
                            <Edit3 size={12} />
                            {p.edited ? '再次修正' : '修正並記住'}
                          </button>
                        )}
                      </div>

                      <div className="hint" style={{ color: '#94a3b8', marginBottom: 8, fontSize: '0.83rem' }}>
                        {p.source}
                      </div>

                      {editingId === p.id ? (
                        <div>
                          <textarea
                            className="textarea"
                            rows={3}
                            value={editDraft}
                            onChange={(e) => setEditDraft(e.target.value)}
                          />
                          <input
                            className="input"
                            style={{ marginTop: 8, fontSize: '0.82rem' }}
                            placeholder="備註原因（選填，例如：此專有名詞固定用此譯法）"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                          />
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
                            <button
                              className="btn btn-secondary"
                              onClick={() => setEditingId(null)}
                              type="button"
                            >
                              取消
                            </button>
                            <button
                              className="btn btn-primary"
                              onClick={() => commitEditAndRemember(p)}
                              type="button"
                            >
                              <Check size={14} />
                              儲存並記住修正
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.94rem', color: '#f8fafc' }}>
                          {p.translated}
                          {p.edited && (
                            <span className="badge" style={{ marginLeft: 8, color: '#6ee7b7' }}>
                              已個人化修正
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}

            {history.length > 0 && (
              <section>
                <h3 style={{ margin: '10px 2px 8px', fontSize: '0.9rem', color: '#cbd5e1' }}>
                  最近翻譯紀錄 ({history.length}/30)
                </h3>
                {history.map((rec) => (
                  <div
                    key={rec.id}
                    className="card"
                    style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, cursor: 'pointer' }}
                    onClick={() => setActiveRecord(rec)}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {rec.title}
                      </div>
                      <div className="hint" style={{ margin: 0 }}>
                        {getNativeLanguageOption(rec.targetLanguage).flag} {rec.paragraphs.length} 段・
                        {new Date(rec.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <button
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (activeRecord?.id === rec.id) setActiveRecord(null);
                        onDeleteRecord(rec.id);
                      }}
                      type="button"
                    >
                      <Trash2 size={14} color="#fca5a5" />
                    </button>
                  </div>
                ))}
              </section>
            )}
          </>
        ) : (
          <>
            <section className="card" style={{ borderColor: 'rgba(129, 140, 248, 0.4)' }}>
              <h3>
                <Sparkles size={16} color="#a5b4fc" />
                用 Gemini 從過去翻譯紀錄萃取記憶
              </h3>
              <p className="hint" style={{ marginTop: 0, marginBottom: 10 }}>
                ① 點下方複製專用提示詞 → ② 貼給 Gemini 並附上你過去的翻譯紀錄 → ③ 把 Gemini 產出的 JSON 直接貼回下方匯入！
              </p>
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginBottom: 12 }}
                onClick={handleCopyExtractionPrompt}
                type="button"
              >
                <Copy size={15} />
                一鍵複製「整理修正記憶庫」專用提示詞
              </button>

              <div className="field">
                <label>直接貼上 Gemini 產出的 JSON 匯入（免存檔）</label>
                <textarea
                  className="textarea"
                  rows={3}
                  placeholder='貼上 Gemini 回傳的 { "type": "amiko-translation-corrections", ... }'
                  value={pasteJsonDraft}
                  onChange={(e) => setPasteJsonDraft(e.target.value)}
                />
              </div>
              <button
                className="btn btn-secondary"
                style={{ width: '100%' }}
                disabled={!pasteJsonDraft.trim()}
                onClick={handleImportPastedJson}
                type="button"
              >
                <Upload size={15} />
                解析並匯入上方 JSON
              </button>
            </section>

            <section className="card">
              <h3>
                <Plus size={16} color="#34d399" />
                手動新增術語／翻譯偏好
              </h3>
              <form onSubmit={handleAddManualCorrection}>
                <div className="field">
                  <label>目標語言</label>
                  <select
                    className="select"
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value as NativeLanguageCode)}
                  >
                    {NATIVE_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {l.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>原文詞彙或句子 *</label>
                  <input
                    className="input"
                    placeholder="例如：Prompt 或 Agent"
                    value={manualSource}
                    onChange={(e) => setManualSource(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>希望翻成的譯文 *</label>
                  <input
                    className="input"
                    placeholder="例如：提示詞 或 代理"
                    value={manualPreferred}
                    onChange={(e) => setManualPreferred(e.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label>備註（選填）</label>
                  <input
                    className="input"
                    placeholder="例如：技術文件統一用詞"
                    value={manualNote}
                    onChange={(e) => setManualNote(e.target.value)}
                  />
                </div>
                <button className="btn btn-primary" style={{ width: '100%' }} type="submit">
                  加入修正記憶庫
                </button>
              </form>
            </section>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 14 }}>
              <button className="btn btn-secondary" onClick={handleExportCorrections} type="button">
                <Download size={15} />
                匯出修正檔
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => importCorrRef.current?.click()}
                type="button"
              >
                <Upload size={15} />
                匯入修正檔
              </button>
              <input
                ref={importCorrRef}
                type="file"
                accept="application/json"
                style={{ display: 'none' }}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportCorrectionsFile(f);
                  e.target.value = '';
                }}
              />
            </div>

            {corrections.length === 0 ? (
              <div className="card" style={{ textAlign: 'center', padding: 24, color: '#94a3b8' }}>
                還沒有修正紀錄。在翻譯結果點擊「修正並記住」或上方手動新增術語，AI 下次翻譯就會自動參考！
              </div>
            ) : (
              corrections.map((c) => (
                <div key={c.id} className="card" style={{ padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <span className="badge" style={{ marginBottom: 6, display: 'inline-block' }}>
                        → {getNativeLanguageOption(c.targetLanguage).flag}{' '}
                        {getNativeLanguageOption(c.targetLanguage).label}
                      </span>
                      <div className="hint" style={{ color: '#cbd5e1' }}>
                        原文：{c.sourceText}
                      </div>
                      <div style={{ color: '#6ee7b7', fontWeight: 600, fontSize: '0.9rem', marginTop: 4 }}>
                        偏好：{c.userCorrection}
                      </div>
                      {c.note && <div className="hint">備註：{c.note}</div>}
                    </div>
                    <button
                      className="icon-btn"
                      style={{ width: 30, height: 30 }}
                      onClick={() => onDeleteCorrection(c.id)}
                      type="button"
                    >
                      <Trash2 size={14} color="#fca5a5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </>
        )}
      </div>
    </>
  );
}
