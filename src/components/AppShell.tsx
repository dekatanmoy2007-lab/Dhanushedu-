import React, { useState } from 'react';
import {
  Bell,
  LogOut,
  Menu,
  X,
  Phone,
  MapPin,
} from 'lucide-react';
import { CENTER_INFO } from '../shared/types.ts';
import { BrandLogo } from './ui/Modal.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { LanguageToggle } from './ui/LanguageSwitcher.tsx';
import { ThemeToggle } from './ui/ThemeToggle.tsx';
import { useLanguage } from '../lib/i18n.tsx';

export interface NavItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: React.ReactNode;
  badge?: number;
}

interface AppShellProps {
  roleLabel: string;
  userName: string;
  userSubtext: string;
  navItems: NavItem[];
  bottomNavItems?: NavItem[];
  activeTab: string;
  onSelectTab: (id: string) => void;
  unreadNotifications: number;
  onOpenNotifications: () => void;
  onOpenProfile?: () => void;
  onLogout: () => void;
  pageTitle: string;
  pageBreadcrumb: string;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  roleLabel,
  userName,
  userSubtext,
  navItems,
  bottomNavItems,
  activeTab,
  onSelectTab,
  unreadNotifications,
  onOpenNotifications,
  onOpenProfile,
  onLogout,
  pageTitle,
  pageBreadcrumb,
  headerAction,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { t } = useLanguage();

  const initials =
    userName
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || 'DT';

  const handleNav = (id: string) => {
    onSelectTab(id);
    setMobileMenuOpen(false);
  };

