import { Channel, ChannelCategory, EPGMap, EPGProgram } from '../types';

const DEMO_STREAM_A = 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';
const DEMO_STREAM_B =
  'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8';

export const FALLBACK_HBO_CHANNELS: Channel[] = [
  {
    id: 'fallback_hbo_sig_latam',
    tvgId: 'HBOSignatureLatinAmerica.us',
    name: 'HBO Signature Latin America',
    logo: '',
    url: DEMO_STREAM_A,
    region: 'hbo',
    category: 'Movies',
  },
  {
    id: 'fallback_hbo_main',
    tvgId: 'HBO.us',
    name: 'HBO HD',
    logo: '',
    url: DEMO_STREAM_B,
    region: 'hbo',
    category: 'Movies',
  },
  {
    id: 'fallback_hbo_hits',
    tvgId: 'HBOHits.sg',
    name: 'HBO Hits',
    logo: '',
    url: DEMO_STREAM_A,
    region: 'hbo',
    category: 'Movies',
  },
  {
    id: 'fallback_hbo_family',
    tvgId: 'HBOFamily.us',
    name: 'HBO Family',
    logo: '',
    url: DEMO_STREAM_B,
    region: 'hbo',
    category: 'Kids',
  },
];

export const FALLBACK_INDIA_CHANNELS: Channel[] = [
  {
    id: 'fallback_in_aajtak',
    tvgId: 'AajTak.in',
    name: 'Aaj Tak',
    logo: '',
    url: DEMO_STREAM_A,
    region: 'india',
    category: 'News',
  },
  {
    id: 'fallback_in_ndtv',
    tvgId: 'NDTV24x7.in',
    name: 'NDTV 24x7',
    logo: '',
    url: DEMO_STREAM_B,
    region: 'india',
    category: 'News',
  },
  {
    id: 'fallback_in_ddnews',
    tvgId: 'DDNews.in',
    name: 'DD News',
    logo: '',
    url: DEMO_STREAM_A,
    region: 'india',
    category: 'News',
  },
  {
    id: 'fallback_in_starsports',
    tvgId: 'StarSports1.in',
    name: 'Star Sports 1',
    logo: '',
    url: DEMO_STREAM_B,
    region: 'india',
    category: 'Sports',
  },
  {
    id: 'fallback_in_sonymax',
    tvgId: 'SonyMax.in',
    name: 'Sony MAX',
    logo: '',
    url: DEMO_STREAM_A,
    region: 'india',
    category: 'Movies',
  },
  {
    id: 'fallback_in_ddnational',
    tvgId: 'DDNational.in',
    name: 'DD National',
    logo: '',
    url: DEMO_STREAM_B,
    region: 'india',
    category: 'Entertainment',
  },
];

const SHOW_SCHEDULE_MAP: Record<string, string[]> = {
  'hbosignaturelatinamerica.us': [
    'Succession: Connor’s Wedding',
    'True Detective: Night Country',
    'The White Lotus',
    'Chernobyl: 1:23:45',
    'The Sopranos: Pine Barrens',
    'Euphoria: Special',
  ],
  'hbo.us': [
    'Dune: Part Two',
    'House of the Dragon',
    'The Last of Us',
    'Oppenheimer',
    'The Batman',
    'Interstellar',
  ],
  'hbohits.sg': [
    'Mad Max: Fury Road',
    'John Wick: Chapter 4',
    'The Batman',
    'Inception',
    'Tenet',
    'Top Gun: Maverick',
  ],
  'hbofamily.us': [
    'Paddington 2',
    'The Lego Movie',
    'Fantastic Beasts',
    'Harry Potter',
    'Spirited Away',
    'Wallace & Gromit',
  ],
  'aajtak.in': [
    'Halla Bol Live',
    '100 Shehar 100 Khabar',
    'Black & White',
    'Special Report',
    'Nonstop 100',
    'Late Night Bulletin',
  ],
  'ndtv24x7.in': [
    'Left, Right & Centre',
    'Prime Time India',
    'The Big Fight',
    'World Tonight',
    'India Matters',
    'Midnight Edition',
  ],
  'ddnews.in': [
    'Samachar Express',
    'Desh Deshantar',
    'Good Evening India',
    'Late Bulletin',
    'World Panorama',
    'Morning Briefing',
  ],
  'starsports1.in': [
    'IND vs AUS Highlights',
    'Cricket Live Studio',
    'IPL Rewind',
    'Match Point',
    'Super Over Classics',
    'World Cup Archive',
  ],
  'sonymax.in': [
    '3 Idiots',
    'Hera Pheri',
    'KGF Chapter 2',
    'Sooryavansham',
    'Drishyam',
    'Baahubali 2',
  ],
  'ddnational.in': [
    'Bharat Ek Khoj',
    'Malgudi Days',
    'Surabhi Classic',
    'Chitrahaar',
    'Fauji',
    'Wagle Ki Duniya',
  ],
};

