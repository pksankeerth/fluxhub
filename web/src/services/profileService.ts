import { FloxProfile, IptvVodItem, MediaItem } from '../types';

const PROFILES_KEY = 'fluxhub_web_profiles_v1';
const ACTIVE_PROFILE_KEY = 'fluxhub_web_active_profile_v1';
const LEGACY_MYLIST_KEY = 'fluxhub_web_mylist_v1';

const ADULT_KEYWORDS = [
  'adult',
  '18+',
  'xxx',
  'erotic',
  'erotica',
  'nsfw',
  'hentai',
  'nc-17',
  'porn',
  'uncensored',
];

export function hashPin(pin: string): string {
  // Deterministic salted hash matching lightweight client-side PIN check
  const salted = `fluxhub_pin_v1:${pin.trim()}`;
  let h = 2166136261;
  for (let i = 0; i < salted.length; i++) {
    h ^= salted.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function verifyProfilePin(profile: FloxProfile, enteredPin: string): boolean {
  if (!profile.hasPin || !profile.pinHash) return true;
  return hashPin(enteredPin) === profile.pinHash;
}

export function sortProfilesFloxStyle(profiles: FloxProfile[]): FloxProfile[] {
  return [...profiles].sort((a, b) => {
    const rank = (p: FloxProfile) => (p.isAdmin || p.hasPin ? 0 : p.isKids ? 2 : 1);
    const diff = rank(a) - rank(b);
    return diff !== 0 ? diff : a.name.localeCompare(b.name);
  });
}

export function loadProfiles(): FloxProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as FloxProfile[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return sortProfilesFloxStyle(parsed);
      }
    }
  } catch {
    // ignore
  }

  let legacyWatchlist: string[] = [];
  try {
    const leg = localStorage.getItem(LEGACY_MYLIST_KEY);
    if (leg) legacyWatchlist = JSON.parse(leg) as string[];
  } catch {
    // ignore
  }

  const defaults: FloxProfile[] = [
    {
      id: 'default',
      name: 'Main Profile',
      avatarEmoji: '🎬',
      avatarColor: '#06B6D4',
      isAdmin: true,
      isKids: false,
      hasPin: false,
      watchlistIds: legacyWatchlist,
      continueWatchingIds: [],
      favouriteIds: [],
      updatedAt: Date.now(),
    },
    {
      id: 'kids',
      name: 'Kids',
      avatarEmoji: '🧸',
      avatarColor: '#10B981',
      isAdmin: false,
      isKids: true,
      hasPin: false,
      watchlistIds: [],
      continueWatchingIds: [],
      favouriteIds: [],
      updatedAt: Date.now(),
    },
  ];
  saveProfiles(defaults);
  return defaults;
}

export function saveProfiles(profiles: FloxProfile[]) {
  try {
    localStorage.setItem(PROFILES_KEY, JSON.stringify(sortProfilesFloxStyle(profiles)));
  } catch {
    // ignore
  }
}

export function getActiveProfileId(): string {
  return localStorage.getItem(ACTIVE_PROFILE_KEY) || 'default';
}

export function setActiveProfileId(id: string) {
  localStorage.setItem(ACTIVE_PROFILE_KEY, id);
}

/**
 * Strict Parental Control Condition:
 * Any profile accessed WITHOUT a PIN (or marked Kids/Restricted) completely hides
 * all adult/18+ content, mature genres, and adult IPTV VOD categories.
 */
export function isRestrictedMode(profile: FloxProfile | null, pinUnlocked: boolean): boolean {
  if (!profile) return true;
  if (profile.isKids) return true;
  if (!profile.hasPin || !pinUnlocked) return true;
  return false;
}

export function isAdultMediaItem(item: MediaItem): boolean {
  if (item.isAdult) return true;
  const haystack = `${item.title} ${item.genres.join(' ')} ${item.synopsis}`.toLowerCase();
  return ADULT_KEYWORDS.some((kw) => haystack.includes(kw));
}

export function filterMediaForProfile(
  items: MediaItem[],
  profile: FloxProfile | null,
  pinUnlocked: boolean
): MediaItem[] {
  const restricted = isRestrictedMode(profile, pinUnlocked);
  if (!restricted) return items;
  return items.filter((item) => {
    if (isAdultMediaItem(item)) return false;
    if (profile?.isKids) {
      const genresLower = item.genres.map((g) => g.toLowerCase());
      if (genresLower.some((g) => g === 'horror' || g === 'thriller' || g === 'crime')) {
        return false;
      }
    }
    return true;
  });
}

export function filterIptvForProfile(
  items: IptvVodItem[],
  profile: FloxProfile | null,
  pinUnlocked: boolean
): IptvVodItem[] {
  if (!isRestrictedMode(profile, pinUnlocked)) return items;
  return items.filter((item) => {
    const haystack = `${item.category} ${item.title}`.toLowerCase();
    return !ADULT_KEYWORDS.some((kw) => haystack.includes(kw));
  });
}
