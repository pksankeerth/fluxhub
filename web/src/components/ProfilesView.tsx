import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Link2,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ContentRatingLevel, FloxProfile, ReleaseNotification } from '../types';
import {
  CONTENT_RATING_OPTIONS,
  hashPin,
  PROFILE_BLOCKABLE_GENRES,
  sortProfilesFloxStyle,
  verifyProfilePin,
} from '../services/profileService';
import {
  AVATAR_COLORS,
  AVATAR_EMOJIS,
  CHARACTER_AVATARS,
  isAvatarImageUrl,
  preloadIllustratedAvatars,
  ProfileAvatarVisual,
  STYLIZED_AVATARS,
} from './profileAvatars';

const LATEST_APK_URL =
  'https://github.com/pksankeerth/fluxhub/releases/latest/download/fluxhub-release.apk';

interface ProfilesViewProps {
  profiles: FloxProfile[];
  releaseBanner?: ReleaseNotification | null;
  onUpdateAndReload?: () => void;
  onDismissUpdatePill?: () => void;
  onSelectProfile: (profile: FloxProfile, pinUnlocked: boolean) => void;
  onUpdateProfiles: (next: FloxProfile[]) => void;
}

type AvatarPickerTab = 'characters' | 'stylized' | 'icons';

function getTimeOfDayGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'GOOD MORNING';
  if (hour < 17) return 'GOOD AFTERNOON';
  return 'GOOD EVENING';
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  profiles,
  releaseBanner,
  onUpdateAndReload,
  onDismissUpdatePill,
  onSelectProfile,
  onUpdateProfiles,
}) => {
  const [managing, setManaging] = useState(false);
  const [pinTarget, setPinTarget] = useState<FloxProfile | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [showReleaseNotes, setShowReleaseNotes] = useState(false);

  const [editingProfile, setEditingProfile] = useState<FloxProfile | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEmoji, setFormEmoji] = useState('🎬');
  const [formCustomUrl, setFormCustomUrl] = useState('');
  const [avatarTab, setAvatarTab] = useState<AvatarPickerTab>('characters');
  const [formColor, setFormColor] = useState('#06B6D4');
  const [formKids, setFormKids] = useState(false);
  const [formAdmin, setFormAdmin] = useState(false);
  const [formPinEnabled, setFormPinEnabled] = useState(false);
  const [formPin, setFormPin] = useState('');
  const [formMaxRating, setFormMaxRating] = useState<ContentRatingLevel>('pg13');
  const [formBlockedGenres, setFormBlockedGenres] = useState<string[]>([]);
  const [pendingEditAfterPin, setPendingEditAfterPin] = useState<FloxProfile | null>(null);

  const sorted = sortProfilesFloxStyle(profiles);
  const greeting = useMemo(() => getTimeOfDayGreeting(), []);
  const isAndroidOrFireTv = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const win = window as unknown as { FluxHubAndroid?: unknown; FluxHubBridge?: unknown };
    return Boolean(win.FluxHubAndroid || win.FluxHubBridge);
  }, []);
  const updatePill = releaseBanner?.isUpdateAvailable ? releaseBanner : null;
  const apkDownloadUrl = updatePill?.apkUrl || LATEST_APK_URL;

  useEffect(() => {
    preloadIllustratedAvatars();
  }, []);

  const openEditor = (p: FloxProfile | null) => {
    if (p) {
      setEditingProfile(p);
      setIsAdding(false);
      setFormName(p.name);
      const isUrl = isAvatarImageUrl(p.avatarEmoji);
      const inStylized = STYLIZED_AVATARS.some((a) => a.url === p.avatarEmoji);
      const inChars = CHARACTER_AVATARS.some((a) => a.url === p.avatarEmoji);
      if (isUrl && !inStylized && !inChars) {
        setFormCustomUrl(p.avatarEmoji);
        setFormEmoji('🎬');
        setAvatarTab('characters');
      } else {
        setFormCustomUrl('');
        setFormEmoji(p.avatarEmoji);
        setAvatarTab(inStylized ? 'stylized' : inChars ? 'characters' : 'icons');
      }
      setFormColor(p.avatarColor);
      setFormKids(p.isKids);
      setFormAdmin(p.isAdmin);
      setFormPinEnabled(p.hasPin);
      setFormPin('');
      setFormMaxRating(p.maxRating || (p.isKids ? 'kids' : p.hasPin ? 'unrestricted' : 'pg13'));
      setFormBlockedGenres(p.blockedGenres || []);
    } else {
      setEditingProfile(null);
      setIsAdding(true);
      setFormName('');
      setFormEmoji(CHARACTER_AVATARS[0].url);
      setFormCustomUrl('');
      setAvatarTab('characters');
      setFormColor('#8B5CF6');
      setFormKids(false);
      setFormAdmin(false);
      setFormPinEnabled(false);
      setFormPin('');
      setFormMaxRating('pg13');
      setFormBlockedGenres([]);
    }
  };

  const resolvedPreviewAvatar = formCustomUrl.trim() ? formCustomUrl.trim() : formEmoji;
  const fallbackIconForPreview = isAvatarImageUrl(formEmoji) ? '🎬' : formEmoji;

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim() || 'Profile';
    const cleanPin = formPin.replace(/\D/g, '').slice(0, 4);
    const chosenAvatar = formCustomUrl.trim() ? formCustomUrl.trim() : formEmoji;

    if (editingProfile) {
      const updated = profiles.map((p) => {
        if (p.id !== editingProfile.id) return p;
        const hasPin = formPinEnabled ? cleanPin.length === 4 || p.hasPin : false;
        return {
          ...p,
          name: cleanName,
          avatarEmoji: chosenAvatar,
          avatarColor: formColor,
          isKids: formKids || formMaxRating === 'kids',
          isAdmin: formAdmin,
          hasPin,
          pinHash: !formPinEnabled
            ? undefined
            : cleanPin.length === 4
              ? hashPin(cleanPin)
              : p.pinHash,
          maxRating: formMaxRating,
          blockedGenres: formBlockedGenres,
          updatedAt: Date.now(),
        };
      });
      onUpdateProfiles(sortProfilesFloxStyle(updated));
    } else {
      const hasPin = formPinEnabled && cleanPin.length === 4;
      const created: FloxProfile = {
        id: `prof-${Date.now()}`,
        name: cleanName,
        avatarEmoji: chosenAvatar,
        avatarColor: formColor,
        isAdmin: formAdmin,
        isKids: formKids || formMaxRating === 'kids',
        hasPin,
        pinHash: hasPin ? hashPin(cleanPin) : undefined,
        maxRating: formMaxRating,
        blockedGenres: formBlockedGenres,
        watchlistIds: [],
        continueWatchingIds: [],
        favouriteIds: [],
        updatedAt: Date.now(),
      };
      onUpdateProfiles(sortProfilesFloxStyle([...profiles, created]));
    }
    setEditingProfile(null);
    setIsAdding(false);
  };

  useEffect(() => {
    if (!pinTarget) return;
    const t = window.setTimeout(() => {
      const firstKey = document.querySelector<HTMLElement>('[data-pin-key="1"]');
      firstKey?.focus();
    }, 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        setPinError(null);
        setEnteredPin((prev) => (prev.length < 4 ? prev + e.key : prev));
      } else if (e.key === 'Backspace') {
        setEnteredPin((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape') {
        setPinTarget(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey);
    };
  }, [pinTarget]);

  useEffect(() => {
    if (pinTarget && enteredPin.length === 4) {
      if (verifyProfilePin(pinTarget, enteredPin)) {
        const target = pinTarget;
        const editAfter = pendingEditAfterPin;
        setPinTarget(null);
        setPendingEditAfterPin(null);
        setEnteredPin('');
        setPinError(null);
        if (editAfter && editAfter.id === target.id) {
          openEditor(target);
        } else {
          onSelectProfile(target, true);
        }
      } else {
        setPinError('Incorrect 4-digit PIN');
        setEnteredPin('');
      }
    }
  }, [enteredPin, pinTarget, pendingEditAfterPin, onSelectProfile]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col justify-between overflow-y-auto bg-[radial-gradient(ellipse_at_top,_rgba(0,229,255,0.12)_0%,_#060a14_48%,_#03050b_100%)] px-6 py-7 no-scrollbar">
      {/* Top Branded Header (OmiaTV Pattern) */}
      <header className="flex flex-col items-center text-center">
        <div className="mb-1.5 flex items-center gap-3">
          <img
            src="/omiahub-logo.png"
            alt="OmiaHub"
            className="h-10 w-10 rounded-2xl object-contain shadow-lg shadow-cyan-500/25 ring-1 ring-white/15"
          />
          <span className="text-xl font-black tracking-wide text-white">OmiaHub</span>
        </div>
        <p className="mb-3 text-[11px] font-medium tracking-wide text-slate-400">
          One Vault. Every Source. Your Way.
        </p>
        <p className="text-[11px] font-extrabold uppercase tracking-[0.28em] text-[#00E5FF]">
          {greeting}
        </p>
        <h1 className="mt-1.5 text-3xl font-black tracking-tight text-white sm:text-4xl">
          Who&apos;s watching?
        </h1>
        {updatePill && (
          <div className="mt-3 inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-cyan-400/35 bg-cyan-500/12 px-3.5 py-1.5 text-[11px] shadow-lg backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 font-bold text-cyan-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
              <span>Update Available · v{updatePill.version}</span>
            </span>
            {isAndroidOrFireTv ? (
              <a
                href={apkDownloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                tabIndex={0}
                data-focusable="true"
                className="inline-flex items-center gap-1 rounded-full bg-cyan-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 outline-none transition hover:bg-cyan-300 focus:ring-2 focus:ring-white"
              >
                <Download className="h-3 w-3" />
                <span>Download APK</span>
              </a>
            ) : (
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={onUpdateAndReload}
                className="inline-flex items-center gap-1 rounded-full bg-cyan-400 px-3 py-1 text-[11px] font-extrabold text-slate-950 outline-none transition hover:bg-cyan-300 focus:ring-2 focus:ring-white"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Update & Reload</span>
              </button>
            )}
            <button
              type="button"
              tabIndex={0}
              data-focusable="true"
              onClick={onDismissUpdatePill}
              className="rounded-full border border-white/20 bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-200 outline-none transition hover:bg-white/20 focus:ring-2 focus:ring-white"
            >
              Later
            </button>
          </div>
        )}
      </header>

      {/* Center Tall OmiaTV-Style Profile Cards */}
      <main className="my-6 flex flex-col items-center">
        <div className="flex flex-wrap items-stretch justify-center gap-6 sm:gap-7">
          {sorted.map((p) => {
            const roleLabel = p.isAdmin ? 'ADMIN' : p.isKids ? 'KID' : 'MEMBER';
            const roleClass = p.isAdmin
              ? 'border-cyan-400/40 bg-cyan-400/15 text-cyan-200'
              : p.isKids
                ? 'border-emerald-400/40 bg-emerald-400/15 text-emerald-200'
                : 'border-white/20 bg-white/10 text-slate-200';

            return (
              <button
                key={p.id}
                type="button"
                tabIndex={0}
                data-profile-card="true"
                data-focusable="true"
                onClick={() => {
                  if (managing) {
                    if (p.hasPin) {
                      setPendingEditAfterPin(p);
                      setPinTarget(p);
                      setEnteredPin('');
                      setPinError(null);
                    } else {
                      openEditor(p);
                    }
                  } else if (p.hasPin) {
                    setPendingEditAfterPin(null);
                    setPinTarget(p);
                    setEnteredPin('');
                    setPinError(null);
                  } else {
                    onSelectProfile(p, false);
                  }
                }}
                className="group relative flex min-h-[17.5rem] w-56 flex-col justify-between rounded-[1.75rem] border-2 border-white/12 bg-white/[0.045] p-4 text-left shadow-2xl backdrop-blur-xl transition-all duration-200 hover:scale-[1.03] hover:border-white hover:bg-white/[0.08] hover:shadow-[0_0_30px_rgba(0,229,255,0.3)] focus:scale-[1.03] focus:border-white focus:bg-white/[0.08] focus:outline-none focus:ring-4 focus:ring-white/85 focus:shadow-[0_0_36px_rgba(0,229,255,0.45)] sm:min-h-[19rem] sm:w-60 sm:p-5"
              >
                {/* Top Row: Name + Role Badge (left) | Gold PIN Badge (right) */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-extrabold text-white">{p.name}</p>
                    <span
                      className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-black tracking-wider ${roleClass}`}
                    >
                      {roleLabel}
                    </span>
                  </div>

                  {p.hasPin && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/20 px-2 py-0.5 text-[10px] font-black tracking-wider text-amber-300 shadow-sm">
                      <Lock className="h-3 w-3" />
                      PIN
                    </span>
                  )}
                </div>

                {/* Center: Large Glowing Circular Avatar Emblem */}
                <div className="my-3 flex items-center justify-center">
                  <div
                    style={{
                      background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.32), ${p.avatarColor} 68%)`,
                      boxShadow: `0 0 36px -4px ${p.avatarColor}99`,
                    }}
                    className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-2 border-white/30 transition-transform duration-200 group-hover:scale-105 group-focus:scale-105 sm:h-32 sm:w-32"
                  >
                    <ProfileAvatarVisual
                      avatar={p.avatarEmoji}
                      alt={p.name}
                      imgClassName="h-full w-full object-cover"
                      emojiClassName="text-5xl sm:text-6xl drop-shadow-lg"
                    />
                    {managing && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-[2px]">
                        <Pencil className="h-7 w-7 text-white" />
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Pill: Access / Safety Status */}
                <div className="flex justify-center">
                  {p.hasPin ? (
                    <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-400/15 px-3 py-1.5 text-[11px] font-bold text-amber-200">
                      <Lock className="h-3 w-3 shrink-0" />
                      <span className="truncate">PIN Locked · Full Access</span>
                    </span>
                  ) : (
                    <span className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-400/15 px-3 py-1.5 text-[11px] font-bold text-emerald-200">
                      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">No PIN · Parental Safe</span>
                    </span>
                  )}
                </div>
              </button>
            );
          })}

          {/* + Add Profile Tall Card */}
          <button
            type="button"
            tabIndex={0}
            data-profile-card="true"
            data-focusable="true"
            onClick={() => openEditor(null)}
            className="group flex min-h-[17.5rem] w-56 flex-col items-center justify-between rounded-[1.75rem] border-2 border-dashed border-white/20 bg-white/[0.025] p-4 text-center shadow-xl transition-all duration-200 hover:scale-[1.03] hover:border-white hover:bg-white/[0.07] hover:shadow-[0_0_28px_rgba(0,229,255,0.28)] focus:scale-[1.03] focus:border-white focus:bg-white/[0.07] focus:outline-none focus:ring-4 focus:ring-white/85 focus:shadow-[0_0_32px_rgba(0,229,255,0.4)] sm:min-h-[19rem] sm:w-60 sm:p-5"
          >
            <div className="flex w-full items-center justify-between">
              <span className="text-base font-extrabold text-slate-200">Add Profile</span>
              <span className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-slate-400">
                NEW
              </span>
            </div>

            <div className="my-3 flex h-28 w-28 items-center justify-center rounded-full border-2 border-dashed border-white/25 bg-white/[0.04] text-slate-300 transition-transform duration-200 group-hover:scale-105 group-hover:border-[#00E5FF] group-hover:text-white group-focus:scale-105 group-focus:border-[#00E5FF] group-focus:text-white sm:h-32 sm:w-32">
              <Plus className="h-11 w-11" />
            </div>

            <span className="inline-flex w-full items-center justify-center rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-slate-300">
              Create viewer profile
            </span>
          </button>
        </div>

        {/* Centered Manage Profiles Pill */}
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            tabIndex={0}
            data-focusable="true"
            onClick={() => setManaging(!managing)}
            className={`rounded-full px-7 py-2.5 text-xs font-extrabold tracking-wide outline-none transition focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-[#050810] ${
              managing
                ? 'bg-[#00E5FF] text-slate-950 shadow-lg shadow-cyan-500/30'
                : 'border border-white/20 bg-white/10 text-slate-100 hover:border-white/40 hover:bg-white/20'
            }`}
          >
            {managing ? 'Done managing' : 'Manage profiles'}
          </button>
        </div>
      </main>

      {/* Bottom Hint Bar + Clickable Green Version Pill */}
      <footer className="flex flex-wrap items-center justify-center gap-3 pt-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white">
            OK
          </kbd>
          Open profile
        </span>
        <span className="text-slate-600">·</span>
        <span className="inline-flex items-center gap-1.5">
          <kbd className="rounded border border-white/20 bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-white">
            ← →
          </kbd>
          Choose
        </span>
        <span className="text-slate-600">·</span>
        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => setShowReleaseNotes(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300 outline-none transition hover:bg-emerald-500/25 focus:ring-2 focus:ring-emerald-400"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          <span>OmiaHub v0.5.50 (Build 55) · Release Notes</span>
        </button>
      </footer>

      {/* Release Notes Modal */}
      {showReleaseNotes && (
        <div
          data-modal-root="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-emerald-400" />
                <h2 className="text-base font-extrabold text-white">
                  OmiaHub v0.5.50 (Build 55)
                </h2>
              </div>
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => setShowReleaseNotes(false)}
                className="rounded-full bg-white/10 p-1.5 text-slate-300 outline-none focus:ring-2 focus:ring-[#00E5FF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs font-semibold text-cyan-300">Web v0.3.25 · What&apos;s New</p>
            <ul className="space-y-2 text-xs text-slate-300">
              <li>• Branded OmiaHub profile gate with time-of-day greeting and tall profile cards.</li>
              <li>• Role badges (ADMIN / KID / MEMBER), gold PIN lock indicator, and access pills.</li>
              <li>• 28 illustrated character &amp; stylized avatars, 36 icons, and custom avatar URLs.</li>
              <li>• Cleaner Settings rail with streamlined Reading defaults.</li>
            </ul>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => setShowReleaseNotes(false)}
                className="rounded-full bg-[#00E5FF] px-5 py-2 text-xs font-extrabold text-slate-950 outline-none focus:ring-2 focus:ring-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4-Digit PIN Keypad Modal */}
      {pinTarget && (
        <div
          data-modal-root="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-[#0b1324] p-6 text-center shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-300">Unlock {pinTarget.name}</span>
              <button
                type="button"
                onClick={() => setPinTarget(null)}
                className="rounded-full bg-white/10 p-1 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-4 text-sm font-bold text-white">Enter 4-Digit PIN</p>

            <div className="mb-4 flex justify-center gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className={`flex h-11 w-10 items-center justify-center rounded-xl border text-lg font-black ${
                    enteredPin.length > i
                      ? 'border-cyan-400 bg-cyan-400/20 text-white'
                      : 'border-white/20 bg-white/5 text-slate-500'
                  }`}
                >
                  {enteredPin.length > i ? '•' : ''}
                </div>
              ))}
            </div>

            {pinError && <p className="mb-3 text-xs font-semibold text-rose-400">{pinError}</p>}

            <div className="grid grid-cols-3 gap-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', '⌫'].map((key) => (
                <button
                  key={key}
                  type="button"
                  data-pin-key={key}
                  data-focusable="true"
                  onClick={() => {
                    setPinError(null);
                    if (key === 'Clear') setEnteredPin('');
                    else if (key === '⌫') setEnteredPin((p) => p.slice(0, -1));
                    else if (enteredPin.length < 4) setEnteredPin((p) => p + key);
                  }}
                  className="rounded-xl bg-white/10 py-3 text-sm font-bold text-white hover:bg-cyan-400/25"
                >
                  {key}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Profile Modal */}
      {(isAdding || editingProfile) && (
        <div
          data-modal-root="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
        >
          <form
            onSubmit={handleSaveEditor}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl no-scrollbar"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span
                  style={{
                    background: `radial-gradient(circle at 30% 25%, rgba(255,255,255,0.32), ${formColor} 68%)`,
                  }}
                  className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/25 shadow-lg"
                >
                  <ProfileAvatarVisual
                    avatar={resolvedPreviewAvatar}
                    alt={formName || 'Avatar preview'}
                    fallbackEmoji={fallbackIconForPreview}
                    imgClassName="h-full w-full object-cover"
                    emojiClassName="text-2xl"
                  />
                </span>
                <div>
                  <h2 className="text-lg font-extrabold text-white">
                    {editingProfile ? `Edit ${editingProfile.name}` : 'Create Profile'}
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Choose an illustrated character, stylized avatar, or icon
                  </p>
                </div>
              </div>
              <button
                type="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => {
                  setEditingProfile(null);
                  setIsAdding(false);
                }}
                className="rounded-full bg-white/10 p-1.5 text-slate-300 focus:ring-2 focus:ring-[#00E5FF]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <label className="text-xs font-semibold text-slate-300">
                Profile Name
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Name"
                  data-focusable="true"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-[#00E5FF]"
                />
              </label>

              {/* Category Tabs: Characters | Stylized | Icons */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['characters', `Characters (${CHARACTER_AVATARS.length})`],
                        ['stylized', `Stylized (${STYLIZED_AVATARS.length})`],
                        ['icons', `Icons (${AVATAR_EMOJIS.length})`],
                      ] as const
                    ).map(([tabId, label]) => (
                      <button
                        key={tabId}
                        type="button"
                        tabIndex={0}
                        data-focusable="true"
                        onClick={() => setAvatarTab(tabId)}
                        className={`rounded-full px-3 py-1 text-[11px] font-extrabold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                          avatarTab === tabId
                            ? 'bg-[#00E5FF] text-slate-950'
                            : 'bg-white/10 text-slate-300 hover:bg-white/20'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {avatarTab === 'characters' && (
                  <div className="grid max-h-48 grid-cols-5 gap-2 overflow-y-auto pr-1 sm:grid-cols-7">
                    {CHARACTER_AVATARS.map((av) => {
                      const active = !formCustomUrl.trim() && formEmoji === av.url;
                      return (
                        <button
                          key={av.id}
                          type="button"
                          tabIndex={0}
                          data-focusable="true"
                          title={av.label}
                          onClick={() => {
                            setFormCustomUrl('');
                            setFormEmoji(av.url);
                          }}
                          className={`group flex flex-col items-center gap-1 rounded-xl p-1.5 outline-none transition scroll-my-2 focus:ring-2 focus:ring-[#00E5FF] ${
                            active
                              ? 'bg-cyan-400/25 ring-2 ring-[#00E5FF]'
                              : 'bg-white/5 hover:bg-white/15'
                          }`}
                        >
                          <img
                            src={av.url}
                            alt={av.label}
                            loading="eager"
                            decoding="async"
                            className="h-11 w-11 rounded-full object-cover"
                          />
                          <span className="truncate text-[9px] font-semibold text-slate-300">
                            {av.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {avatarTab === 'stylized' && (
                  <div className="grid max-h-48 grid-cols-5 gap-2 overflow-y-auto pr-1 sm:grid-cols-7">
                    {STYLIZED_AVATARS.map((av) => {
                      const active = !formCustomUrl.trim() && formEmoji === av.url;
                      return (
                        <button
                          key={av.id}
                          type="button"
                          tabIndex={0}
                          data-focusable="true"
                          title={av.label}
                          onClick={() => {
                            setFormCustomUrl('');
                            setFormEmoji(av.url);
                          }}
                          className={`group flex flex-col items-center gap-1 rounded-xl p-1.5 outline-none transition scroll-my-2 focus:ring-2 focus:ring-[#00E5FF] ${
                            active
                              ? 'bg-cyan-400/25 ring-2 ring-[#00E5FF]'
                              : 'bg-white/5 hover:bg-white/15'
                          }`}
                        >
                          <img
                            src={av.url}
                            alt={av.label}
                            loading="eager"
                            decoding="async"
                            className="h-11 w-11 rounded-full object-cover"
                          />
                          <span className="truncate text-[9px] font-semibold text-slate-300">
                            {av.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {avatarTab === 'icons' && (
                  <div className="grid max-h-48 grid-cols-6 gap-2 overflow-y-auto pr-1 sm:grid-cols-9">
                    {AVATAR_EMOJIS.map((em) => {
                      const active = !formCustomUrl.trim() && formEmoji === em;
                      return (
                        <button
                          key={em}
                          type="button"
                          tabIndex={0}
                          data-focusable="true"
                          onClick={() => {
                            setFormCustomUrl('');
                            setFormEmoji(em);
                          }}
                          className={`flex h-11 w-full scroll-my-2 items-center justify-center rounded-xl text-2xl outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                            active
                              ? 'scale-105 bg-cyan-400/30 ring-2 ring-cyan-400'
                              : 'bg-white/10 hover:bg-white/20'
                          }`}
                        >
                          {em}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Color Swatches */}
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                  <span className="mr-1 text-[11px] font-semibold text-slate-400">Ring Glow:</span>
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => setFormColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-6 w-6 rounded-full outline-none transition hover:scale-110 focus:ring-2 focus:ring-[#00E5FF] ${
                        formColor === c
                          ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-900'
                          : ''
                      }`}
                    />
                  ))}
                </div>

                {/* Optional Custom Avatar URL */}
                <label className="mt-3 flex flex-col gap-1 border-t border-white/10 pt-3 text-[11px] font-semibold text-slate-300">
                  <span className="flex items-center gap-1.5">
                    <Link2 className="h-3.5 w-3.5 text-[#00E5FF]" />
                    Custom Avatar URL (optional)
                  </span>
                  <input
                    type="url"
                    value={formCustomUrl}
                    onChange={(e) => setFormCustomUrl(e.target.value)}
                    placeholder="https://example.com/avatar.png (falls back to selected avatar on error)"
                    data-focusable="true"
                    className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs text-white outline-none focus:border-[#00E5FF]"
                  />
                </label>
              </div>

              {/* 4-Digit PIN Toggle & Entry */}
              <div className="flex flex-col gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                    <Lock className="h-4 w-4 text-[#00E5FF]" />
                    4-Digit PIN Lock
                  </span>
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => setFormPinEnabled((v) => !v)}
                    className={`rounded-full px-3.5 py-1 text-xs font-extrabold outline-none focus:ring-2 focus:ring-[#00E5FF] ${
                      formPinEnabled ? 'bg-[#00E5FF] text-slate-950' : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {formPinEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {formPinEnabled && (
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={formPin}
                    onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder={
                      editingProfile?.hasPin ? 'Leave blank to keep existing PIN' : 'Enter 4-digit PIN'
                    }
                    data-focusable="true"
                    className="w-full rounded-xl border border-white/15 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-[#00E5FF]"
                  />
                )}
              </div>

              {/* Max Content Rating Filter */}
              <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <span className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <ShieldAlert className="h-4 w-4 text-emerald-400" />
                  Max Content Rating
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {CONTENT_RATING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => {
                        setFormMaxRating(opt.id);
                        setFormKids(opt.id === 'kids');
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        formMaxRating === opt.id
                          ? 'border-[#00E5FF] bg-[#00E5FF]/20 text-[#00E5FF]'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Blocked Genres Multi-Select */}
              <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/5 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    Blocked Genres ({formBlockedGenres.length} selected)
                  </span>
                  {formBlockedGenres.length > 0 && (
                    <button
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => setFormBlockedGenres([])}
                      className="text-[11px] font-bold text-cyan-300 hover:underline focus:ring-2 focus:ring-[#00E5FF]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {PROFILE_BLOCKABLE_GENRES.map((genre) => {
                    const checked = formBlockedGenres.includes(genre);
                    return (
                      <button
                        key={genre}
                        type="button"
                        tabIndex={0}
                        data-focusable="true"
                        onClick={() =>
                          setFormBlockedGenres((prev) =>
                            prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
                          )
                        }
                        className={`flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                          checked
                            ? 'border-rose-400/60 bg-rose-500/20 text-rose-200'
                            : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        <span
                          className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                            checked
                              ? 'border-rose-400 bg-rose-500 text-white'
                              : 'border-white/30 bg-transparent'
                          }`}
                        >
                          {checked ? '✓' : ''}
                        </span>
                        <span className="truncate">{genre}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between">
                {editingProfile && profiles.length > 1 && editingProfile.id !== 'default' ? (
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      onUpdateProfiles(profiles.filter((p) => p.id !== editingProfile.id));
                      setEditingProfile(null);
                    }}
                    className="flex items-center gap-1 rounded-full bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-300 focus:ring-2 focus:ring-[#00E5FF]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    tabIndex={0}
                    data-focusable="true"
                    onClick={() => {
                      setEditingProfile(null);
                      setIsAdding(false);
                    }}
                    className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 focus:ring-2 focus:ring-[#00E5FF]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    tabIndex={0}
                    data-focusable="true"
                    className="rounded-full bg-[#00E5FF] px-5 py-2 text-xs font-extrabold text-slate-950 focus:ring-2 focus:ring-[#00E5FF]"
                  >
                    Save Profile
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
