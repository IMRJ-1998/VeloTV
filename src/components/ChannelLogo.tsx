import React, { useState } from 'react';
import { ChannelRegion } from '../types';

interface ChannelLogoProps {
  name: string;
  logo?: string;
  region: ChannelRegion;
  size?: number; // explicit px to prevent layout shifts (CLS)
}

function getInitials(name: string): string {
  const words = name
    .replace(/\[.*?\]/g, '')
    .replace(/\b(HD|TV|LIVE)\b/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return name.slice(0, 2).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const ChannelLogo: React.FC<ChannelLogoProps> = React.memo(
  ({ name, logo, region, size = 40 }) => {
    const [failed, setFailed] = useState(false);

    if (logo && !failed) {
      return (
        <div
          style={{ width: size, height: size }}
          className="rounded-lg bg-[#0A0D12] border border-white/10 flex items-center justify-center p-1 shrink-0 overflow-hidden"
        >
          <img
            src={logo}
            alt={name}
            width={size - 8}
            height={size - 8}
            loading="lazy"
            decoding="async"
            onError={() => setFailed(true)}
            className="w-full h-full object-contain"
          />
        </div>
      );
    }

    return (
      <div
        style={{ width: size, height: size }}
        className={`rounded-lg border border-white/10 flex items-center justify-center text-xs font-bold tracking-wider text-[#E6EDF3] shrink-0 ${
          region === 'hbo' ? 'bg-[#2B1D3F]' : 'bg-[#1C2433]'
        }`}
      >
        {getInitials(name)}
      </div>
    );
  }
);
