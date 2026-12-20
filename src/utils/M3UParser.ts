import { Channel, ChannelCategory, ChannelRegion } from '../types';

export function normalizeCategory(
  rawGroup: string,
  name: string,
  region: ChannelRegion
): ChannelCategory {
  if (region === 'hbo') {
    const low = name.toLowerCase();
    if (low.includes('family')) return 'Kids';
    return 'Movies';
  }

  const hay = `${rawGroup} ${name}`.toLowerCase();
  if (
    hay.includes('news') ||
    hay.includes('samachar') ||
    hay.includes('aaj tak') ||
    hay.includes('ndtv') ||
    hay.includes('republic') ||
    hay.includes('wion') ||
    hay.includes('abp')
  ) {
    return 'News';
  }
  if (hay.includes('movie') || hay.includes('cinema') || hay.includes('film') || hay.includes('b4u movies')) {
    return 'Movies';
  }
  if (hay.includes('sport') || hay.includes('cricket') || hay.includes('ten ') || hay.includes('dd sports')) {
    return 'Sports';
  }
  if (hay.includes('music') || hay.includes('9xm') || hay.includes('mtv') || hay.includes('mastiii') || hay.includes('zing')) {
    return 'Music';
  }
  if (hay.includes('kid') || hay.includes('cartoon') || hay.includes('pogo') || hay.includes('nick') || hay.includes('hungama') || hay.includes('disney')) {
    return 'Kids';
  }

  return 'Entertainment';
}

function extractAttr(line: string, attr: string): string {
  const key = `${attr}="`;
  const start = line.indexOf(key);
  if (start === -1) return '';
  const valStart = start + key.length;
  const end = line.indexOf('"', valStart);
  if (end === -1) return '';
  return line.slice(valStart, end).trim();
}

/**
 * Non-blocking, low-allocation M3U line scanner.
 * When `onlyHBO` is true, non-HBO entries are skipped on the raw #EXTINF line
 * before allocating any Channel objects or parsing attributes.
 */
export async function parseM3UAsync(
  content: string,
  region: ChannelRegion,
  onlyHBO: boolean = false,
  signal?: AbortSignal
): Promise<Channel[]> {
  const channels: Channel[] = [];
  const seenUrls = new Set<string>();
  let currentExtInf: string | null = null;

  let pos = 0;
  let linesInChunk = 0;
  const len = content.length;
  const CHUNK_LINES = 1500;

  while (pos < len) {
    if (signal?.aborted) return channels;

    let eol = content.indexOf('\n', pos);
    if (eol === -1) eol = len;
    const rawLine = content.slice(pos, eol);
    pos = eol + 1;
    linesInChunk++;

    const line = rawLine.trim();
    if (line) {
      if (line.startsWith('#EXTINF:')) {
        if (onlyHBO && !line.toLowerCase().includes('hbo')) {
          currentExtInf = null;
        } else {
          currentExtInf = line;
        }
      } else if (!line.startsWith('#')) {
        if (currentExtInf !== null && (line.startsWith('http://') || line.startsWith('https://'))) {
          if (!seenUrls.has(line)) {
            const commaIdx = currentExtInf.lastIndexOf(',');
            const rawName = commaIdx !== -1 ? currentExtInf.slice(commaIdx + 1).trim() : 'Channel';
            const name = rawName.replace(/\s*\(\d+p\)\s*/i, '').trim() || rawName;
            const tvgId = extractAttr(currentExtInf, 'tvg-id');

            if (
              !onlyHBO ||
              name.toLowerCase().includes('hbo') ||
              tvgId.toLowerCase().includes('hbo')
            ) {
              seenUrls.add(line);
              const logo = extractAttr(currentExtInf, 'tvg-logo');
              const rawGroup = extractAttr(currentExtInf, 'group-title');
              channels.push({
                id: `${region}_${tvgId || name.toLowerCase().replace(/[^a-z0-9]/g, '')}_${channels.length}`,
                tvgId: tvgId || name,
                name,
                logo,
                url: line,
                region,
                category: normalizeCategory(rawGroup, name, region),
              });
            }
          }
          currentExtInf = null;
        } else {
          currentExtInf = null;
        }
      }
    }

    if (linesInChunk >= CHUNK_LINES) {
      linesInChunk = 0;
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
  }

  return channels;
}
