import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getChannel4Slots } from '../data/mockData';
import { Channel, EPGMap, FILTER_PILLS, FilterPill } from '../types';
import { Direction, useFocusable, useFocusManager } from '../utils/FocusManager';
import { ChannelLogo } from './ChannelLogo';
import { RetryIcon } from './Icons';

interface TimeSlotGridProps {
  channels: Channel[];
  epg: EPGMap;
  timeSlots: number[];
  isExpanded: boolean;
  filterPill: FilterPill;
  searchQuery: string;
  isRefreshing: boolean;
  onChangeFilter: (pill: FilterPill) => void;
  onChangeSearch: (q: string) => void;
  onExpand: () => void;
  onCollapseToStage: () => void;
  onRefresh: () => void;
  onPlayChannel: (channel: Channel) => void;
}

const ROW_HEIGHT = 76;
const ROW_GAP = 8;
const ROW_STRIDE = ROW_HEIGHT + ROW_GAP;
const GRID_COLS_CSS = '200px repeat(4, minmax(180px, 1fr))';

function formatSlotTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const GridClock: React.FC = React.memo(() => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className="text-xs font-semibold text-[#3B82F6] bg-[#0A0D12] border border-white/10 rounded-lg px-2.5 py-1 shrink-0">
      {formatSlotTime(nowMs)}
    </span>
  );
});

const BarButton: React.FC<{
  id: string;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
  className?: string;
  title?: string;
  children: React.ReactNode;
}> = React.memo(({ id, active = false, disabled = false, onPress, className = '', title, children }) => {
  const { ref, focusSelf } = useFocusable({
    id,
    zone: 'gridbar',
    disabled,
    onEnter: onPress,
  });

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      title={title}
      onClick={() => {
        focusSelf();
        onPress();
      }}
      className={`tv-focusable whitespace-nowrap ${
        active
          ? 'bg-[#3B82F6] text-white'
          : 'bg-[#1C2433] text-[#E6EDF3] border border-white/10 hover:bg-[#232D40]'
      } ${className}`}
    >
      {children}
    </button>
  );
});

