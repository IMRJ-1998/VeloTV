import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getChannel4Slots, getUpcomingTimeSlots } from '../data/mockData';
import { Channel, EPGMap } from '../types';
import { Direction, useFocusable, useFocusManager } from '../utils/FocusManager';
import { BackIcon, PauseIcon, PlayIcon, RetryIcon, SubtitleIcon } from './Icons';

interface SubtitleTrackInfo {
  id: number;
  label: string;
}

const SUBTITLE_PREF_KEY = 'velotv_subtitles_enabled_v1';

function loadSubtitlePref(): boolean {
  try {
    return localStorage.getItem(SUBTITLE_PREF_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveSubtitlePref(enabled: boolean): void {
  try {
    localStorage.setItem(SUBTITLE_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

interface PlayerOSDProps {
  channel: Channel;
  epg: EPGMap;
  onClose: () => void;
}

const OSD_IDS = ['osd_play', 'osd_cc', 'osd_retry', 'osd_back'] as const;

const OSDButton: React.FC<{
  id: string;
  label: string;
  primary?: boolean;
  onPress: () => void;
  children: React.ReactNode;
}> = React.memo(({ id, label, primary, onPress, children }) => {
  const { ref, focusSelf } = useFocusable({
    id,
    zone: 'player',
    onEnter: onPress,
  });

  return (
    <button
      ref={ref as React.RefObject<HTMLButtonElement>}
      type="button"
      onClick={() => {
        focusSelf();
        onPress();
      }}
      className={`tv-focusable inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold ${
        primary
          ? 'bg-[#3B82F6] text-white'
          : 'bg-[#1C2433] text-[#E6EDF3] border border-white/10'
      }`}
    >
      {children}
      <span>{label}</span>
    </button>
  );
});

export const PlayerOSD: React.FC<PlayerOSDProps> = ({ channel, epg, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const hlsRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const dashRef = useRef<any>(null);
  const hideTimerRef = useRef<number | null>(null);
  const timeoutRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const autoRetryCountRef = useRef(0);

  const [osdVisible, setOsdVisible] = useState(true);
  const [isPlaying, setIsPlaying] = useState(true);
  const [status, setStatus] = useState<'loading' | 'playing' | 'error'>('loading');
  const [loadingMsg, setLoadingMsg] = useState<string>('');
  const [errorDetail, setErrorDetail] = useState('');
  const [retryCount, setRetryCount] = useState(0);
  const [subtitlesEnabled, setSubtitlesEnabled] = useState<boolean>(() => loadSubtitlePref());
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrackInfo[]>([]);
  const [activeSubtitleIdx, setActiveSubtitleIdx] = useState<number>(0);
  const subtitlesEnabledRef = useRef(subtitlesEnabled);
  subtitlesEnabledRef.current = subtitlesEnabled;
  const activeSubtitleIdxRef = useRef(activeSubtitleIdx);
  activeSubtitleIdxRef.current = activeSubtitleIdx;

  const { setScopeZone, setFocus, registerZoneNavigator, unregisterZoneNavigator } =
    useFocusManager();

  const wakeOsd = useCallback(() => {
    setOsdVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => setOsdVisible(false), 4000);
  }, []);

  useEffect(() => {
    setScopeZone('player');
    const id = window.setTimeout(() => setFocus('osd_play'), 20);
    wakeOsd();

    registerZoneNavigator('player', {
      onNavigate: (dir: Direction, currentId: string) => {
        wakeOsd();
        const idx = OSD_IDS.indexOf(currentId as (typeof OSD_IDS)[number]);
        if (idx === -1) return;
        if (dir === 'left' && idx > 0) setFocus(OSD_IDS[idx - 1]);
        if (dir === 'right' && idx < OSD_IDS.length - 1) setFocus(OSD_IDS[idx + 1]);
      },
    });

    const onActivity = () => wakeOsd();
    window.addEventListener('keydown', onActivity);
    window.addEventListener('mousemove', onActivity);

    return () => {
      window.clearTimeout(id);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      window.removeEventListener('keydown', onActivity);
      window.removeEventListener('mousemove', onActivity);
      unregisterZoneNavigator('player');
      setScopeZone(null);
    };
  }, [registerZoneNavigator, setFocus, setScopeZone, unregisterZoneNavigator, wakeOsd]);

  // Reset auto-retry budget whenever switching to a different channel
  useEffect(() => {
    autoRetryCountRef.current = 0;
  }, [channel.url]);

  useEffect(() => {
    let cancelled = false;
    const dash = dashRef.current;
    if (dash) {
      dash.enableText(subtitlesEnabled);
      if (subtitlesEnabled && subtitleTracks.length > 0) {
        dash.setTextTrack(Math.min(activeSubtitleIdx, subtitleTracks.length - 1));
      } else {
        dash.setTextTrack(-1);
      }
    }

    const video = videoRef.current;
    if (!video) return;

    setStatus('loading');
    setSubtitleTracks([]);
    setActiveSubtitleIdx(0);
    setLoadingMsg(
      autoRetryCountRef.current > 0
        ? `Reconnecting automatically (${autoRetryCountRef.current}/2)…`
        : `Loading ${channel.name}…`
    );
    setErrorDetail('');

    const destroyPlayers = () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
      if (dashRef.current) {
        dashRef.current.destroy();
        dashRef.current = null;
      }
    };

    const scheduleAutoRetryOrFail = (reason: string) => {
      if (cancelled) return;
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      destroyPlayers();

      if (autoRetryCountRef.current < 2) {
        autoRetryCountRef.current += 1;
        const delayMs = autoRetryCountRef.current === 1 ? 1500 : 3000;
        setStatus('loading');
        setLoadingMsg(`Stream interrupted — retrying (${autoRetryCountRef.current}/2)…`);
        retryTimerRef.current = window.setTimeout(() => {
          if (!cancelled) setRetryCount((c) => c + 1);
        }, delayMs);
        return;
      }

      setStatus('error');
      setOsdVisible(true);
      setErrorDetail(reason);
    };

    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => {
      if (!cancelled) {
        scheduleAutoRetryOrFail('Stream timed out after automatic retries.');
      }
    }, 10000);

    const startPlayback = async () => {
      try {
        const lowerUrl = channel.url.toLowerCase();

        if (lowerUrl.includes('.mpd')) {
          const dashjs = await import('dashjs');
          if (cancelled) return;

          const player = dashjs.MediaPlayer().create();
          dashRef.current = player;

          player.updateSettings({
            streaming: {
              buffer: {
                bufferTimeAtTopQuality: 12,
                bufferToKeep: 10,
              },
            },
          });

          player.on(dashjs.MediaPlayer.events.TEXT_TRACKS_ADDED, (evt) => {
            if (cancelled) return;
            const rawTracks = (evt as { tracks?: Array<{ lang?: string; labels?: Array<{ text?: string }> }> }).tracks || [];
            const mapped: SubtitleTrackInfo[] = rawTracks.map((t, idx) => ({
              id: idx,
              label: t.labels?.[0]?.text || t.lang?.toUpperCase() || `Track ${idx + 1}`,
            }));
            setSubtitleTracks(mapped);
            const enabled = subtitlesEnabledRef.current;
            player.enableText(enabled);
            if (enabled && mapped.length > 0) {
              player.setTextTrack(Math.min(activeSubtitleIdxRef.current, mapped.length - 1));
            } else {
              player.setTextTrack(-1);
            }
          });

          player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
            if (cancelled) return;
            if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
            autoRetryCountRef.current = 0;
            setStatus('playing');
            setIsPlaying(true);
          });

          player.on(dashjs.MediaPlayer.events.ERROR, (evt) => {
            if (cancelled) return;
            const errObj = (evt as { error?: { message?: string; code?: number } }).error;
            const msg = errObj?.message || '';
            const reason = msg.toLowerCase().includes('cors') || msg.toLowerCase().includes('network')
              ? 'DASH stream blocked by browser CORS or offline. (Native Android TV ExoPlayer bypasses browser CORS.)'
              : msg || 'MPEG-DASH playback error.';
            scheduleAutoRetryOrFail(reason);
          });

          player.initialize(video, channel.url, true);
          return;
        }

        if (lowerUrl.endsWith('.ts') || lowerUrl.includes('/rtp/')) {
          if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
          setStatus('error');
          setOsdVisible(true);
          setErrorDetail(
            'Raw MPEG-TS / RTP stream detected — HTML5 <video> does not decode raw .ts/rtp feeds directly (plays natively in VLC and Android TV Media3 ExoPlayer).'
          );
          return;
        }

        if (lowerUrl.includes('.m3u8')) {
          const { default: Hls } = await import('hls.js');
          if (cancelled) return;

          if (Hls.isSupported()) {
            const hls = new Hls({
              enableWorker: true,
              lowLatencyMode: false,
              enableWebVTT: true,
              enableCEA708Captions: true,
              backBufferLength: 15,
              maxBufferLength: 20,
              maxMaxBufferLength: 30,
            });
            hlsRef.current = hls;

            const syncHlsSubtitles = () => {
              if (cancelled) return;
              const tracks: SubtitleTrackInfo[] = (hls.subtitleTracks || []).map(
                (t: { id: number; name?: string; lang?: string }, idx: number) => ({
                  id: typeof t.id === 'number' ? t.id : idx,
                  label: t.name || t.lang?.toUpperCase() || `Track ${idx + 1}`,
                })
              );
              setSubtitleTracks(tracks);

              const enabled = subtitlesEnabledRef.current;
              hls.subtitleDisplay = enabled;
              if (enabled && tracks.length > 0) {
                const chosen = Math.min(activeSubtitleIdxRef.current, tracks.length - 1);
                hls.subtitleTrack = chosen;
              } else {
                hls.subtitleTrack = -1;
              }
            };

            hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, syncHlsSubtitles);

            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              if (cancelled) return;
              syncHlsSubtitles();
              video
                .play()
                .then(() => {
                  if (!cancelled) {
                    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
                    autoRetryCountRef.current = 0;
                    setStatus('playing');
                    setIsPlaying(true);
                  }
                })
                .catch(() => {
                  if (!cancelled) {
                    setStatus('playing');
                    setIsPlaying(false);
                  }
                });
            });

            hls.on(Hls.Events.ERROR, (_e, data) => {
              if (cancelled || !data.fatal) return;
              if (data.type === Hls.ErrorTypes.MEDIA_ERROR && autoRetryCountRef.current === 0) {
                autoRetryCountRef.current = 1;
                hls.recoverMediaError();
                return;
              }
              const httpCode = data.response?.code;
              const reason =
                data.type === Hls.ErrorTypes.NETWORK_ERROR
                  ? httpCode && httpCode >= 400
                    ? `Stream returned HTTP ${httpCode} (channel offline or blocked).`
                    : 'Blocked by browser CORS policy or stream offline. (Native Android TV ExoPlayer bypasses browser CORS.)'
                  : 'Stream decoder error.';
              scheduleAutoRetryOrFail(reason);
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
          autoRetryCountRef.current = 0;
          setStatus('playing');
          setIsPlaying(true);
        }
      } catch (err) {
        if (!cancelled) {
          scheduleAutoRetryOrFail(
            err instanceof Error ? err.message : 'Unable to play stream.'
          );
        }
      }
    };

    startPlayback();

    return () => {
      cancelled = true;
      if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
      if (retryTimerRef.current) window.clearTimeout(retryTimerRef.current);
      destroyPlayers();
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [channel.name, channel.url, retryCount]);

  const togglePlay = useCallback(() => {
    const dash = dashRef.current;
    if (dash) {
      dash.enableText(subtitlesEnabled);
      if (subtitlesEnabled && subtitleTracks.length > 0) {
        dash.setTextTrack(Math.min(activeSubtitleIdx, subtitleTracks.length - 1));
      } else {
        dash.setTextTrack(-1);
      }
    }

    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setIsPlaying(true);
    } else {
      video.pause();
      setIsPlaying(false);
    }
    wakeOsd();
  }, [wakeOsd]);

  // Sync subtitle toggle / track selection live to hls.js and native <video> textTracks
  useEffect(() => {
    const hls = hlsRef.current;
    if (hls) {
      hls.subtitleDisplay = subtitlesEnabled;
      if (subtitlesEnabled && subtitleTracks.length > 0) {
        hls.subtitleTrack = Math.min(activeSubtitleIdx, subtitleTracks.length - 1);
      } else {
        hls.subtitleTrack = -1;
      }
    }

    const dash = dashRef.current;
    if (dash) {
      dash.enableText(subtitlesEnabled);
      if (subtitlesEnabled && subtitleTracks.length > 0) {
        dash.setTextTrack(Math.min(activeSubtitleIdx, subtitleTracks.length - 1));
      } else {
        dash.setTextTrack(-1);
      }
    }

    const video = videoRef.current;
    if (video && video.textTracks) {
      for (let i = 0; i < video.textTracks.length; i++) {
        video.textTracks[i].mode =
          subtitlesEnabled && i === activeSubtitleIdx ? 'showing' : 'disabled';
      }
    }
  }, [activeSubtitleIdx, subtitleTracks.length, subtitlesEnabled]);

  const handleToggleSubtitles = useCallback(() => {
    if (!subtitlesEnabled) {
      setSubtitlesEnabled(true);
      setActiveSubtitleIdx(0);
      saveSubtitlePref(true);
    } else if (subtitleTracks.length > 1 && activeSubtitleIdx + 1 < subtitleTracks.length) {
      setActiveSubtitleIdx((idx) => idx + 1);
    } else {
      setSubtitlesEnabled(false);
      setActiveSubtitleIdx(0);
      saveSubtitlePref(false);
    }
    wakeOsd();
  }, [activeSubtitleIdx, subtitleTracks.length, subtitlesEnabled, wakeOsd]);

  const subtitleLabel = !subtitlesEnabled
    ? 'Subtitles: Off'
    : subtitleTracks.length > 0
    ? `CC: ${subtitleTracks[Math.min(activeSubtitleIdx, subtitleTracks.length - 1)]?.label ?? 'On'}`
    : 'Subtitles: On';

  const handleRetry = useCallback(() => {
    autoRetryCountRef.current = 0;
    setRetryCount((c) => c + 1);
    wakeOsd();
  }, [wakeOsd]);

  const timeSlots = getUpcomingTimeSlots();
  const { now, future, progress } = getChannel4Slots(epg, channel, timeSlots);

  return (
    <div className="fixed inset-0 z-50 bg-black flex items-center justify-center" onClick={wakeOsd}>
      <video
        ref={videoRef}
        playsInline
        className="w-full h-full object-contain bg-black"
        onPlaying={() => {
          if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
          setStatus('playing');
          setIsPlaying(true);
        }}
        onError={() => {
          if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
          setStatus('error');
          setOsdVisible(true);
          setErrorDetail('Stream playback failed.');
        }}
      />

      {status === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-xl bg-[#121720] border border-white/10 text-sm font-semibold text-[#E6EDF3]">
            {loadingMsg || `Loading ${channel.name}…`}
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0A0D12]/90 p-6 pointer-events-none">
          <div className="max-w-md w-full rounded-xl bg-[#121720] border border-rose-500/30 p-5 text-center">
            <div className="text-base font-bold text-[#E6EDF3]">Stream Unavailable</div>
            <p className="text-xs text-[#8B949E] mt-1.5">{errorDetail}</p>
          </div>
        </div>
      )}

      <div
        className={`tv-osd-transition absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-[#0A0D12] via-[#0A0D12]/90 to-transparent ${
          osdVisible
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-4 pointer-events-none'
        }`}
      >
        <div className="max-w-5xl mx-auto rounded-2xl bg-[#121720] border border-white/10 px-5 py-4 flex items-center justify-between gap-6 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-bold text-[#E6EDF3] truncate">{channel.name}</h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-red-400">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                LIVE
              </span>
            </div>

            <div className="text-xs text-[#8B949E] mt-1 truncate">
              <span className="text-[#E6EDF3] font-medium">{now.title}</span>
              <span className="ml-3">• Up Next: {future[0].title}</span>
            </div>

            <div className="mt-2 h-1 w-64 rounded-full bg-[#0A0D12] overflow-hidden">
              <div className="h-full rounded-full bg-[#3B82F6]" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <OSDButton
              id="osd_play"
              label={isPlaying ? 'Pause' : 'Play'}
              primary
              onPress={togglePlay}
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
            </OSDButton>

            <OSDButton
              id="osd_cc"
              label={subtitleLabel}
              primary={subtitlesEnabled}
              onPress={handleToggleSubtitles}
            >
              <SubtitleIcon />
            </OSDButton>

            <OSDButton id="osd_retry" label="Retry" onPress={handleRetry}>
              <RetryIcon />
            </OSDButton>

            <OSDButton id="osd_back" label="Back" onPress={onClose}>
              <BackIcon />
            </OSDButton>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PlayerOSD;
