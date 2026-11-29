import { Globe } from 'lucide-react';
import type { UiLanguageCode } from '../types';
import { UI_LANGUAGE_META } from '../core/i18n';

interface UiLangButtonProps {
  uiLanguage: UiLanguageCode;
  onToggle: () => void;
}

export function UiLangButton({ uiLanguage, onToggle }: UiLangButtonProps) {
  const meta = UI_LANGUAGE_META[uiLanguage] ?? UI_LANGUAGE_META['zh-TW'];
  return (
    <button
      className="tiny-btn"
      style={{
        padding: '6px 9px',
        fontSize: '0.78rem',
        fontWeight: 600,
        color: '#e0e7ff',
        border: '1px solid var(--border)',
      }}
      onClick={onToggle}
      title="切換介面語言 (中 / EN / 한)"
      type="button"
    >
      <Globe size={13} color="#818cf8" />
      {meta.shortLabel}
    </button>
  );
}
