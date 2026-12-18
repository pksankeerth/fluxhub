export interface BuiltInSourceEntry {
  id: string;
  defaultOrder: number;
  name: string;
  tier: 'Tier 1' | 'Tier 2' | 'Tier 3';
  category: 'Cloud CDN' | 'HLS Mirror' | 'Direct HTTP' | 'Manifest Resolver';
  enabled: boolean;
}

const SOURCES_STORAGE_KEY = 'fluxhub_builtin_sources_v1';
const PARALLEL_GATHER_KEY = 'fluxhub_parallel_gather_5s_v1';
const LOCAL_FEBBOX_TOKEN_KEY = 'fluxhub_local_febbox_token_v1';
const UI_PREFS_KEY = 'fluxhub_ui_prefs_v1';

export type PlayerEngineMode = 'auto' | 'native' | 'web';

export interface FluxHubUiPrefs {
  highContrastFocus: boolean;
  compactPosterLabels: boolean;
  autoplayNextEpisode: boolean;
  hardwareAcceleration: boolean;
  playerEngine: PlayerEngineMode;
  defaultAudioLang: 'English' | 'Original' | 'Hindi';
  defaultSubtitleLang: 'Off' | 'English' | 'Hindi' | 'Spanish' | 'Auto';
  showFullSynopsis: boolean;
  showContentRatings: boolean;
}

export const DEFAULT_UI_PREFS: FluxHubUiPrefs = {
  highContrastFocus: true,
  compactPosterLabels: false,
  autoplayNextEpisode: true,
  hardwareAcceleration: true,
  playerEngine: 'auto',
  defaultAudioLang: 'English',
  defaultSubtitleLang: 'Off',
  showFullSynopsis: true,
  showContentRatings: true,
};

export function loadUiPrefs(): FluxHubUiPrefs {
  try {
    const raw = localStorage.getItem(UI_PREFS_KEY);
    if (raw) return { ...DEFAULT_UI_PREFS, ...(JSON.parse(raw) as Partial<FluxHubUiPrefs>) };
  } catch {
    // ignore
  }
  return DEFAULT_UI_PREFS;
}

export function saveUiPrefs(prefs: FluxHubUiPrefs) {
  try {
    localStorage.setItem(UI_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function createDefaultBuiltInSources(): BuiltInSourceEntry[] {
  const categories: BuiltInSourceEntry['category'][] = [
    'Cloud CDN',
    'HLS Mirror',
    'Direct HTTP',
    'Manifest Resolver',
  ];
  return Array.from({ length: 70 }, (_, idx) => {
    const num = idx + 1;
    const tier: BuiltInSourceEntry['tier'] =
      num <= 20 ? 'Tier 1' : num <= 48 ? 'Tier 2' : 'Tier 3';
    const category = categories[idx % categories.length];
    return {
      id: `flux-src-${num}`,
      defaultOrder: num,
      name: `FluxNode ${String(num).padStart(2, '0')} · ${category}`,
      tier,
      category,
      enabled: true,
    };
  });
}

export function loadBuiltInSources(): BuiltInSourceEntry[] {
  try {
    const raw = localStorage.getItem(SOURCES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as BuiltInSourceEntry[];
      if (Array.isArray(parsed) && parsed.length === 70) {
        return parsed;
      }
    }
  } catch {
    // fallback to defaults
  }
  return createDefaultBuiltInSources();
}

export function saveBuiltInSources(list: BuiltInSourceEntry[]) {
  try {
    localStorage.setItem(SOURCES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

export function resetBuiltInSources(): BuiltInSourceEntry[] {
  const defaults = createDefaultBuiltInSources();
  saveBuiltInSources(defaults);
  return defaults;
}

export function loadParallelGatherMode(): boolean {
  try {
    const raw = localStorage.getItem(PARALLEL_GATHER_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
}

export function saveParallelGatherMode(enabled: boolean) {
  try {
    localStorage.setItem(PARALLEL_GATHER_KEY, String(enabled));
  } catch {
    // ignore
  }
}

export function loadLocalFebBoxToken(): string {
  try {
    return localStorage.getItem(LOCAL_FEBBOX_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function saveLocalFebBoxToken(token: string) {
  try {
    localStorage.setItem(LOCAL_FEBBOX_TOKEN_KEY, token.trim());
  } catch {
    // ignore
  }
}

export function clearLocalFebBoxToken() {
  try {
    localStorage.removeItem(LOCAL_FEBBOX_TOKEN_KEY);
  } catch {
    // ignore
  }
}