const ChannelRow: React.FC<{
  channel: Channel;
  index: number;
  epg: EPGMap;
  timeSlots: number[];
  onPlay: (ch: Channel) => void;
}> = React.memo(({ channel, index, epg, timeSlots, onPlay }) => {
  const { ref, focusSelf } = useFocusable({
    id: `row_${index}`,
    zone: 'rows',
    onEnter: () => onPlay(channel),
  });

  const { now, future, progress, isLiveFallback } = getChannel4Slots(epg, channel, timeSlots);

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={() => {
        focusSelf();
        onPlay(channel);
      }}
      style={{ height: ROW_HEIGHT, gridTemplateColumns: GRID_COLS_CSS }}
      className="tv-row-focusable w-full rounded-xl bg-[#121720] border border-white/10 px-4 grid items-center gap-4 text-left hover:bg-[#161D29]"
    >
      {/* Column 0: Channel Logo + Name */}
      <div className="flex items-center gap-3 min-w-0 pr-2 border-r border-white/10">
        <ChannelLogo name={channel.name} logo={channel.logo} region={channel.region} size={40} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold text-[#E6EDF3] truncate">{channel.name}</div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#8B949E]">
            {channel.region === 'hbo' ? 'HBO' : channel.category}
          </div>
        </div>
      </div>

      {/* Column 1: Now (Current Time) with left accent border + live progress bar */}
      <div className="min-w-0 h-full flex flex-col justify-center border-l-2 border-[#3B82F6] pl-2.5 py-0.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#E6EDF3] truncate">{now.title}</span>
          {isLiveFallback && (
            <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-red-500/15 text-red-400 shrink-0">
              LIVE
            </span>
          )}
        </div>
        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#0A0D12] overflow-hidden">
          <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${progress}%` }} />
        </div>
      </div>

      {/* Columns 2, 3, 4: Future Slots (+30m, +60m, +90m) */}
      {future.map((slot, sIdx) => (
        <div key={sIdx} className="min-w-0 h-full flex flex-col justify-center pr-1">
          <div className="text-[10px] font-medium text-[#8B949E] leading-tight">
            {formatSlotTime(slot.start)}
          </div>
          <div className="text-xs font-medium text-[#E6EDF3]/90 truncate mt-0.5 leading-snug">
            {slot.title}
          </div>
        </div>
      ))}
    </button>
  );
});

const GRIDBAR_IDS = [
  'grid_back_hbo',
  'grid_search',
  ...FILTER_PILLS.map((p) => `pill_${p.id}`),
  'grid_refresh',
] as const;

export const TimeSlotGrid: React.FC<TimeSlotGridProps> = ({
  channels,
  epg,
  timeSlots,
  isExpanded,
  filterPill,
  searchQuery,
  isRefreshing,
  onChangeFilter,
  onChangeSearch,
  onExpand,
  onCollapseToStage,
  onRefresh,
  onPlayChannel,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [scrollHeight, setScrollHeight] = useState(400);
  const [scrollTop, setScrollTop] = useState(0);
  const { setFocus, registerZoneNavigator, unregisterZoneNavigator } = useFocusManager();

  const searchFocus = useFocusable({
    id: 'grid_search',
    zone: 'gridbar',
    disabled: !isExpanded,
    onEnter: () => searchInputRef.current?.focus(),
  });

  // Measure actual scrollable viewport height cleanly
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setScrollHeight(el.clientHeight);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isExpanded]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [filterPill, searchQuery]);

  const ensureRowVisible = useCallback((rowIdx: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const top = rowIdx * ROW_STRIDE;
    const bottom = top + ROW_HEIGHT;
    if (top < el.scrollTop + 4) {
      el.scrollTop = Math.max(0, top - 4);
      setScrollTop(el.scrollTop);
    } else if (bottom > el.scrollTop + el.clientHeight - 4) {
      el.scrollTop = bottom - el.clientHeight + 8;
      setScrollTop(el.scrollTop);
    }
  }, []);

  // D-pad navigation for Grid Bar & Virtualized Rows
  useEffect(() => {
    registerZoneNavigator('gridbar', {
      onNavigate: (dir: Direction, currentId: string) => {
        const idx = GRIDBAR_IDS.indexOf(currentId as (typeof GRIDBAR_IDS)[number]);
        if (idx === -1) return;

        if (dir === 'left' && idx > 0) {
          setFocus(GRIDBAR_IDS[idx - 1]);
        } else if (dir === 'right' && idx < GRIDBAR_IDS.length - 1) {
          setFocus(GRIDBAR_IDS[idx + 1]);
        } else if (dir === 'up') {
          onCollapseToStage();
        } else if (dir === 'down' && channels.length > 0) {
          ensureRowVisible(0);
          setFocus('row_0');
        }
      },
    });

    registerZoneNavigator('rows', {
      onNavigate: (dir: Direction, currentId: string) => {
        if (!currentId.startsWith('row_')) return;
        const idx = Number(currentId.slice(4));

        if (dir === 'up') {
          if (idx <= 0) {
            if (isExpanded) {
              setFocus('grid_back_hbo');
            } else {
              onCollapseToStage();
            }
            return;
          }
          const next = idx - 1;
          ensureRowVisible(next);
          setFocus(`row_${next}`);
          window.requestAnimationFrame(() => setFocus(`row_${next}`));
          return;
        }

        if (dir === 'down') {
          if (idx + 1 >= channels.length) return;
          // Continuing past the first row collapses the top player into 100vh full-screen grid
          if (!isExpanded && idx === 0) {
            onExpand();
          }
          const next = idx + 1;
          ensureRowVisible(next);
          setFocus(`row_${next}`);
          window.requestAnimationFrame(() => setFocus(`row_${next}`));
        }
      },
    });

    return () => {
      unregisterZoneNavigator('gridbar');
      unregisterZoneNavigator('rows');
    };
  }, [
    channels.length,
    ensureRowVisible,
    isExpanded,
    onCollapseToStage,
    onExpand,
    registerZoneNavigator,
    setFocus,
    unregisterZoneNavigator,
  ]);

  // In split-screen peek, constrain virtualization window to bottom 48vh
  const effectiveHeight = isExpanded ? scrollHeight : Math.min(scrollHeight, Math.round(window.innerHeight * 0.48));
  const startRow = Math.max(0, Math.floor(scrollTop / ROW_STRIDE) - 1);
  const visibleCount = Math.ceil(effectiveHeight / ROW_STRIDE) + 2;
  const endRow = Math.min(channels.length - 1, startRow + visibleCount);
  const totalHeight = channels.length > 0 ? channels.length * ROW_STRIDE + 8 : 0;

  return (
    <section
      aria-label="Channel Time-Slot Guide"
      className={`tv-gpu-slide absolute inset-0 h-screen bg-[#0A0D12] flex flex-col px-5 pb-3 ${
        isExpanded ? 'translate-y-0 pt-3' : 'translate-y-[52vh] pt-2'
      }`}
    >
      {/* Top Bar inside Expanded Full-Screen Grid (Search + Category Pills + Back to HBO) */}
      {isExpanded ? (
        <div className="shrink-0 mb-2.5 flex items-center justify-between gap-3 flex-wrap bg-[#121720] border border-white/10 rounded-xl px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <BarButton
              id="grid_back_hbo"
              onPress={onCollapseToStage}
              className="px-3 py-1.5 rounded-full text-xs font-semibold"
            >
              ↑ Back to HBO
            </BarButton>

            <GridClock />

            <div
              ref={searchFocus.ref as React.RefObject<HTMLDivElement>}
              onClick={() => {
                searchFocus.focusSelf();
                searchInputRef.current?.focus();
              }}
              className="tv-focusable bg-[#0A0D12] border border-white/10 rounded-lg px-3 py-1.5 w-56"
            >
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onChangeSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'ArrowDown') {
                    e.currentTarget.blur();
                    if (e.key === 'ArrowDown' && channels.length > 0) {
                      e.preventDefault();
                      setFocus('row_0');
                    }
                  }
                }}
                placeholder="Search channel or show…"
                className="w-full bg-transparent text-xs text-[#E6EDF3] placeholder-[#8B949E] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {FILTER_PILLS.map((pill) => (
              <BarButton
                key={pill.id}
                id={`pill_${pill.id}`}
                active={filterPill === pill.id}
                onPress={() => onChangeFilter(pill.id)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold"
              >
                {pill.label}
              </BarButton>
            ))}

            <BarButton
              id="grid_refresh"
              onPress={onRefresh}
              title="Refresh India + HBO playlists"
              className="p-2 rounded-full ml-1"
            >
              <RetryIcon className={`w-3.5 h-3.5 ${isRefreshing ? 'opacity-50' : ''}`} />
            </BarButton>
          </div>
        </div>
      ) : (
        <div className="shrink-0 mb-1.5 flex items-center justify-between px-1">
          <div className="flex items-center gap-2.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[#E6EDF3]">
              Live Guide (India + HBO)
            </span>
            <GridClock />
          </div>
          <button
            type="button"
            onClick={onExpand}
            className="text-xs font-medium text-[#8B949E] hover:text-[#E6EDF3]"
          >
            Press ↓ for Full Guide, Search & Categories
          </button>
        </div>
      )}

      {/* Aligned 5-Column Horizontal Timeline (overflow-x-auto keeps all 4 future slots aligned) */}
      <div className="flex-1 min-h-0 flex flex-col overflow-x-auto tv-scroll">
        <div className="min-w-[940px] flex-1 min-h-0 flex flex-col gap-2">
          {/* Sticky Time-Slot Column Header */}
          <div
            style={{ gridTemplateColumns: GRID_COLS_CSS }}
            className="shrink-0 px-4 py-2 rounded-lg bg-[#121720] border border-white/10 grid items-center gap-4 text-[11px] font-semibold uppercase tracking-wider text-[#8B949E]"
          >
            <div>Channel ({channels.length})</div>
            <div className="text-[#3B82F6]">Now • {formatSlotTime(timeSlots[0])}</div>
            <div>+30 min • {formatSlotTime(timeSlots[1])}</div>
            <div>+60 min • {formatSlotTime(timeSlots[2])}</div>
            <div>+90 min • {formatSlotTime(timeSlots[3])}</div>
          </div>

          {channels.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-xl bg-[#121720] border border-white/10 text-sm text-[#8B949E]">
              No channels match your current filter or search.
            </div>
          ) : (
            <div
              ref={scrollRef}
              onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
              className="flex-1 overflow-y-auto tv-scroll relative"
            >
              <div className="relative w-full" style={{ height: totalHeight, contain: 'layout style' }}>
                {channels.slice(startRow, endRow + 1).map((ch, idx) => {
                  const r = startRow + idx;
                  return (
                    <div
                      key={ch.id}
                      className="absolute left-0 right-0"
                      style={{ top: r * ROW_STRIDE + 2 }}
                    >
                      <ChannelRow
                        channel={ch}
                        index={r}
                        epg={epg}
                        timeSlots={timeSlots}
                        onPlay={onPlayChannel}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default TimeSlotGrid;
