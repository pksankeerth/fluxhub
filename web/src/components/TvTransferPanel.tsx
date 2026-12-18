import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { CheckCircle2, Download, RefreshCw, Send, Tv } from 'lucide-react';
import {
  DebridConfig,
  DebridServiceId,
  FloxProfile,
  IptvConfig,
  ServerConnection,
  ServerType,
  SmtpConfig,
  StremioAddonConfig,
} from '../types';
import {
  createTvTransferSession,
  getCloudSyncId,
  loadLocalDownloaderCode,
  loadLocalSmtp,
  sendTvTransferPayload,
  subscribeTvTransferSession,
  TvTransferPayload,
} from '../services/firebaseSync';

interface TvLinkReceiverProps {
  onReceiveSetup: (payload: TvTransferPayload) => void;
}

export const TvLinkReceiver: React.FC<TvLinkReceiverProps> = ({ onReceiveSetup }) => {
  const [pin6, setPin6] = useState<string>('');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [status, setStatus] = useState<'loading' | 'waiting' | 'received' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;
    setStatus('loading');
    setErrorMsg(null);
    setQrUrl('');

    createTvTransferSession()
      .then((code) => {
        if (!active) return;
        setPin6(code);
        setStatus('waiting');
        QRCode.toDataURL(`https://fluxhub-tv.web.app/?tvCode=${code}`, {
          width: 140,
          margin: 1,
        })
          .then((dataUrl) => {
            if (active) setQrUrl(dataUrl);
          })
          .catch(() => undefined);
        unsubscribe = subscribeTvTransferSession(code, (payload) => {
          if (!active) return;
          setStatus('received');
          onReceiveSetup(payload);
        });
      })
      .catch((err) => {
        if (!active) return;
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Unable to generate TV code.');
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [nonce, onReceiveSetup]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-cyan-400/30 bg-gradient-to-br from-cyan-500/15 via-slate-900/70 to-slate-950/90 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tv className="h-5 w-5 text-cyan-400" />
          <h3 className="text-sm font-extrabold text-white">Receive on This Device</h3>
        </div>
        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => setNonce((n) => n + 1)}
          className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/20"
        >
          <RefreshCw className="h-3 w-3" />
          <span>New Code</span>
        </button>
      </div>

      <p className="text-xs text-slate-300">
        On your phone or tablet, open <strong className="text-cyan-300">fluxhub-tv.web.app → MediaHUB</strong> and enter this code or scan the QR:
      </p>

      {status === 'received' ? (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-4 text-sm font-extrabold text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>Setup received from your mobile/tablet!</span>
        </div>
      ) : status === 'error' ? (
        <p className="text-xs font-semibold text-rose-300">{errorMsg}</p>
      ) : (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-white/15 bg-black/40 px-5 py-4">
          <span className="font-mono text-4xl font-black tracking-[0.25em] text-cyan-300 sm:text-5xl">
            {status === 'loading' ? '••••••' : pin6}
          </span>
          {qrUrl && (
            <img
              src={qrUrl}
              alt="TV Pairing QR Code"
              className="h-24 w-24 shrink-0 rounded-xl bg-white p-1"
            />
          )}
        </div>
      )}

      {status === 'waiting' && (
        <p className="text-center text-[11px] font-semibold text-slate-400">
          Listening live via Firebase (my-streaming-apps-cloud)...
        </p>
      )}
    </div>
  );
};

interface SendToTvCardProps {
  profiles: FloxProfile[];
  activeProfileId: string;
  servers: Record<ServerType, ServerConnection>;
  iptvConfig: IptvConfig;
  stremioAddons: StremioAddonConfig[];
  debridConfigs: Record<DebridServiceId, DebridConfig>;
  watchlistIds: string[];
  smtpConfig?: SmtpConfig;
  onPullFromCode?: (pin6: string) => Promise<void>;
}

export const SendToTvCard: React.FC<SendToTvCardProps> = ({
  profiles,
  activeProfileId,
  servers,
  iptvConfig,
  stremioAddons,
  debridConfigs,
  watchlistIds,
  smtpConfig,
  onPullFromCode,
}) => {
  const [pin6, setPin6] = useState('');
  const [sending, setSending] = useState(false);
  const [pulling, setPulling] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setFeedback({ ok: true, text: 'Sending to TV...' });
    try {
      const payload: TvTransferPayload = {
        profiles,
        activeProfileId,
        servers,
        iptv: iptvConfig,
        stremioAddons,
        debridConfigs,
        watchlistIds,
        syncId: getCloudSyncId() || undefined,
        smtp: smtpConfig || loadLocalSmtp(),
        downloaderCode: loadLocalDownloaderCode() || undefined,
      };
      await sendTvTransferPayload(pin6, payload);
      setFeedback({ ok: true, text: 'Delivered! Check your TV screen.' });
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to send setup to TV.',
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleSend}
      className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/5 p-5"
    >
        <div className="flex items-center gap-2">
          <Send className="h-5 w-5 text-cyan-400" />
          <h3 className="text-sm font-extrabold text-white">Send to TV / Tablet</h3>
        </div>
      <p className="text-xs text-slate-400">
        Enter the 6-digit code shown on your target device to push all profiles, servers, IPTV, Stremio add-ons, Debrid keys &amp; Watchlist, or pull from an existing code.
      </p>

      <input
        value={pin6}
        onChange={(e) => setPin6(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        maxLength={6}
        data-focusable="true"
        placeholder="Enter 6-digit code"
        className="rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-center font-mono text-2xl font-black tracking-[0.25em] text-white outline-none focus:border-cyan-400"
      />

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={sending || pulling || pin6.length !== 6}
          data-focusable="true"
          className="flex flex-1 items-center justify-center gap-2 rounded-full bg-cyan-400 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{sending ? 'Sending...' : 'Send All Content & Settings'}</span>
        </button>

        {onPullFromCode && (
          <button
            type="button"
            disabled={sending || pulling || pin6.length < 4}
            data-focusable="true"
            onClick={async () => {
              setPulling(true);
              setFeedback({ ok: true, text: 'Pulling config from code...' });
              try {
                await onPullFromCode(pin6);
                setFeedback({ ok: true, text: 'Pulled config from pairing code!' });
              } catch (err) {
                setFeedback({
                  ok: false,
                  text: err instanceof Error ? err.message : 'No config found for that code.',
                });
              } finally {
                setPulling(false);
              }
            }}
            className="flex items-center justify-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{pulling ? 'Pulling...' : 'Pull from Code'}</span>
          </button>
        )}
      </div>

      {feedback && (
        <p
          className={`text-xs font-semibold ${
            feedback.ok ? 'text-emerald-300' : 'text-rose-300'
          }`}
        >
          {feedback.text}
        </p>
      )}
    </form>
  );
};
