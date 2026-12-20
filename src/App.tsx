import React, { lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FeaturedStage } from './components/FeaturedStage';
import { TimeSlotGrid } from './components/TimeSlotGrid';
import {
  buildMockEPG,
  FALLBACK_HBO_CHANNELS,
  FALLBACK_INDIA_CHANNELS,
  getChannel4Slots,
  getUpcomingTimeSlots,
  pickFeaturedHBOChannel,
} from './data/mockData';
import { Channel, FilterPill } from './types';
import { FocusProvider, useFocusManager } from './utils/FocusManager';
import { parseM3UAsync } from './utils/M3UParser';
import {
  GLOBAL_INDEX_M3U_URL,
  INDIA_M3U_URL,
  isPlaylistCacheStale,
  loadCachedPlaylist,
  PLAYLIST_CACHE_TTL_MS,
  saveCachedPlaylist,
} from './utils/storage';

const LazyPlayerOSD = lazy(() => import('./components/PlayerOSD'));

function orderFeaturedFirst(list: Channel[]): Channel[] {
  const featured = pickFeaturedHBOChannel(list);
  const rest = list.filter((c) => c.id !== featured.id);
  const hasFeaturedInList = list.some((c) => c.id === featured.id);
  return hasFeaturedInList ? [featured, ...rest] : list;
}

