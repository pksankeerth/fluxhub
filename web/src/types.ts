export type NavSection =
  | 'search'
  | 'home'
  | 'iptv_vod'
  | 'my_media'
  | 'discover'
  | 'watchlist'
  | 'media_hub'
  | 'settings';

export type ServerType = 'silo' | 'jellyfin' | 'emby' | 'webdav';

export interface MediaItem {
  id: string;
  imdbId?: string;
  tmdbId?: number;
  title: string;
  year: number;
  isSeries: boolean;
  isShort?: boolean;
  isAdult?: boolean;
  genres: string[];
  rating: number;
  votes: number;
  runtimeMinutes: number;
  synopsis: string;
  posterUrl?: string;
  backdropUrl?: string;
  sourceName: string;
  qualityBadge: '4K UHD' | '1080p' | '720p';
  language?: string;
  languageCode?: string;
  streamUrl?: string;
  progressPercent?: number;
  episodeLabel?: string;
  remainingLabel?: string;
  isCollection?: boolean;
  dateAdded?: string;
  contentType?: 'Movies' | 'Series' | 'Shows' | 'Soaps' | 'Live TV';
  xtreamSeriesId?: string;
  xtreamVodId?: string;
}

export interface ServerLibraryView {
  id: string;
  name: string;
  collectionType: string;
}

export interface WebDavEntry {
  name: string;
  path: string;
  isFolder: boolean;
  streamUrl?: string;
  sizeLabel?: string;
}

export interface StreamCandidate {
  id: string;
  title: string;
  url: string;
  sourceName: string;
  qualityLabel: '4K' | '1080p' | '720p' | 'SD';
  editionLabel: string;
  audioFormat: string;
  fileSizeLabel: string;
  latencyMs: number;
  isHls: boolean;
}

export type GenreFilterMode = 'any' | 'and' | 'exclude';

export interface DiscoverFilterState {
  sourceFilter: string;
  sortMode: 'Popular' | 'Top rated' | 'Updated' | 'Newest' | 'Most voted' | 'A–Z' | 'Oldest';
  searchQuery: string;
  typeFilter: 'All' | 'Movies' | 'TV Shows' | 'Shorts';
  genreMode: GenreFilterMode;
  includedGenres: string[];
  excludedGenres: string[];
  yearFilter: 'All' | 'This year' | '2020s' | '2010s' | '2000s' | '1990s' | 'Older';
}

export interface ServerConnection {
  type: ServerType;
  name: string;
  serverUrl: string;
  username: string;
  password: string;
  token?: string;
  userId?: string;
  connected: boolean;
  serverInfo?: string;
}

export interface IptvConfig {
  mode: 'm3u' | 'xtream';
  m3uUrl: string;
  xtreamHost: string;
  xtreamUser: string;
  xtreamPass: string;
  epgUrl?: string;
}

export interface IptvVodItem {
  id: string;
  title: string;
  category: string;
  categoryId?: string;
  isSeries: boolean;
  isLive?: boolean;
  contentType?: 'Movies' | 'Series' | 'Shows' | 'Soaps' | 'Live TV';
  posterUrl?: string;
  streamUrl: string;
  xtreamSeriesId?: string;
  xtreamVodId?: string;
}

export interface XtreamEpisode {
  id: string;
  season: number;
  episodeNum: number;
  title: string;
  streamUrl: string;
}

export interface StremioAddonConfig {
  id: string;
  name: string;
  manifestUrl: string;
  enabled: boolean;
  version?: string;
}

export type DebridServiceId = 'real_debrid' | 'torbox' | 'all_debrid' | 'premiumize' | 'easynews';

export interface DebridConfig {
  id: DebridServiceId;
  name: string;
  apiKey: string;
  enabled: boolean;
  statusText?: string;
}

export type ContentRatingLevel = 'kids' | 'pg' | 'pg13' | 'unrestricted';

export interface FloxProfile {
  id: string;
  name: string;
  avatarEmoji: string;
  avatarColor: string;
  isAdmin: boolean;
  isKids: boolean;
  hasPin: boolean;
  pinHash?: string;
  maxRating?: ContentRatingLevel;
  blockedGenres?: string[];
  watchlistIds: string[];
  continueWatchingIds: string[];
  favouriteIds: string[];
  updatedAt: number;
}

export interface SmtpConfig {
  host: string;
  port: number;
  username: string;
  password: string;
  sender: string;
  recipient: string;
  relayUrl: string;
}

export interface ReleaseNotification {
  version: string;
  title: string;
  highlights: string[];
  publishedAt?: string;
  apkUrl?: string;
  isUpdateAvailable: boolean;
}
