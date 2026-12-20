import { Channel } from '../types';

export const INDIA_M3U_URL = 'https://iptv-org.github.io/iptv/countries/in.m3u';
export const GLOBAL_INDEX_M3U_URL = 'https://iptv-org.github.io/iptv/index.m3u';

const CACHE_KEY = 'velotv_india_hbo_cache_v2';
export const PLAYLIST_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6-hour background auto-refresh

export interface CachedPlaylist {
  channels: Channel[];
  hasHBO: boolean;
  timestamp: number;
}

export function isPlaylistCacheStale(timestamp: number): boolean {
  return !timestamp || Date.now() - timestamp > PLAYLIST_CACHE_TTL_MS;
}

export function loadCachedPlaylist(): CachedPlaylist | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPlaylist;
    if (!Array.isArray(parsed.channels) || parsed.channels.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedPlaylist(channels: Channel[], hasHBO: boolean): void {
  const limits = [1500, 800, 400];
  for (const limit of limits) {
    try {
      const hbo = channels.filter((c) => c.region === 'hbo');
      const india = channels
        .filter((c) => c.region === 'india')
        .slice(0, Math.max(0, limit - hbo.length));
      localStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          channels: [...hbo, ...india],
          hasHBO,
          timestamp: Date.now(),
        })
      );
      return;
    } catch {
      // Retry with smaller cap if localStorage quota is tight
    }
  }
}