const TVAppShell: React.FC = () => {
  const [channels, setChannels] = useState<Channel[]>(() => {
    const cached = loadCachedPlaylist();
    const initial = cached ? cached.channels : [...FALLBACK_HBO_CHANNELS, ...FALLBACK_INDIA_CHANNELS];
    return orderFeaturedFirst(initial);
  });
  const [isGridExpanded, setIsGridExpanded] = useState(false);
  const [filterPill, setFilterPill] = useState<FilterPill>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [playingChannel, setPlayingChannel] = useState<Channel | null>(null);
  const [slotEpoch, setSlotEpoch] = useState(() => Math.floor(Date.now() / (30 * 60 * 1000)));

  const abortRef = useRef<AbortController | null>(null);
  const pendingOtaReloadRef = useRef(false);
  const playingChannelRef = useRef<Channel | null>(null);
  playingChannelRef.current = playingChannel;
  const { setFocus } = useFocusManager();

  // Recompute EPG & timeSlots cleanly only when crossing a 30-minute boundary
  useEffect(() => {
    const id = window.setInterval(() => {
      const nextEpoch = Math.floor(Date.now() / (30 * 60 * 1000));
      setSlotEpoch((prev) => (prev === nextEpoch ? prev : nextEpoch));
    }, 30000);
    return () => window.clearInterval(id);
  }, []);

  const epg = useMemo(() => buildMockEPG(slotEpoch * 30 * 60 * 1000), [slotEpoch]);
  const timeSlots = useMemo(() => getUpcomingTimeSlots(slotEpoch * 30 * 60 * 1000), [slotEpoch]);

  const fetchIndiaThenHBO = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setIsRefreshing(true);

    // Stage 1: Fast India playlist fetch & immediate render
    let indiaList: Channel[] = FALLBACK_INDIA_CHANNELS;
    try {
      const res = await fetch(INDIA_M3U_URL, { signal: controller.signal });
      if (res.ok) {
        const text = await res.text();
        const parsed = await parseM3UAsync(text, 'india', false, controller.signal);
        if (parsed.length > 0) {
          indiaList = parsed;
        }
      }
    } catch {
      // Keep compact India fallback
    }

    if (controller.signal.aborted) return;

    setChannels((prev) => {
      const existingHbo = prev.filter((c) => c.region === 'hbo');
      return [...(existingHbo.length > 0 ? existingHbo : FALLBACK_HBO_CHANNELS), ...indiaList];
    });

    // Stage 2: Scan index.m3u asynchronously in background for HBO-only channels
    let hboList: Channel[] = FALLBACK_HBO_CHANNELS;
    try {
      const hboRes = await fetch(GLOBAL_INDEX_M3U_URL, { signal: controller.signal });
      if (hboRes.ok) {
        const fullText = await hboRes.text();
        const parsedHbo = await parseM3UAsync(fullText, 'hbo', true, controller.signal);
        if (parsedHbo.length > 0) {
          hboList = parsedHbo;
        }
      }
    } catch {
      // Keep compact HBO fallback
    }

    if (controller.signal.aborted) return;

    const seenUrls = new Set(hboList.map((c) => c.url));
    const dedupedIndia = indiaList.filter((c) => !seenUrls.has(c.url));
    const merged = orderFeaturedFirst([...hboList, ...dedupedIndia]);

    setChannels(merged);
    saveCachedPlaylist(merged, true);
    setIsRefreshing(false);
  }, []);

  // Stale-while-revalidate: render first from cache/fallback, then auto-refresh in background if missing or >6h old
  useEffect(() => {
    const cached = loadCachedPlaylist();
    let timerId = 0;
    let rafId = 0;

    if (!cached || isPlaylistCacheStale(cached.timestamp)) {
      rafId = window.requestAnimationFrame(() => {
        timerId = window.setTimeout(() => {
          fetchIndiaThenHBO();
        }, 50);
      });
    }

    const periodicId = window.setInterval(() => {
      fetchIndiaThenHBO();
    }, PLAYLIST_CACHE_TTL_MS);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      window.clearInterval(periodicId);
      abortRef.current?.abort();
    };
  }, [fetchIndiaThenHBO]);

  // Production OTA version check (GitHub Pages auto-update without Play Store)
  useEffect(() => {
    if (!import.meta.env.PROD) return;

    const checkAppVersion = async () => {
      try {
        const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { buildId?: string };
        if (data.buildId && data.buildId !== __APP_BUILD_ID__) {
          if (!playingChannelRef.current) {
            window.location.reload();
          } else {
            pendingOtaReloadRef.current = true;
          }
        }
      } catch {
        // Ignore offline/network errors during background version check
      }
    };

    const bootTimer = window.setTimeout(checkAppVersion, 10000);
    const intervalId = window.setInterval(checkAppVersion, 60 * 60 * 1000);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
    };
  }, []);

  const featuredHBO = useMemo(() => pickFeaturedHBOChannel(channels), [channels]);

  const filteredChannels = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();

    return channels.filter((ch) => {
      if (filterPill === 'HBO' && ch.region !== 'hbo') return false;
      if (filterPill !== 'All' && filterPill !== 'HBO' && ch.category !== filterPill) return false;

      if (!q) return true;
      if (ch.name.toLowerCase().includes(q)) return true;

      const slots = getChannel4Slots(epg, ch, timeSlots);
      if (slots.now.title.toLowerCase().includes(q)) return true;
      return slots.future.some((f) => f.title.toLowerCase().includes(q));
    });
  }, [channels, deferredSearch, epg, filterPill, timeSlots]);

  const handleCollapseToStage = useCallback(() => {
    setIsGridExpanded(false);
  }, []);

  // Child FeaturedStage useEffect enables stage_fullscreen before this parent effect runs
  useEffect(() => {
    if (!isGridExpanded) {
      setFocus('stage_fullscreen');
    }
  }, [isGridExpanded, setFocus]);

  const handleExpandGrid = useCallback(() => {
    setIsGridExpanded(true);
    window.requestAnimationFrame(() => setFocus('row_0'));
  }, [setFocus]);

  const handleMoveDownToGrid = useCallback(() => {
    if (filteredChannels.length > 0) {
      setFocus('row_0');
    } else {
      setIsGridExpanded(true);
      window.requestAnimationFrame(() => setFocus('grid_back_hbo'));
    }
  }, [filteredChannels.length, setFocus]);

  useEffect(() => {
    const onBack = () => {
      if (playingChannel) {
        setPlayingChannel(null);
      } else if (isGridExpanded) {
        handleCollapseToStage();
      } else {
        setFocus('stage_fullscreen');
      }
    };
    window.addEventListener('velotv-back', onBack);
    return () => window.removeEventListener('velotv-back', onBack);
  }, [handleCollapseToStage, isGridExpanded, playingChannel, setFocus]);

  // Initial focus on Featured Live Player Fullscreen button
  useEffect(() => {
    const id = window.setTimeout(() => setFocus('stage_fullscreen'), 30);
    return () => window.clearTimeout(id);
  }, [setFocus]);

  const handleClosePlayer = useCallback(() => {
    setPlayingChannel(null);
    if (pendingOtaReloadRef.current) {
      window.location.reload();
    }
  }, []);

  return (
    <div className="relative w-screen h-screen bg-[#0A0D12] text-[#E6EDF3] overflow-hidden">
      <FeaturedStage
        channel={featuredHBO}
        epg={epg}
        timeSlots={timeSlots}
        isCollapsed={isGridExpanded}
        isPausedByOverlay={playingChannel !== null}
        onOpenFullscreen={setPlayingChannel}
        onExpandGrid={handleExpandGrid}
        onMoveDownToGrid={handleMoveDownToGrid}
      />

      <TimeSlotGrid
        channels={filteredChannels}
        epg={epg}
        timeSlots={timeSlots}
        isExpanded={isGridExpanded}
        filterPill={filterPill}
        searchQuery={searchQuery}
        isRefreshing={isRefreshing}
        onChangeFilter={setFilterPill}
        onChangeSearch={setSearchQuery}
        onExpand={() => setIsGridExpanded(true)}
        onCollapseToStage={handleCollapseToStage}
        onRefresh={fetchIndiaThenHBO}
        onPlayChannel={setPlayingChannel}
      />

      {playingChannel && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-black flex items-center justify-center text-sm text-[#E6EDF3]">
              Opening Player…
            </div>
          }
        >
          <LazyPlayerOSD channel={playingChannel} epg={epg} onClose={handleClosePlayer} />
        </Suspense>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  const handleBack = useCallback(() => {
    window.dispatchEvent(new CustomEvent('velotv-back'));
  }, []);

  return (
    <FocusProvider onBack={handleBack}>
      <TVAppShell />
    </FocusProvider>
  );
};

export default App;
