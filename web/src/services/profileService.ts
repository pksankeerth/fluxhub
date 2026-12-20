import { ContentRatingLevel, FloxProfile, IptvVodItem, MediaItem } from '../types';

export const PROFILE_BLOCKABLE_GENRES = [
  'Action',
  'Adventure',
  'Animation',
  'Comedy',
  'Crime',
  'Documentary',
  'Drama',
  'Family',
  'Fantasy',
  'History',
  'Horror',
  'Kids',
  'Music',
  'Mystery',
  'News',
  'Reality',
  'Romance',
  'Sci-Fi',
  'Soap',
  'Talk',
  'Thriller',
  'War',
  'Western',
  'Adult / 18+',
];

export const CONTENT_RATING_OPTIONS: Array<{ id: ContentRatingLevel; label: string }> = [
  { id: 'kids', label: 'All Ages / Kids' },
  { id: 'pg', label: 'PG / Family' },
  { id: 'pg13', label: 'PG-13 / Teen' },
  { id: 'unrestricted', label: 'Unrestricted' },
];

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

export function getEffectiveMaxRating(
  profile: FloxProfile | null,
  pinUnlocked: boolean
): ContentRatingLevel {
  if (!profile || profile.isKids) return 'kids';
  if (profile.maxRating) {
    if (profile.maxRating === 'unrestricted' && (!profile.hasPin || !pinUnlocked)) {
      return 'pg13';
    }
    return profile.maxRating;
  }
  return profile.hasPin && pinUnlocked ? 'unrestricted' : 'pg13';
}

export function filterMediaForProfile(
  items: MediaItem[],
  profile: FloxProfile | null,
  pinUnlocked: boolean
): MediaItem[] {
  const restricted = isRestrictedMode(profile, pinUnlocked);
  const maxRating = getEffectiveMaxRating(profile, pinUnlocked);
  const blockedSet = new Set((profile?.blockedGenres || []).map((g) => g.toLowerCase()));
  const blockAdult = restricted || maxRating !== 'unrestricted' || blockedSet.has('adult / 18+');

  return items.filter((item) => {
    if (blockAdult && isAdultMediaItem(item)) return false;

    const genresLower = item.genres.map((g) => g.toLowerCase());
    if (maxRating === 'kids') {
      if (genresLower.some((g) => ['horror', 'thriller', 'crime', 'war', 'mystery'].includes(g))) {
        return false;
      }
    } else if (maxRating === 'pg') {
      if (genresLower.some((g) => ['horror', 'crime'].includes(g))) {
        return false;
      }
    }

    if (blockedSet.size > 0) {
      if (genresLower.some((g) => blockedSet.has(g))) return false;
      if (blockedSet.has('sci-fi') && genresLower.some((g) => g.includes('science fiction') || g.includes('sci-fi'))) {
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
  const restricted = isRestrictedMode(profile, pinUnlocked);
  const maxRating = getEffectiveMaxRating(profile, pinUnlocked);
  const blockedGenres = (profile?.blockedGenres || []).map((g) => g.toLowerCase());
  const blockAdult = restricted || maxRating !== 'unrestricted' || blockedGenres.includes('adult / 18+');

  return items.filter((item) => {
    const haystack = `${item.category} ${item.title}`.toLowerCase();
    if (blockAdult && ADULT_KEYWORDS.some((kw) => haystack.includes(kw))) {
      return false;
    }
    if (blockedGenres.some((g) => g !== 'adult / 18+' && haystack.includes(g))) {
      return false;
    }
    return true;
  });
}
