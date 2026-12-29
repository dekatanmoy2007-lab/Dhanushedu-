import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  KeyRound,
  Lock,
  Smartphone,
  Eye,
  EyeOff,
  LogOut,
  Download,
  ExternalLink,
  Copy,
  Check,
  Trash2,
} from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import type { AppApkInfo, TeacherProfile } from '../../shared/types.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';

export function TeacherSecurityView({
  teacher,
  onUpdated,
  notify,
}: {
  teacher: TeacherProfile;
  onUpdated: (updated: TeacherProfile) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [permanentTeacherId, setPermanentTeacherId] = useState(
    teacher.permanentTeacherId ?? 'DTC-ADMIN-01',
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(false);
  const [saving, setSaving] = useState(false);

  // Android APK download link state
  const [apkInfo, setApkInfo] = useState<AppApkInfo | null>(null);
  const [apkUrl, setApkUrl] = useState('');
  const [apkVersion, setApkVersion] = useState('DhanushEdu Android App v1.0 (.APK)');
  const [apkNotes, setApkNotes] = useState('');
  const [apkSaving, setApkSaving] = useState(false);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);

  useEffect(() => {
    fetch('/api/app-apk')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { apk?: AppApkInfo } | null) => {
        if (d?.apk) {
          setApkInfo(d.apk);
          setApkUrl(d.apk.url ?? '');
          setApkVersion(d.apk.versionLabel ?? 'DhanushEdu Android App v1.0 (.APK)');
          setApkNotes(d.apk.notes ?? '');
        }
      })
      .catch(() => {});
  }, []);

  const handleSaveApkLink = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUrl = apkUrl.trim();
    if (!trimmedUrl) {
      notify('error', 'Paste a valid HTTPS APK download URL.');
      return;
    }
    try {
      const parsed = new URL(trimmedUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        notify('error', 'APK URL must start with https:// or http://');
        return;
      }
    } catch {
      notify('error', 'Enter a valid APK download URL starting with https://');
      return;
    }

    setApkSaving(true);
    try {
      const res = await apiJson<{ apk: AppApkInfo }>('/api/teacher/app-apk', {
        method: 'PUT',
        body: JSON.stringify({
          url: trimmedUrl,
          versionLabel: apkVersion.trim() || undefined,
          notes: apkNotes.trim() || undefined,
        }),
      });
      setApkInfo(res.apk);
      window.dispatchEvent(new CustomEvent('dtc-apk-updated'));
      notify('success', 'Direct APK download link saved! Students & parents can now download it.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save APK link.');
    } finally {
      setApkSaving(false);
    }
  };

  const handleRemoveApkLink = async () => {
    setApkSaving(true);
    try {
      const res = await apiJson<{ apk: AppApkInfo }>('/api/teacher/app-apk', {
        method: 'DELETE',
      });
      setApkInfo(res.apk);
      setApkUrl('');
      setApkNotes('');
      window.dispatchEvent(new CustomEvent('dtc-apk-updated'));
      notify('success', 'Direct APK download link removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to remove APK link.');
    } finally {
      setApkSaving(false);
    }
  };

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedAppUrl(true);
      window.setTimeout(() => setCopiedAppUrl(false), 2000);
      notify('success', 'App URL copied! Paste it into pwabuilder.com.');
    } catch {
      notify('error', 'Could not copy automatically. Copy the URL from your browser bar.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedId = permanentTeacherId.trim();
    if (trimmedId && !/^[a-zA-Z0-9._-]{4,40}$/.test(trimmedId)) {
      notify('error', 'Permanent Teacher ID must be 4–40 chars (letters, numbers, dot, underscore, hyphen).');
      return;
    }
    if (newPassword && newPassword.length < 6) {
      notify('error', 'Password must be at least 6 characters long.');
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      notify('error', 'New password and confirm password do not match.');
      return;
    }
    if (!trimmedId && !newPassword && !revokeOtherSessions) {
      notify('error', 'Update your Teacher ID, set a password, or select sign out other sessions.');
      return;
    }

    setSaving(true);
    try {
      const payload: {
        permanentTeacherId?: string;
        newPassword?: string;
        revokeOtherSessions?: boolean;
      } = {};
      if (trimmedId && trimmedId !== teacher.permanentTeacherId) {
        payload.permanentTeacherId = trimmedId;
      }
      if (newPassword) payload.newPassword = newPassword;
      if (revokeOtherSessions) payload.revokeOtherSessions = true;

      if (Object.keys(payload).length === 0) {
        notify('success', 'Settings are already up to date.');
        setSaving(false);
        return;
      }

      const res = await apiJson<{ teacher: TeacherProfile }>('/api/teacher/security', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      onUpdated(res.teacher);
      setNewPassword('');
      setConfirmPassword('');
      setRevokeOtherSessions(false);
      notify('success', 'Teacher security settings updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update security settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      {/* Permanent Lock Status */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Permanent Teacher Account Lock
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              Only this single registered Teacher account can access the Teacher/Admin dashboard. Students and other Google accounts are permanently blocked with HTTP 403.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500">Locked Google Email</p>
            <p className="font-mono text-xs font-medium text-slate-900 mt-1 break-all">
              {teacher.email}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Permanent Teacher ID</p>
            <p className="font-mono text-sm font-semibold text-[#1E3A8A] mt-0.5">
              {teacher.permanentTeacherId ?? 'Not set'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">ID + Password Login</p>
            <p className="text-sm font-semibold mt-0.5">
              {teacher.hasPasswordLogin ? (
                <span className="text-emerald-700">Enabled</span>
              ) : (
                <span className="text-amber-700">Google Only (Set password below)</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Permanent Teacher ID & Password Form */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2">
          <KeyRound size={18} className="text-[#1D4ED8]" />
          <h3 className="font-display font-semibold text-base text-slate-900">
            Configure Permanent Teacher ID & Password
          </h3>
        </div>

        <div>
          <label htmlFor="sec-teacher-id" className="block text-xs font-medium text-slate-700 mb-1.5">
            Permanent Teacher ID
          </label>
          <input
            id="sec-teacher-id"
            type="text"
            value={permanentTeacherId}
            onChange={(e) => setPermanentTeacherId(e.target.value)}
            placeholder="e.g. DTC-ADMIN-01"
            className="w-full max-w-sm h-10 px-3.5 rounded-lg border border-slate-300 bg-white font-mono text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            Use this permanent ID with your password on the Teacher / Admin login tab. Keep it private.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="sec-new-pwd" className="block text-xs font-medium text-slate-700 mb-1.5">
              {teacher.hasPasswordLogin ? 'Change Password (optional)' : 'Set Password (min 6 chars)'}
            </label>
            <div className="relative">
              <input
                id="sec-new-pwd"
                type={showPwd ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Minimum 6 characters"
                className="w-full h-10 pl-3.5 pr-10 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
              >
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="sec-confirm-pwd" className="block text-xs font-medium text-slate-700 mb-1.5">
              Confirm Password
            </label>
            <input
              id="sec-confirm-pwd"
              type={showPwd ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="Re-enter password"
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={revokeOtherSessions}
            onChange={(e) => setRevokeOtherSessions(e.target.checked)}
            className="w-4 h-4 accent-[#1D4ED8]"
          />
          <LogOut size={13} className="text-slate-500" />
          Sign out all other Permanent Teacher ID sessions on other devices
        </label>

        <div className="pt-3 border-t border-slate-100 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Lock size={15} />
            {saving ? 'Saving...' : 'Save Security Settings'}
          </button>
        </div>
      </form>

      {/* Install Android App / APK Download Link Management */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
              <Smartphone size={20} />
            </div>
            <div>
              <h3 className="font-display font-semibold text-base text-slate-900">
                Android App &amp; APK Download Option
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure a direct <span className="font-mono">.apk</span> download link for students and parents, or let them install directly from Chrome.
              </p>
            </div>
          </div>
          <PWAInstallButton showWhenInstalled />
        </div>

        <form onSubmit={handleSaveApkLink} className="space-y-4 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700">Direct APK Download Status</span>
            {apkInfo?.configured ? (
              <span className="font-semibold text-emerald-700">Active — Download APK button is live</span>
            ) : (
              <span className="font-medium text-amber-700">Not linked yet (Instant Web Install active)</span>
            )}
          </div>

          <div>
            <label htmlFor="apk-url" className="block text-xs font-medium text-slate-700 mb-1.5">
              Direct APK Download URL (Google Drive, GitHub Releases, Dropbox, etc.)
            </label>
            <input
              id="apk-url"
              type="url"
              required
              value={apkUrl}
              onChange={(e) => setApkUrl(e.target.value)}
              placeholder="https://example.com/DhanushEdu-v1.0.apk"
              className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="apk-version" className="block text-xs font-medium text-slate-700 mb-1.5">
                Display Title / Version
              </label>
              <input
                id="apk-version"
                type="text"
                maxLength={80}
                value={apkVersion}
                onChange={(e) => setApkVersion(e.target.value)}
                placeholder="DhanushEdu Android App v1.0 (.APK)"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label htmlFor="apk-notes" className="block text-xs font-medium text-slate-700 mb-1.5">
                Short Note (optional)
              </label>
              <input
                id="apk-notes"
                type="text"
                maxLength={240}
                value={apkNotes}
                onChange={(e) => setApkNotes(e.target.value)}
                placeholder="e.g. Android 8+ · Latest fees & exam updates"
                className="w-full h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={apkSaving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <Download size={14} />
              {apkSaving ? 'Saving...' : 'Save APK Link'}
            </button>
            {apkInfo?.configured && (
              <button
                type="button"
                onClick={handleRemoveApkLink}
                disabled={apkSaving}
                className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Trash2 size={14} />
                Remove Link
              </button>
            )}
          </div>
        </form>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <p className="text-xs font-semibold text-slate-800">How to Generate a Real Signed .APK (Free, 2 mins)</p>
          <ol className="list-decimal pl-5 space-y-1.5 text-xs text-slate-600 leading-relaxed">
            <li>
              <strong className="text-slate-900">Publish &amp; Copy URL:</strong> Publish this portal, then click <em>Copy App URL</em> below.
            </li>
            <li>
              <strong className="text-slate-900">Build on PWABuilder:</strong> Open <span className="font-mono font-medium text-[#1E3A8A]">pwabuilder.com</span>, paste your URL, choose <em>Package for Stores &rarr; Android</em>, and download the signed <span className="font-mono">.apk</span>.
            </li>
            <li>
              <strong className="text-slate-900">Share with Students:</strong> Upload that <span className="font-mono">.apk</span> to Google Drive (Anyone with link) or GitHub Releases and paste the download link above — the green <em>Download APK</em> button goes live on the login page and dashboard immediately.
            </li>
          </ol>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleCopyCurrentUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-slate-800"
            >
              {copiedAppUrl ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
              {copiedAppUrl ? 'App URL Copied' : 'Copy App URL'}
            </button>
            <a
              href="https://www.pwabuilder.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 bg-[#EFF6FF] hover:bg-blue-100 text-xs font-medium text-[#1E3A8A]"
            >
              Open PWABuilder
              <ExternalLink size={12} />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
