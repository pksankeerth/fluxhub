import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, ExternalLink, Tv } from 'lucide-react';
import {
  getCloudSyncId,
  loadLocalDownloaderCode,
  saveLocalDownloaderCode,
} from '../services/firebaseSync';

export const PERMANENT_APK_URL =
  'https://github.com/pksankeerth/fluxhub/releases/latest/download/fluxhub-release.apk';

export const DownloaderCard: React.FC = () => {
  const [code, setCode] = useState(() => loadLocalDownloaderCode());
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    QRCode.toDataURL(PERMANENT_APK_URL, { width: 160, margin: 1 })
      .then(setQrDataUrl)
      .catch(() => undefined);
  }, []);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(PERMANENT_APK_URL);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // clipboard fallback ignored
    }
  };

  const handleSaveCode = () => {
    const clean = code.trim();
    saveLocalDownloaderCode(clean);
    const syncId = getCloudSyncId();
    setSavedFeedback(
      clean
        ? syncId
          ? 'Saved locally (use Push to Cloud to sync).'
          : 'Saved Downloader code locally.'
        : 'Cleared saved Downloader code.'
    );
    window.setTimeout(() => setSavedFeedback(null), 3000);
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-cyan-500/10 via-white/[0.04] to-slate-900/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tv className="h-5 w-5 text-cyan-400" />
          <div>
            <h3 className="text-sm font-extrabold text-white">
              Fire TV / Android TV Sideload &amp; Downloader Code
            </h3>
            <p className="text-[11px] text-slate-400">
              Permanent direct APK link for Downloader app on Fire TV, Android TV &amp; Google TV.
            </p>
          </div>
        </div>

        {code.trim() && (
          <div className="rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-3.5 py-1.5 text-center">
            <p className="text-[9px] font-bold uppercase tracking-wider text-cyan-300">
              Downloader Code
            </p>
            <p className="text-lg font-black tracking-widest text-white">{code.trim()}</p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2.5">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-[11px] text-cyan-200">
              {PERMANENT_APK_URL}
            </code>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white hover:bg-white/25"
            >
              {copiedUrl ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3" />}
              <span>{copiedUrl ? 'Copied!' : 'Copy URL'}</span>
            </button>
            <a
              href="https://go.aftvnews.com"
              target="_blank"
              rel="noreferrer"
              className="flex shrink-0 items-center gap-1 rounded-full border border-cyan-400/50 bg-cyan-400/10 px-3 py-1 text-[11px] font-bold text-cyan-300 hover:bg-cyan-400/20"
            >
              <span>go.aftvnews.com</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Saved Downloader Code (e.g. 123456)"
              className="min-w-[200px] flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-white outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              onClick={handleSaveCode}
              className="rounded-full bg-cyan-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-cyan-300"
            >
              Save Code
            </button>
          </div>

          {savedFeedback && (
            <p className="text-[11px] font-semibold text-emerald-300">{savedFeedback}</p>
          )}
        </div>

        {qrDataUrl && (
          <div className="flex flex-col items-center gap-1">
            <img
              src={qrDataUrl}
              alt="FluxHub APK Download QR"
              className="h-24 w-24 rounded-xl bg-white p-1"
            />
            <span className="text-[10px] font-semibold text-slate-400">Scan to Download APK</span>
          </div>
        )}
      </div>
    </div>
  );
};
