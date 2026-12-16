import React, { useEffect, useState } from 'react';
import { Lock, Pencil, Plus, ShieldAlert, Trash2, X } from 'lucide-react';
import { FloxProfile } from '../types';
import { hashPin, sortProfilesFloxStyle, verifyProfilePin } from '../services/profileService';

const AVATAR_EMOJIS = ['🎬', '🍿', '🚀', '🎮', '🧸', '🌟', '🎧', '🦊'];
const AVATAR_COLORS = ['#06B6D4', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899', '#3B82F6'];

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
  const [formPin, setFormPin] = useState('');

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
      setFormPin('');
    } else {
      setEditingProfile(null);
      setIsAdding(true);
      setFormName('');
      setFormEmoji('🍿');
      setFormColor('#8B5CF6');
      setFormKids(false);
      setFormAdmin(false);
      setFormPin('');
    }
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim() || 'Profile';
    const cleanPin = formPin.replace(/\D/g, '').slice(0, 4);

    if (editingProfile) {
      const updated = profiles.map((p) => {
        if (p.id !== editingProfile.id) return p;
        const hasPin = cleanPin.length === 4 ? true : p.hasPin;
        return {
          ...p,
          name: cleanName,
          avatarEmoji: formEmoji,
          avatarColor: formColor,
          isKids: formKids,
          isAdmin: formAdmin,
          hasPin,
          pinHash: cleanPin.length === 4 ? hashPin(cleanPin) : p.pinHash,
          updatedAt: Date.now(),
        };
      });
      onUpdateProfiles(sortProfilesFloxStyle(updated));
    } else {
      const created: FloxProfile = {
        id: `prof-${Date.now()}`,
        name: cleanName,
        avatarEmoji: formEmoji,
        avatarColor: formColor,
        isAdmin: formAdmin,
        isKids: formKids,
        hasPin: cleanPin.length === 4,
        pinHash: cleanPin.length === 4 ? hashPin(cleanPin) : undefined,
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
        setPinTarget(null);
        setEnteredPin('');
        setPinError(null);
        onSelectProfile(target, true);
      } else {
        setPinError('Incorrect 4-digit PIN');
        setEnteredPin('');
      }
    }
  }, [enteredPin, pinTarget, onSelectProfile]);

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#050810] p-6">
      <div className="mb-8 text-center">
        <h1 className="text-3xl font-black tracking-tight text-white">Who&apos;s Watching?</h1>
        <p className="mt-1 text-xs text-slate-400">
          PIN-free & Kids profiles automatically hide restricted 18+ content.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-6">
        {sorted.map((p) => (
          <div key={p.id} className="relative flex flex-col items-center gap-2.5">
            <button
              type="button"
              data-profile-card="true"
              data-focusable="true"
              onClick={() => {
                if (managing) {
                  openEditor(p);
                } else if (p.hasPin) {
                  setPinTarget(p);
                  setEnteredPin('');
                  setPinError(null);
                } else {
                  onSelectProfile(p, false);
                }
              }}
              style={{ backgroundColor: p.avatarColor }}
              className="group relative flex h-28 w-28 items-center justify-center rounded-3xl border-2 border-white/20 text-5xl shadow-2xl transition hover:scale-105 hover:border-cyan-400 focus:scale-105 focus:border-cyan-400 focus:outline-none"
            >
              <span>{p.avatarEmoji}</span>
              {p.hasPin && (
                <span className="absolute right-2 top-2 rounded-full bg-black/70 p-1 text-amber-300">
                  <Lock className="h-3.5 w-3.5" />
                </span>
              )}
              {managing && (
                <span className="absolute inset-0 flex items-center justify-center rounded-3xl bg-black/60">
                  <Pencil className="h-6 w-6 text-white" />
                </span>
              )}
            </button>

            <div className="text-center">
              <p className="text-sm font-bold text-white">{p.name}</p>
              <p className="text-[10px] font-semibold text-slate-400">
                {p.isKids ? 'Kids · Restricted' : p.hasPin ? 'PIN Protected' : 'Standard (Filtered)'}
              </p>
            </div>
          </div>
        ))}

        {/* + Add Profile */}
        <button
          type="button"
          onClick={() => openEditor(null)}
          className="flex h-28 w-28 flex-col items-center justify-center gap-1.5 rounded-3xl border-2 border-dashed border-white/25 bg-white/5 text-slate-300 transition hover:border-cyan-400 hover:bg-white/10 hover:text-white"
        >
          <Plus className="h-8 w-8" />
          <span className="text-xs font-bold">Add Profile</span>
        </button>
      </div>

      <div className="mt-10 flex gap-3">
        <button
          type="button"
          onClick={() => setManaging(!managing)}
          className={`rounded-full px-5 py-2 text-xs font-bold transition ${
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
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0b1324] p-6 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">
                {editingProfile ? `Edit ${editingProfile.name}` : 'Create Profile'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setEditingProfile(null);
                  setIsAdding(false);
                }}
                className="rounded-full bg-white/10 p-1.5 text-slate-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <label className="text-xs font-semibold text-slate-300">
                Profile Name
                <input
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Name"
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <div>
                <p className="mb-1.5 text-xs font-semibold text-slate-300">Avatar</p>
                <div className="flex flex-wrap gap-2">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setFormEmoji(em)}
                      className={`rounded-xl p-2 text-lg ${
                        formEmoji === em ? 'bg-cyan-400/30 ring-2 ring-cyan-400' : 'bg-white/10'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex gap-2">
                  {AVATAR_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setFormColor(c)}
                      style={{ backgroundColor: c }}
                      className={`h-6 w-6 rounded-full ${
                        formColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900' : ''
                      }`}
                    />
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-xs font-semibold text-slate-200">
                <span className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4 text-emerald-400" />
                  Kids / Restricted Mode (Hide 18+ & Mature)
                </span>
                <input
                  type="checkbox"
                  checked={formKids}
                  onChange={(e) => setFormKids(e.target.checked)}
                />
              </label>

              <label className="text-xs font-semibold text-slate-300">
                4-Digit PIN (Optional — required to unlock unrestricted view)
                <input
                  type="password"
                  maxLength={4}
                  value={formPin}
                  onChange={(e) => setFormPin(e.target.value.replace(/\D/g, ''))}
                  placeholder={editingProfile?.hasPin ? 'Leave blank to keep existing PIN' : 'e.g. 1234'}
                  className="mt-1 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <div className="mt-2 flex items-center justify-between">
                {editingProfile && profiles.length > 1 && editingProfile.id !== 'default' ? (
                  <button
                    type="button"
                    onClick={() => {
                      onUpdateProfiles(profiles.filter((p) => p.id !== editingProfile.id));
                      setEditingProfile(null);
                    }}
                    className="flex items-center gap-1 rounded-full bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-300"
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
                    onClick={() => {
                      setEditingProfile(null);
                      setIsAdding(false);
                    }}
                    className="rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-slate-200"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-full bg-cyan-400 px-5 py-2 text-xs font-extrabold text-slate-950"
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