  const mobileTabs = bottomNavItems && bottomNavItems.length > 0 ? bottomNavItems.slice(0, 5) : navItems.slice(0, 5);

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-[#091026] text-[#101B3D] dark:text-slate-100 flex flex-col lg:flex-row transition-colors duration-200">
      {/* Desktop Deep Navy Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#101B3D] text-white z-30 shadow-xl shadow-[#101B3D]/15">
        {/* Brand Block */}
        <div className="h-[72px] px-5 flex items-center gap-3 border-b border-white/10 shrink-0">
          <div className="p-0.5 rounded-xl bg-white/95 shadow-sm shrink-0">
            <BrandLogo size={36} />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white leading-tight truncate tracking-wide">
              DHANUSH TUITION
            </p>
            <p className="text-[11px] text-[#36BDF8] truncate font-medium mt-0.5">
              {roleLabel}
            </p>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#1746A2] to-[#7545D6] text-white shadow-md shadow-[#1746A2]/35'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                <span className={active ? 'text-[#FFC83D]' : 'text-slate-400'}>{item.icon}</span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-[#FFC83D] text-[#101B3D] text-[11px] font-mono font-bold flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-4 border-t border-white/10 space-y-3 shrink-0 bg-[#0C1530]/60">
          <div className="text-[11px] text-slate-300/90 space-y-1">
            <p className="flex items-center gap-1.5">
              <MapPin size={12} className="text-[#36BDF8] shrink-0" />
              <span className="truncate">{CENTER_INFO.location}</span>
            </p>
            <p className="flex items-center gap-1.5 font-mono tabular-nums">
              <Phone size={12} className="text-[#FFC83D] shrink-0" />
              <span className="truncate">{CENTER_INFO.phones[0]}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle
              variant="button"
              className="flex-1 bg-white/10 hover:bg-white/15 text-white border border-white/15"
            />
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white/8 hover:bg-rose-500/20 border border-white/12 hover:border-rose-400/40 text-sm font-medium text-slate-100 hover:text-rose-200 transition-all duration-200 cursor-pointer"
          >
            <LogOut size={15} />
            {t('common.signOut')}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#101B3D]/60 backdrop-blur-[2px] lg:hidden transition-opacity"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Mobile Slide-Over Deep Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 bg-[#101B3D] text-white flex flex-col transform transition-transform duration-250 ease-out lg:hidden shadow-2xl ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-0.5 rounded-xl bg-white/95 shrink-0">
              <BrandLogo size={32} />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-white truncate">DHANUSH TUITION</p>
              <p className="text-[11px] text-[#36BDF8] truncate">{roleLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="w-10 h-10 inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-xl"
          >
            <X size={20} />
          </button>
        </div>

        {/* User Strip inside drawer */}
        <div className="mx-3 mt-3 p-3 rounded-xl bg-white/8 border border-white/10 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#36BDF8] to-[#7545D6] text-white text-xs font-bold flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{userName}</p>
            <p className="text-[11px] text-slate-300 truncate">{userSubtext}</p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm font-medium transition-all min-h-[44px] ${
                  active
                    ? 'bg-gradient-to-r from-[#1746A2] to-[#7545D6] text-white shadow-md'
                    : 'text-slate-300 hover:text-white hover:bg-white/8'
                }`}
              >
                <span className={active ? 'text-[#FFC83D]' : 'text-slate-400'}>{item.icon}</span>
                <span className="flex-1 text-left truncate">{item.label}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-md bg-[#FFC83D] text-[#101B3D] text-[11px] font-mono font-bold flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3 bg-[#0C1530]/60">
          <div className="flex items-center justify-between gap-2">
            <LanguageToggle compact />
            <ThemeToggle
              className="border-white/15 bg-white/10 text-[#FFC83D] hover:bg-white/20"
            />
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white/8 hover:bg-rose-500/20 border border-white/15 text-sm font-medium text-white transition-colors min-h-[44px]"
          >
            <LogOut size={15} />
            {t('common.signOut')}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:pl-64 min-w-0">
        {/* Top Bar (compact h-14 on mobile, h-16 on desktop) */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/90 dark:bg-[#101B3D]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-[#243563] px-3 sm:px-6 lg:px-8 flex items-center justify-between gap-3 transition-colors duration-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden w-10 h-10 -ml-1.5 inline-flex items-center justify-center rounded-xl text-[#101B3D] dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#192958] shrink-0"
            >
              <Menu size={20} />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                {pageBreadcrumb}
              </p>
              <h1 className="font-display font-bold text-base sm:text-lg text-[#101B3D] dark:text-white truncate leading-tight">
                {pageTitle}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {headerAction}
            <div className="hidden sm:inline-flex">
              <LanguageToggle compact />
            </div>
            <ThemeToggle />
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onOpenNotifications}
              aria-label="Notifications"
              className="relative w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#101B3D] dark:text-slate-200 bg-slate-50 dark:bg-[#16244F] border border-slate-200 dark:border-[#243563] hover:bg-slate-100 dark:hover:bg-[#1E3168] transition-colors cursor-pointer"
            >
              <Bell size={17} />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-r from-[#7545D6] to-[#1746A2] text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums shadow-sm ring-2 ring-white dark:ring-[#101B3D]">
                  {unreadNotifications > 9 ? '9+' : unreadNotifications}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenProfile ?? onOpenNotifications}
              className="hidden sm:flex items-center gap-2.5 pl-2.5 ml-1 border-l border-slate-200 dark:border-[#243563] hover:opacity-90 transition-opacity cursor-pointer text-left"
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#1746A2] to-[#7545D6] text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-sm ring-2 ring-[#36BDF8]/30">
                {initials}
              </div>
              <div className="min-w-0 max-w-[140px]">
                <p className="text-xs font-semibold text-[#101B3D] dark:text-white truncate leading-tight">
                  {userName}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                  {userSubtext}
                </p>
              </div>
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 max-w-[1440px] w-full mx-auto min-w-0 animate-fade-up">
          {children}
        </main>
      </div>

      {/* Professional Android/Mobile Fixed Bottom Navigation */}
      <nav
        aria-label="Primary mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#101B3D]/95 backdrop-blur-md border-t border-slate-200/90 dark:border-[#243563] pb-safe shadow-[0_-6px_24px_-12px_rgba(16,27,61,0.18)]"
      >
        <div
          className="grid items-center h-[58px] px-1"
          style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))` }}
        >
          {mobileTabs.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 h-full min-h-[44px] rounded-xl transition-all duration-150 ${
                  active
                    ? 'text-[#1746A2] dark:text-[#36BDF8]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-[#101B3D] dark:hover:text-white'
                }`}
              >
                <span
                  className={`relative inline-flex items-center justify-center w-9 h-7 rounded-xl transition-all duration-150 ${
                    active
                      ? 'bg-[#1746A2]/10 dark:bg-[#36BDF8]/15 text-[#1746A2] dark:text-[#36BDF8]'
                      : ''
                  }`}
                >
                  {item.icon}
                  {item.badge !== undefined && item.badge > 0 && (
                    <span className="absolute -top-0.5 right-0 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#FFC83D] text-[#101B3D] text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {item.badge > 9 ? '9+' : item.badge}
                    </span>
                  )}
                </span>
                <span
                  className={`text-[10px] leading-tight truncate max-w-full px-1 ${
                    active ? 'font-bold' : 'font-medium'
                  }`}
                >
                  {item.shortLabel ?? item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
