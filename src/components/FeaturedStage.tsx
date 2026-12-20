import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getChannel4Slots } from '../data/mockData';
import { Channel, EPGMap } from '../types';
import { Direction, useFocusable, useFocusManager } from '../utils/FocusManager';
import { PlayIcon, RetryIcon } from './Icons';

interface FeaturedStageProps {
  channel: Channel;
  epg: EPGMap;
  timeSlots: number[];
  isCollapsed: boolean;
  isPausedByOverlay: boolean;
  onOpenFullscreen: (channel: Channel) => void;
  onExpandGrid: () => void;
  onMoveDownToGrid: () => void;
}

const STAGE_IDS = ['stage_fullscreen', 'stage_retry', 'stage_expand'] as const;

export const FeaturedStage: React.FC<FeaturedStageProps> = React.memo(
  ({
    channel,
    epg,
    timeSlots,
    isCollapsed,
    isPausedByOverlay,
    onOpenFullscreen,
    onExpandGrid,
    onMoveDownToGrid,
  }) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const hlsRef = useRef<any>(null);
    const timeoutRef = useRef<number | null>(null);
    const retryTimerRef = useRef<number | null>(null);
    const autoRetryRef = useRef(0);

    const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');
    const [retryToken, setRetryToken] = useState(0);

    const { setFocus, registerZoneNavigator, unregisterZoneNavigator } = useFocusManager();

    const handleRetry = useCallback(() => {
      autoRetryRef.current = 0;
      setRetryToken((t) => t + 1);
    }, []);

    const fullscreenBtn = useFocusable({
      id: 'stage_fullscreen',
      zone: 'stage',
      disabled: isCollapsed,
      onEnter: () => onOpenFullscreen(channel),
    });

    const retryBtn = useFocusable({
      id: 'stage_retry',
      zone: 'stage',
      disabled: isCollapsed,
      onEnter: handleRetry,
    });

    const expandBtn = useFocusable({
      id: 'stage_expand',
      zone: 'stage',
      disabled: isCollapsed,
      onEnter: onExpandGrid,
    });

    useEffect(() => {
      if (isCollapsed) return;

      registerZoneNavigator('stage', {
        onNavigate: (dir: Direction, currentId: string) => {
          const idx = STAGE_IDS.indexOf(currentId as (typeof STAGE_IDS)[number]);
          if (idx === -1) return;

          if (dir === 'left' && idx > 0) {
            setFocus(STAGE_IDS[idx - 1]);
          } else if (dir === 'right' && idx < STAGE_IDS.length - 1) {
            setFocus(STAGE_IDS[idx + 1]);
          } else if (dir === 'down') {
            onMoveDownToGrid();
          }
        },
      });
      return () => unregisterZoneNavigator('stage');
    }, [isCollapsed, onMoveDownToGrid, registerZoneNavigator, setFocus, unregisterZoneNavigator]);

    // Pause inline decoder when collapsed or fullscreen overlay is active to save RAM/CPU
    const shouldPlay = !isCollapsed && !isPausedByOverlay;

    useEffect(() => {
      autoRetryRef.current = 0;
    }, [channel.url]);

    useEffect(() => {
      let cancelled = false;
      const video = videoRef.current;
      if (!video) return;

      const destroyHls = () => {
        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }
      };

      const scheduleAutoRetryOrError = () => {
        if (cancelled) return;
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        destroyHls();

        if (autoRetryRef.current < 2) {
          autoRetryRef.current += 1;
          const delayMs = autoRetryRef.current === 1 ? 1500 : 3000;
          setStatus('loading');
          retryTimerRef.current = window.setTimeout(() => {
            if (!cancelled) setRetryToken((t) => t + 1);
          }, delayMs);
          return;
        }

        setStatus('error');
      };

      if (!shouldPlay) {
        destroyHls();
        video.pause();
        return;
      }

      setStatus('loading');
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      timeoutRef.current = window.setTimeout(() => {
        if (!cancelled) {
          scheduleAutoRetryOrError();
        }
      }, 9000);

      const bootStream = async () => {
        try {
          if (channel.url.toLowerCase().includes('.m3u8')) {
            const { default: Hls } = await import('hls.js');
            if (cancelled) return;

            if (Hls.isSupported()) {
              const hls = new Hls({
                enableWorker: true,
                lowLatencyMode: false,
                backBufferLength: 10,
                maxBufferLength: 15,
                maxMaxBufferLength: 20,
              });
              hlsRef.current = hls;

              hls.on(Hls.Events.MANIFEST_PARSED, () => {
                if (cancelled) return;
                video
                  .play()
                  .then(() => {
                    if (!cancelled) {
                      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
                      autoRetryRef.current = 0;
                      setStatus('playing');
                    }
                  })
                  .catch(() => {
                    if (!cancelled) scheduleAutoRetryOrError();
                  });
              });

              hls.on(Hls.Events.ERROR, (_e, data) => {
                if (cancelled || !data.fatal) return;
                scheduleAutoRetryOrError();
              });

              hls.loadSource(channel.url);
              hls.attachMedia(video);
              return;
            }
          }

          video.src = channel.url;
          await video.play();
          if (!cancelled) {
            if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
            autoRetryRef.current = 0;
            setStatus('playing');
          }
        } catch {
          if (!cancelled) {
            scheduleAutoRetryOrError();
          }
        }
      };

      bootStream();

      return () => {
        cancelled = true;
        if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
        if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
        destroyHls();
        video.pause();
        video.removeAttribute('src');
        video.load();
      };
    }, [channel.url, retryToken, shouldPlay]);

    const { now, future, progress } = getChannel4Slots(epg, channel, timeSlots);

    return (
      <section
        aria-label="Featured Live Player"
        className={`tv-gpu-slide absolute top-0 left-0 right-0 h-[52vh] bg-[#0D121B] overflow-hidden ${
          isCollapsed ? '-translate-y-full opacity-0 pointer-events-none' : 'translate-y-0 opacity-100'
        }`}
      >
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className="w-full h-full object-cover bg-[#080B10]"
          onPlaying={() => {
            if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
            setStatus('playing');
          }}
          onError={() => {
            if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
            setStatus('error');
          }}
        />

        {/* Sleek dark fallback stage when stream is offline/blocked */}
        {status === 'error' && (
          <div className="absolute inset-0 bg-[#0D121B] flex flex-col items-center justify-center px-6 text-center">
            <div className="text-xs font-semibold uppercase tracking-widest text-[#8B949E]">
              Featured Channel Offline
            </div>
            <div className="text-lg font-bold text-[#E6EDF3] mt-1">{channel.name}</div>
            <p className="text-xs text-[#8B949E] mt-1 max-w-md">
              Stream is currently offline or blocked in this network. Press Retry or scroll down to
              browse live India & HBO channels.
            </p>
          </div>
        )}

        {/* Apple TV-style clean bottom-left dark gradient overlay */}
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[#0A0D12] via-[#0A0D12]/80 to-transparent pointer-events-none" />

        <div className="absolute inset-x-0 bottom-0 px-7 pb-5 flex items-end justify-between gap-6">
          <div className="max-w-2xl min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-red-600/20 border border-red-500/40 text-[11px] font-bold tracking-wider text-red-400">
                <span className="w-2 h-2 rounded-full bg-red-500" />
                LIVE
              </span>
              <span className="text-xs font-semibold text-[#8B949E] uppercase tracking-wider">
                Featured Stage
              </span>
            </div>

            <h1 className="text-2xl font-bold text-[#E6EDF3] mt-1.5 truncate">{channel.name}</h1>

            <div className="mt-1.5 flex items-center gap-3 text-sm">
              <span className="font-medium text-[#E6EDF3] truncate">{now.title}</span>
              <span className="text-xs text-[#8B949E] shrink-0">
                • Up Next: {future[0].title}
              </span>
            </div>

            <div className="mt-2.5 h-1 w-72 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-[#3B82F6]"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              ref={fullscreenBtn.ref as React.RefObject<HTMLButtonElement>}
              type="button"
              onClick={() => {
                fullscreenBtn.focusSelf();
                onOpenFullscreen(channel);
              }}
              className="tv-focusable inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#E6EDF3] text-[#0A0D12] text-xs font-bold"
            >
              <PlayIcon className="w-3.5 h-3.5" />
              Fullscreen
            </button>

            <button
              ref={retryBtn.ref as React.RefObject<HTMLButtonElement>}
              type="button"
              onClick={() => {
                retryBtn.focusSelf();
                handleRetry();
              }}
              className="tv-focusable inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#1C2433] text-[#E6EDF3] border border-white/15 text-xs font-semibold"
            >
              <RetryIcon className="w-3.5 h-3.5" />
              Retry
            </button>

            <button
              ref={expandBtn.ref as React.RefObject<HTMLButtonElement>}
              type="button"
              onClick={() => {
                expandBtn.focusSelf();
                onExpandGrid();
              }}
              className="tv-focusable inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-[#121720] text-[#E6EDF3] border border-white/15 text-xs font-semibold"
            >
              All Channels ↓
            </button>
          </div>
        </div>
      </section>
    );
  }
);
