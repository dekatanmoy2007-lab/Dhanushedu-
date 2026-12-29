import { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Smartphone,
  Share,
  X,
  Copy,
  Check,
  ExternalLink,
  PackageCheck,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import type { AppApkInfo } from '../shared/types.ts';

function isSafeHttpUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function PWAInstallButton({
  compact = false,
  showWhenInstalled = false,
}: {
  compact?: boolean;
  showWhenInstalled?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [apk, setApk] = useState<AppApkInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const loadApk = useCallback(() => {
    fetch('/api/app-apk')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { apk?: AppApkInfo } | null) => {
        if (d?.apk) setApk(d.apk);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadApk();
    const handler = () => loadApk();
    window.addEventListener('dtc-apk-updated', handler);
    return () => window.removeEventListener('dtc-apk-updated', handler);
  }, [loadApk]);

  if (isInstalled && !showWhenInstalled && !apk?.configured) return null;

  const hasValidApkLink = Boolean(apk?.configured && apk.url && isSafeHttpUrl(apk.url));
  const currentAppUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    if (!currentAppUrl) return;
    try {
      await navigator.clipboard.writeText(currentAppUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  const handleInstantInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') setGuideOpen(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          loadApk();
          setGuideOpen(true);
        }}
        className={`inline-flex items-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${
          hasValidApkLink
            ? 'bg-emerald-600 hover:bg-emerald-700 text-white border border-emerald-600 shadow-xs'
            : isInstallable
              ? 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white border border-[#1D4ED8] shadow-xs'
              : 'border border-blue-200 bg-blue-50 hover:bg-blue-100 text-[#1E3A8A]'
        } ${compact ? 'px-2.5 py-1.5 text-xs' : 'px-3.5 py-2 text-xs'}`}
        title="Install Full-Screen App (No Browser Bar)"
      >
        {isInstallable && !hasValidApkLink ? <Smartphone size={14} /> : <Download size={14} />}
        <span>
          {hasValidApkLink
            ? compact
              ? 'APK'
              : 'Download APK'
            : isInstallable
              ? compact
                ? 'Install'
                : 'Install App'
              : compact
                ? 'App'
                : 'Install App'}
        </span>
      </button>

      {guideOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0">
                  <Smartphone size={20} />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-base text-slate-900">
                    Download Android App (.APK)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Dhanush Tuition Center · Android, iPhone &amp; Desktop
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X size={18} />
              </button>
            </div>

            {/* Direct APK Download Option (when configured by Teacher) */}
            {hasValidApkLink && apk?.url && (
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                  <PackageCheck size={17} className="text-emerald-600 shrink-0" />
                  <span>{apk.versionLabel || 'DhanushEdu Android App (.APK)'}</span>
                </div>
                {apk.notes && (
                  <p className="text-xs text-emerald-800 leading-relaxed">{apk.notes}</p>
                )}
                <a
                  href={apk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  download
                  className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition-colors"
                >
                  <Download size={16} />
                  Download .APK File
                  <ExternalLink size={13} />
                </a>
                <p className="text-[11px] text-emerald-700">
                  After downloading on Android, tap the file and allow &ldquo;Install unknown apps&rdquo; if prompted.
                </p>
              </div>
            )}

            {/* Instant App Install (PWA) */}
            {isIOS ? (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs text-slate-700 leading-relaxed">
                <p className="font-semibold text-slate-900">Install on iPhone / iPad (Safari)</p>
                <ol className="list-decimal pl-5 space-y-1 text-slate-600">
                  <li>
                    Tap the{' '}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Share size={12} /> Share
                    </strong>{' '}
                    button in Safari.
                  </li>
                  <li>
                    Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="text-slate-900">Add</strong> to place DhanushEdu on your phone.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <p className="font-semibold text-slate-900">
                  {hasValidApkLink ? 'Option 2: Instant Install (No APK download needed)' : 'Instant Android Install (Works Right Now)'}
                </p>
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={handleInstantInstall}
                    className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-semibold transition-colors"
                  >
                    <Smartphone size={16} />
                    Install Full-Screen App (No Browser Bar)
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    <p>
                      Open this portal directly in <strong className="text-slate-900">Google Chrome on Android</strong>, tap the menu (&#8942;) in the top right, and choose{' '}
                      <strong className="text-slate-900">Install app</strong> (not just &ldquo;Create shortcut&rdquo;). It launches full-screen as <strong className="text-slate-900">DhanushEdu</strong> with <strong>no Chrome bar at the top</strong>.
                    </p>
                    <p className="text-[11px] text-slate-500">
                      If Chrome&rsquo;s bar still shows on an old home-screen icon, delete the old icon and install again using the button above.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* How Teacher generates & links a real .APK file */}
            {!hasValidApkLink && (
              <div className="p-3.5 rounded-xl bg-blue-50/80 border border-blue-100 space-y-2.5 text-xs text-slate-700 leading-relaxed">
                <p className="font-semibold text-[#1E3A8A]">
                  Create &amp; Attach a Signed .APK File (Teacher)
                </p>
                <p>
                  Because this app runs in a web environment, binary <span className="font-mono">.apk</span> files cannot be compiled directly here. To offer a real downloadable <span className="font-mono">.apk</span>:
                </p>
                <ol className="list-decimal pl-5 space-y-1 text-slate-600">
                  <li>Publish this app and copy its HTTPS URL below.</li>
                  <li>
                    Open <strong className="text-[#1E3A8A]">pwabuilder.com</strong>, paste the URL, and download the signed Android <span className="font-mono">.apk</span>.
                  </li>
                  <li>
                    Upload the <span className="font-mono">.apk</span> to Google Drive or GitHub Releases, then paste its link in <strong>Teacher &rarr; Security &amp; App</strong> so students can download it right here.
                  </li>
                </ol>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-blue-200 hover:bg-blue-50 text-[#1E3A8A] font-medium"
                  >
                    {copiedUrl ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                    {copiedUrl ? 'URL Copied' : 'Copy App URL'}
                  </button>
                  <a
                    href="https://www.pwabuilder.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-medium"
                  >
                    Open PWABuilder
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>
            )}

            <div className="pt-1 flex justify-end">
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