const NAME_ALIAS_TO_EPG_KEY: Array<[string, string]> = [
  ['hbo signature', 'hbosignaturelatinamerica.us'],
  ['hbo hits', 'hbohits.sg'],
  ['hbo family', 'hbofamily.us'],
  ['hbo hd', 'hbo.us'],
  ['hbo', 'hbo.us'],
  ['aaj tak', 'aajtak.in'],
  ['ndtv 24x7', 'ndtv24x7.in'],
  ['dd news', 'ddnews.in'],
  ['star sports 1', 'starsports1.in'],
  ['sony max', 'sonymax.in'],
  ['dd national', 'ddnational.in'],
];

const CATEGORY_FALLBACK_SLOTS: Record<ChannelCategory, [string, string, string, string]> = {
  Movies: ['LIVE Feature Film', 'Prime Cinema', 'Late Night Feature', 'Classic Encore'],
  News: ['LIVE News Desk', 'Prime Bulletin', 'Special Report', 'World Roundup'],
  Sports: ['LIVE Match Coverage', 'Sports Center', 'Highlight Reel', 'Post-Game Analysis'],
  Kids: ['LIVE Animated Hour', 'Adventure Block', 'Cartoon Showcase', 'Family Classics'],
  Music: ['LIVE Top Hits', 'Evening Beats', 'Retro Classics', 'Late Night Lounge'],
  Entertainment: ['LIVE Broadcast', 'Prime Showcase', 'Evening Drama', 'Late Night Variety'],
};

function stripQualitySuffix(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/@(sd|hd|fhd|uhd|4k)\b/gi, '')
    .trim();
}

function normalizeNameText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\[.*?\]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/@(sd|hd|fhd|uhd|4k)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Shared EPG key normalizer used by FeaturedStage, TimeSlotGrid, and PlayerOSD:
 * lowercases, strips @SD/@HD/@FHD suffixes, matches normalized tvg-id first, then normalized channel name.
 */
export function normalizeEpgKey(channel: Pick<Channel, 'tvgId' | 'name'>, epg?: EPGMap): string {
  const idKey = stripQualitySuffix(channel.tvgId || '');
  if (idKey && (!epg || epg[idKey])) {
    return idKey;
  }

  const nameKey = normalizeNameText(channel.name || '');
  if (nameKey && epg && epg[nameKey]) {
    return nameKey;
  }

  for (let i = 0; i < NAME_ALIAS_TO_EPG_KEY.length; i++) {
    const [needle, canonicalKey] = NAME_ALIAS_TO_EPG_KEY[i];
    if (nameKey === needle || nameKey.includes(needle)) {
      if (!epg || epg[canonicalKey]) {
        return canonicalKey;
      }
    }
  }

  return idKey || nameKey;
}

export function buildMockEPG(nowMs: number = Date.now()): EPGMap {
  const epg: EPGMap = {};
  const slotMs = 30 * 60 * 1000;
  const slotStart = Math.floor(nowMs / slotMs) * slotMs;

  Object.entries(SHOW_SCHEDULE_MAP).forEach(([normalizedId, titles]) => {
    const items: EPGProgram[] = [];
    for (let i = 0; i < titles.length; i++) {
      items.push({
        title: titles[i],
        start: slotStart + i * slotMs,
        stop: slotStart + (i + 1) * slotMs,
      });
    }
    epg[normalizedId] = items;
  });

  return epg;
}

