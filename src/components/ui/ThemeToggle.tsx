import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../../lib/theme.tsx';

export function ThemeToggle({
  variant = 'icon',
  className = '',
}: {
  variant?: 'icon' | 'button';
  className?: string;
}) {
  const { isDark, toggleTheme } = useTheme();

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className={`inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 cursor-pointer whitespace-nowrap shrink-0 ${className}`}
      >
        {isDark ? <Sun size={15} className="text-[#FFC83D]" /> : <Moon size={15} className="text-[#1746A2]" />}
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={`w-9 h-9 rounded-xl inline-flex items-center justify-center border transition-all duration-200 cursor-pointer shrink-0 ${
        className ||
        'border-slate-200 dark:border-[#243563] bg-slate-50 dark:bg-[#16244F] text-[#1746A2] dark:text-[#FFC83D] hover:bg-slate-100 dark:hover:bg-[#1E3168]'
      }`}
    >
      {isDark ? <Sun size={17} /> : <Moon size={17} />}
    </button>
  );
}
