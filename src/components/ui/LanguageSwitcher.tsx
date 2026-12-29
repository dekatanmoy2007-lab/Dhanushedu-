import { Languages } from 'lucide-react';
import { useLanguage, type AppLanguage } from '../../lib/i18n.tsx';

interface LanguageToggleProps {
  value?: AppLanguage;
  onChange?: (lang: AppLanguage) => void;
  compact?: boolean;
  label?: string;
}

const OPTIONS: Array<{ code: AppLanguage; full: string; short: string }> = [
  { code: 'en', full: 'English', short: 'EN' },
  { code: 'as', full: 'অসমীয়া', short: 'অসমীয়া' },
  { code: 'hi', full: 'हिन्दी', short: 'हिन्दी' },
];

export function LanguageToggle({ value, onChange, compact = false, label }: LanguageToggleProps) {
  const { lang, setLang } = useLanguage();
  const activeLang = value ?? lang;
  const handleSelect = onChange ?? setLang;

  return (
    <div className="inline-flex items-center gap-1.5 shrink-0 flex-wrap">
      {label && (
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 whitespace-nowrap">
          <Languages size={13} className="text-[#1746A2] dark:text-[#36BDF8]" />
          {label}
        </span>
      )}
      <div
        role="group"
        aria-label={label ?? 'Language'}
        className={`inline-flex items-center p-0.5 rounded-xl border border-slate-200 dark:border-[#243563] bg-slate-100 dark:bg-[#16244F] ${
          compact ? 'h-9' : 'h-9'
        }`}
      >
        {OPTIONS.map((opt) => (
          <button
            key={opt.code}
            type="button"
            onClick={() => handleSelect(opt.code)}
            className={`${compact ? 'px-2' : 'px-2.5'} py-1 text-[11px] font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              activeLang === opt.code
                ? 'bg-gradient-to-r from-[#1746A2] to-[#7545D6] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-[#101B3D] dark:hover:text-white'
            }`}
          >
            {compact ? opt.short : opt.full}
          </button>
        ))}
      </div>
    </div>
  );
}
