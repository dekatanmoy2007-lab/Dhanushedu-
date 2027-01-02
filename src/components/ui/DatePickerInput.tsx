import React, { useRef } from 'react';
import { Calendar, X } from 'lucide-react';
import { formatDateShort } from '../../lib/format.ts';

interface DatePickerInputProps {
  value: string;
  onChange: (isoDate: string) => void;
  required?: boolean;
  min?: string;
  max?: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  name?: string;
  ariaLabel?: string;
}

/**
 * Cross-platform date picker (mobile & desktop) that ALWAYS displays dates
 * in DD/MM/YY format regardless of browser/OS locale while keeping the
 * underlying value as ISO YYYY-MM-DD for API and database compatibility.
 */
export function DatePickerInput({
  value,
  onChange,
  required = false,
  min,
  max,
  disabled = false,
  placeholder = 'DD/MM/YY',
  className = 'h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900',
  id,
  name,
  ariaLabel,
}: DatePickerInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    if (disabled) return;
    const el = inputRef.current;
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
      } else {
        el.focus();
        el.click();
      }
    } catch {
      el.focus();
    }
  };

  const displayText = value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDateShort(value) : '';

  return (
    <div
      className={`relative inline-flex items-center justify-between gap-2 select-none transition-shadow focus-within:ring-2 focus-within:ring-[#2563EB]/25 focus-within:border-[#2563EB] ${
        disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`}
      onClick={openPicker}
    >
      <span
        className={`font-mono tabular-nums truncate pointer-events-none ${
          displayText ? '' : 'text-slate-400 dark:text-slate-500'
        }`}
      >
        {displayText || placeholder}
      </span>

      <div className="flex items-center gap-1 shrink-0">
        {!required && Boolean(value) && !disabled && (
          <button
            type="button"
            aria-label="Clear date"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="relative z-20 p-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-[#1E3168] text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        )}
        <Calendar size={14} className="text-slate-400 dark:text-slate-400 pointer-events-none" />
      </div>

      {/* Native picker overlay guarantees native calendar sheet on Android/iOS and Chrome/Edge/Safari desktop */}
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="date"
        required={required}
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        aria-label={ariaLabel ?? placeholder}
        onChange={(e) => onChange(e.target.value)}
        onClick={(e) => {
          e.stopPropagation();
          try {
            if (typeof e.currentTarget.showPicker === 'function') {
              e.currentTarget.showPicker();
            }
          } catch {
            // Safari/older browsers open natively on click
          }
        }}
        className="absolute inset-0 z-10 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
        tabIndex={0}
      />
    </div>
  );
}
