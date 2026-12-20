export type ChannelRegion = 'india' | 'hbo';

export type ChannelCategory =
  | 'Movies'
  | 'News'
  | 'Entertainment'
  | 'Sports'
  | 'Kids'
  | 'Music';

export type FilterPill = 'All' | 'HBO' | ChannelCategory;

export const FILTER_PILLS: { id: FilterPill; label: string }[] = [
  { id: 'All', label: 'All (India + HBO)' },
  { id: 'HBO', label: 'HBO' },
  { id: 'Movies', label: 'Movies' },
  { id: 'News', label: 'News' },
  { id: 'Entertainment', label: 'Entertainment' },
  { id: 'Sports', label: 'Sports' },
  { id: 'Kids', label: 'Kids' },
  { id: 'Music', label: 'Music' },
];

export interface Channel {
  id: string;
  tvgId: string;
  name: string;
  logo: string;
  url: string;
  region: ChannelRegion;
  category: ChannelCategory;
}

export interface EPGProgram {
  title: string;
  start: number; // epoch ms
  stop: number; // epoch ms
}

export type EPGMap = Record<string, EPGProgram[]>;
