import React, { useEffect, useState } from 'react';
import { Lock, Pencil, Plus, ShieldAlert, Trash2, X } from 'lucide-react';
import { ContentRatingLevel, FloxProfile } from '../types';
import {
  CONTENT_RATING_OPTIONS,
  hashPin,
  PROFILE_BLOCKABLE_GENRES,
  sortProfilesFloxStyle,
  verifyProfilePin,
} from '../services/profileService';

const AVATAR_EMOJIS = [
  '🎬', '🍿', '🎥', '🎞️', '🎭', '🎟️',
  '🚀', '🛸', '🌌', '🌟', '⚡', '🔥',
  '🎮', '🕹️', '🎧', '🎵', '🎸', '🎹',
  '🦊', '🐼', '🦁', '🐯', '🐨', '🦉',
  '🐙', '🦋', '🐉', '🦄', '🧸', '🤖',
  '👾', '🧙', '🦸', '🥷', '🧑‍🚀', '🌊',
];
const AVATAR_COLORS = [
  '#06B6D4',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#F43F5E',
  '#F97316',
  '#F59E0B',
  '#10B981',
  '#14B8A6',
];

interface ProfilesViewProps {
  profiles: FloxProfile[];
  onSelectProfile: (profile: FloxProfile, pinUnlocked: boolean) => void;
  onUpdateProfiles: (next: FloxProfile[]) => void;
}