export function getUpcomingTimeSlots(nowMs: number = Date.now()): number[] {
  const slotMs = 30 * 60 * 1000;
  const currentSlot = Math.floor(nowMs / slotMs) * slotMs;
  return [currentSlot, currentSlot + slotMs, currentSlot + 2 * slotMs, currentSlot + 3 * slotMs];
}

export interface ChannelFourSlots {
  now: EPGProgram;
  future: [EPGProgram, EPGProgram, EPGProgram];
  progress: number;
  isLiveFallback: boolean;
}

export function resolveEpgList(
  epg: EPGMap,
  channel: Pick<Channel, 'tvgId' | 'name'>
): EPGProgram[] | undefined {
  const key = normalizeEpgKey(channel, epg);
  return epg[key];
}

/**
 * Always returns Slot 0 (Now) + Slots 1-3 (+30m, +60m, +90m) with non-empty titles & start times.
 */
export function getChannel4Slots(
  epg: EPGMap,
  channel: Channel,
  timeSlots: number[],
  nowMs: number = Date.now()
): ChannelFourSlots {
  const slotMs = 30 * 60 * 1000;
  const list = resolveEpgList(epg, channel);

  const deterministicTitles =
    channel.region === 'hbo'
      ? ['HBO Feature Presentation', 'HBO Prime Series', 'HBO Spotlight Film', 'HBO Late Night']
      : CATEGORY_FALLBACK_SLOTS[channel.category];

  // Check if a mock schedule exists for this channel to fill missing future entries before deterministic titles
  const canonicalKey = normalizeEpgKey(channel);
  const mockTitles = SHOW_SCHEDULE_MAP[canonicalKey];

  const fallbackProgramAt = (slotIdx: 0 | 1 | 2 | 3): EPGProgram => ({
    title: mockTitles?.[slotIdx] ?? deterministicTitles[slotIdx],
    start: timeSlots[slotIdx],
    stop: timeSlots[slotIdx] + slotMs,
  });

  let nowProg: EPGProgram | null = null;
  if (list && list.length > 0) {
    nowProg = list.find((p) => p.start <= nowMs && p.stop > nowMs) ?? null;
  }

  const isLiveFallback = !nowProg;
  if (!nowProg) {
    nowProg = fallbackProgramAt(0);
  }

  const total = Math.max(1, nowProg.stop - nowProg.start);
  const elapsed = Math.max(0, Math.min(total, nowMs - nowProg.start));
  const progress = Math.min(100, Math.max(5, Math.round((elapsed / total) * 100)));

  const upcomingFromList = list
    ? list.filter((p) => p.start > nowMs).sort((a, b) => a.start - b.start)
    : [];

  const pickFutureSlot = (slotIdx: 1 | 2 | 3): EPGProgram => {
    const slotStart = timeSlots[slotIdx];
    const slotEnd = slotStart + slotMs;

    if (list && list.length > 0) {
      const overlapping = list.find((p) => p.start <= slotStart && p.stop > slotStart);
      if (overlapping) return overlapping;

      const nearby = list.find((p) => p.start >= slotStart && p.start < slotEnd);
      if (nearby) return nearby;

      const sequential = upcomingFromList[slotIdx - 1];
      if (sequential) return sequential;
    }

    return fallbackProgramAt(slotIdx);
  };

  return {
    now: nowProg,
    future: [pickFutureSlot(1), pickFutureSlot(2), pickFutureSlot(3)],
    progress,
    isLiveFallback,
  };
}

export function pickFeaturedHBOChannel(channels: Channel[]): Channel {
  return (
    channels.find((c) => normalizeEpgKey(c) === 'hbosignaturelatinamerica.us') ??
    channels.find((c) => c.name.toLowerCase().includes('hbo signature latin america')) ??
    channels.find((c) => c.name.toLowerCase().includes('hbo signature')) ??
    channels.find((c) => c.region === 'hbo') ??
    FALLBACK_HBO_CHANNELS[0]
  );
}
