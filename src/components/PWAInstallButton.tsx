import React, { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Monitor, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const SHARED_APP_URL = 'https://ais-pre-77yu42k2ycuy3qr57tqcav-851271314381.asia-east1.run.app';

export const PWAInstallButton: React.FC<{ compact?: boolean; label?: string }> = ({
  compact = false,
  label,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<'windows' | 'android'>(isAndroid ? 'android' : 'windows');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  if (isInstalled) {
    return null;
  }

  const appUrl =
    typeof window !== 'undefined' && window.location.hostname.includes('ais-pre-')
      ? window.location.origin
      : SHARED_APP_URL;

  const bubblewrapCmd = `npx @bubblewrap/cli init --manifest=${appUrl}/manifest.webmanifest && npx @bubblewrap/cli build`;

  const handleCopy = async (text: string, which: 'url' | 'cmd') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      } else {
        setCopiedCmd(true);
        setTimeout(() => setCopiedCmd(false), 2000);
      }
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handlePrimaryClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) return;
    }
    setActiveTab(isAndroid ? 'android' : 'windows');
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handlePrimaryClick}
        className={`inline-flex items-center gap-2 rounded-lg font-medium shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          isInstallable
            ? 'bg-[#0F294A] text-white hover:bg-[#163A66]'
            : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
        } ${compact ? 'px-3 py-2 text-xs min-h-[38px]' : 'px-4 py-2 text-xs min-h-[40px]'}`}
      >
        {isInstallable ? (
          <>
            <Download className="w-4 h-4 shrink-0" />
            <span>{label || 'Install App'}</span>
          </>
        ) : (
          <>
            {isAndroid || isIOS ? (
              <Smartphone className="w-4 h-4 shrink-0 text-[#0F294A]" />
            ) : (
              <Monitor className="w-4 h-4 shrink-0 text-[#0F294A]" />
            )}
            <span>{label || (compact ? 'Install / APK' : 'Install Windows / Android APK')}</span>
          </>
        )}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/65 p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden my-4">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">Install GST TAX INVOICE</h3>
                <p className="text-xs text-slate-500">
                  Run offline on Windows PC desktop or Android mobile (WebAPK / APK)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* Platform Tabs */}
              <div className="flex gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setActiveTab('windows')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-semibold cursor-pointer transition-colors ${
                    activeTab === 'windows' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Monitor className="w-4 h-4" />
                  <span>Windows PC (Web App)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('android')}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg font-semibold cursor-pointer transition-colors ${
                    activeTab === 'android' ? 'bg-white text-[#0F294A] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  <span>Android Mobile &amp; APK</span>
                </button>
              </div>

              {/* Direct Standalone App URL */}
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="font-semibold text-slate-700">Standalone App URL (Open outside preview frame):</div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-0 truncate px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num text-[11px] text-slate-800">
                    {appUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => handleCopy(appUrl, 'url')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                  </button>
                  <a
                    href={appUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0F294A] text-white font-semibold hover:bg-[#163A66] shrink-0"
                  >
                    <span>Open App</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {activeTab === 'windows' ? (
                <div className="space-y-3">
                  <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                    <div className="font-bold text-slate-900 text-sm">
                      Install as a Standalone Windows 10 / 11 Desktop App
                    </div>
                    <ol className="list-decimal list-inside space-y-1.5 text-slate-600 leading-relaxed">
                      <li>
                        Open the App URL above directly in <strong>Microsoft Edge</strong> or <strong>Google Chrome</strong> on Windows.
                      </li>
                      <li>
                        Click the <strong>Install GST TAX INVOICE</strong> icon in the top-right address bar (or click{' '}
                        <strong>Menu (⋮ / ⋯) → Apps → Install this site as an app</strong>).
                      </li>
                      <li>
                        Pin it to your <strong>Windows Taskbar, Start Menu, or Desktop</strong>. Your invoices, customers, and GSTR-1 exports stay saved locally offline.
                      </li>
                    </ol>
                    {isInstallable && (
                      <button
                        type="button"
                        onClick={install}
                        className="mt-2 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0F294A] text-white font-semibold hover:bg-[#163A66] cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        <span>Install Now on This Device</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {isIOS ? (
                    <div className="p-4 rounded-xl border border-slate-200 space-y-1.5">
                      <div className="font-bold text-slate-900">iPhone / iPad (Safari)</div>
                      <p className="text-slate-600">
                        Tap <strong>Share</strong> in Safari and choose <strong>Add to Home Screen</strong>.
                      </p>
                    </div>
                  ) : (
                    <div className="p-4 rounded-xl border border-slate-200 space-y-2">
                      <div className="font-bold text-slate-900 text-sm">
                        Option 1: Instant Android Mobile Install (Chrome WebAPK)
                      </div>
                      <ol className="list-decimal list-inside space-y-1 text-slate-600 leading-relaxed">
                        <li>Open the App URL above in <strong>Google Chrome</strong> on your Android phone.</li>
                        <li>
                          Tap <strong>⋮ (Menu) → Install app</strong> (or <strong>Add to Home screen → Install</strong>).
                        </li>
                        <li>
                          Android automatically installs a standalone signed WebAPK with the app icon, splash screen, and full offline database.
                        </li>
                      </ol>
                    </div>
                  )}

                  <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
                    <div className="font-bold text-slate-900 text-sm">
                      Option 2: Generate a Sideloadable Android `.apk` File (TWA Package)
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      Web apps cannot compile signed Android binaries directly inside the browser. Use our pre-configured{' '}
                      <strong>TWA Manifest</strong> with <strong>PWABuilder</strong> or <strong>Bubblewrap CLI</strong> to build a signed <code>.apk</code> in seconds:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/twa-manifest.json"
                        download="twa-manifest.json"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 font-semibold text-[#0F294A] hover:bg-slate-50"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download twa-manifest.json</span>
                      </a>
                      <a
                        href="https://www.pwabuilder.com/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0F294A] text-white font-semibold hover:bg-[#163A66]"
                      >
                        <span>Build .APK at PWABuilder</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                    <div className="space-y-1">
                      <div className="text-[11px] font-semibold text-slate-700">Or build locally with Android Bubblewrap CLI:</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 truncate px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg font-mono-num text-[10.5px] text-slate-700">
                          {bubblewrapCmd}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(bubblewrapCmd, 'cmd')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                        >
                          {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