export const ProfilesView: React.FC<ProfilesViewProps> = ({
  profiles,
  onSelectProfile,
  onUpdateProfiles,
}) => {
  const [managing, setManaging] = useState(false);
  const [pinTarget, setPinTarget] = useState<FloxProfile | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [editingProfile, setEditingProfile] = useState<FloxProfile | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [formName, setFormName] = useState('');
  const [formEmoji, setFormEmoji] = useState('🎬');
  const [formColor, setFormColor] = useState('#06B6D4');
  const [formKids, setFormKids] = useState(false);
  const [formAdmin, setFormAdmin] = useState(false);
  const [formPinEnabled, setFormPinEnabled] = useState(false);
  const [formPin, setFormPin] = useState('');
  const [formMaxRating, setFormMaxRating] = useState<ContentRatingLevel>('pg13');
  const [formBlockedGenres, setFormBlockedGenres] = useState<string[]>([]);
  const [pendingEditAfterPin, setPendingEditAfterPin] = useState<FloxProfile | null>(null);

  const sorted = sortProfilesFloxStyle(profiles);

  const openEditor = (p: FloxProfile | null) => {
    if (p) {
      setEditingProfile(p);
      setIsAdding(false);
      setFormName(p.name);
      setFormEmoji(p.avatarEmoji);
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
      setFormEmoji('🍿');
      setFormColor('#8B5CF6');
      setFormKids(false);
      setFormAdmin(false);
      setFormPinEnabled(false);
      setFormPin('');
      setFormMaxRating('pg13');
      setFormBlockedGenres([]);
    }
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim() || 'Profile';
    const cleanPin = formPin.replace(/\D/g, '').slice(0, 4);

    if (editingProfile) {
      const updated = profiles.map((p) => {
        if (p.id !== editingProfile.id) return p;
        const hasPin = formPinEnabled ? (cleanPin.length === 4 || p.hasPin) : false;
        return {
          ...p,
          name: cleanName,
          avatarEmoji: formEmoji,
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
        avatarEmoji: formEmoji,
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
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#050810] p-6">
      <div className="mb-10 text-center">
        <h1 className="text-3xl font-black tracking-tight text-white sm:text-4xl">Who&apos;s Watching?</h1>
        <p className="mt-1.5 text-xs text-slate-400 sm:text-sm">
          PIN-free &amp; Kids profiles automatically hide restricted 18+ content.
        </p>
      </div>

      <div className="flex flex-wrap items-start justify-center gap-8 sm:gap-10">
        {sorted.map((p) => (
          <div key={p.id} className="relative flex flex-col items-center gap-3.5">
            <button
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
              style={{ backgroundColor: p.avatarColor }}
              className="group relative flex h-36 w-36 items-center justify-center rounded-[2rem] border-2 border-white/20 bg-gradient-to-br from-white/20 via-transparent to-black/25 text-6xl shadow-2xl transition-all duration-200 hover:scale-105 hover:border-cyan-300 hover:ring-2 hover:ring-[#00E5FF]/60 focus:scale-105 focus:border-white focus:outline-none focus:ring-4 focus:ring-[#00E5FF] focus:ring-offset-4 focus:ring-offset-[#050810] sm:h-40 sm:w-40 sm:text-7xl"
            >
              <span className="drop-shadow-md transition-transform duration-200 group-hover:scale-105 group-focus:scale-105">
                {p.avatarEmoji}
              </span>
              {p.hasPin && (
                <span className="absolute right-2.5 top-2.5 rounded-full bg-black/75 p-1.5 text-amber-300 ring-1 ring-white/15">
                  <Lock className="h-4 w-4" />
                </span>
              )}
              {managing && (
                <span className="absolute inset-0 flex items-center justify-center rounded-[2rem] bg-black/60 backdrop-blur-[2px]">
                  <Pencil className="h-7 w-7 text-white" />
                </span>
              )}
            </button>

            <div className="max-w-[10.5rem] text-center">
              <p className="truncate text-base font-bold text-white">{p.name}</p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-400">
                {p.isKids ? 'Kids · Restricted' : p.hasPin ? 'PIN Protected' : 'Standard (Filtered)'}
              </p>
            </div>
          </div>
        ))}

        {/* + Add Profile */}
        <div className="relative flex flex-col items-center gap-3.5">
          <button
            type="button"
            tabIndex={0}
            data-profile-card="true"
            data-focusable="true"
            onClick={() => openEditor(null)}
            className="flex h-36 w-36 flex-col items-center justify-center gap-2 rounded-[2rem] border-2 border-dashed border-white/25 bg-white/[0.04] text-slate-300 shadow-xl transition-all duration-200 hover:scale-105 hover:border-cyan-300 hover:bg-white/10 hover:text-white focus:scale-105 focus:border-[#00E5FF] focus:bg-white/10 focus:text-white focus:outline-none focus:ring-4 focus:ring-[#00E5FF] focus:ring-offset-4 focus:ring-offset-[#050810] sm:h-40 sm:w-40"
          >
            <Plus className="h-10 w-10" />
            <span className="text-xs font-bold tracking-wide">Add Profile</span>
          </button>
          <div className="max-w-[10.5rem] text-center">
            <p className="text-base font-bold text-slate-300">New Profile</p>
            <p className="mt-0.5 text-[11px] font-semibold text-slate-500">Create viewer</p>
          </div>
        </div>
      </div>

      <div className="mt-10 flex gap-3">
        <button
          type="button"
          tabIndex={0}
          data-focusable="true"
          onClick={() => setManaging(!managing)}
          className={`rounded-full px-6 py-2.5 text-xs font-bold outline-none transition focus:ring-2 focus:ring-[#00E5FF] focus:ring-offset-2 focus:ring-offset-[#050810] ${
            managing
              ? 'bg-cyan-400 text-slate-950'
              : 'border border-white/20 bg-white/10 text-slate-200 hover:bg-white/20'
          }`}
        >
          {managing ? 'Done Managing' : 'Manage Profiles'}
        </button>
      </div>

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
          <form
            onSubmit={handleSaveEditor}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl no-scrollbar"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">
                {editingProfile ? `Edit ${editingProfile.name}` : 'Create Profile'}
              </h2>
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

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <p className="text-xs font-semibold text-slate-300">
                    Avatar &amp; Color ({AVATAR_EMOJIS.length} icons)
                  </p>
                  <div className="flex items-center gap-2">
                    <span
                      style={{ backgroundColor: formColor }}
                      className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/20 bg-gradient-to-br from-white/20 via-transparent to-black/25 text-xl shadow"
                    >
                      {formEmoji}
                    </span>
                  </div>
                </div>
                <div className="grid max-h-44 grid-cols-6 gap-2 overflow-y-auto rounded-2xl border border-white/10 bg-white/[0.03] p-2.5 sm:grid-cols-9">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => setFormEmoji(em)}
                      className={`flex h-11 w-full scroll-my-2 items-center justify-center rounded-xl text-2xl outline-none transition focus:ring-2 focus:ring-[#00E5FF] ${
                        formEmoji === em
                          ? 'bg-cyan-400/30 ring-2 ring-cyan-400 scale-105'
                          : 'bg-white/10 hover:bg-white/20'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-2.5">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      tabIndex={0}
                      data-focusable="true"
                      onClick={() => setFormColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-7 w-7 rounded-full outline-none transition hover:scale-110 focus:ring-2 focus:ring-[#00E5FF] ${
                        formColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-110' : ''
                      }`}
                    />
                  ))}
                </div>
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
