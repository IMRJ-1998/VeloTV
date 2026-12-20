# VeloTV — Ultra-Light 10-Foot IPTV Blueprint (India + HBO)

Designed for low-RAM Android TV Sticks (1GB RAM class hardware) with an Apple TV-style split-screen stage, 4-column time-slot guide, lazy-loaded `hls.js` + `dashjs` playback, subtitle toggle, and zero-Play-Store auto-updates via GitHub Pages.

## Features
- **Split-Screen Home (`52vh` + `48vh`)**: Featured **HBO Signature Latin America** inline player on top + virtualized India & HBO 4-column timeline peek below (`Now`, `+30 min`, `+60 min`, `+90 min`).
- **Press `ArrowDown` → Full-Screen Guide (`100vh`)**: Smooth GPU-composited collapse into full-screen search, category pills (`All`, `HBO`, `Movies`, `News`, `Entertainment`, `Sports`, `Kids`, `Music`), and virtualized rows.
- **Lazy Playback & Subtitles**: Dynamically loads `hls.js` (`.m3u8`) and `dashjs` (`.mpd`) only when needed, with bounded 2-attempt auto-retry and a `Subtitles` (`CC`) toggle.
- **Auto-Updating Content (No Play Store Needed)**:
  1. **Channel Auto-Refresh (6-Hour SWR):** Renders instantly from `localStorage` (`velotv_india_hbo_cache_v2`) and silently re-fetches `iptv-org` India + HBO feeds in the background if the cache is older than 6 hours.
  2. **App OTA Auto-Update:** Every production build generates `version.json` with a unique `buildId`. When you push code changes to GitHub, GitHub Actions deploys to GitHub Pages and open TV sessions automatically reload to the latest build when idle.

## Push to GitHub & Enable Auto-Deploy
1. Initialize git and push to your GitHub repository:
   ```bash
   git init
   git add .
   git commit -m "Initial VeloTV commit"
   git branch -M main
   git remote add origin https://github.com/<YOUR_USERNAME>/<YOUR_REPO>.git
   git push -u origin main
   ```
2. On GitHub, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Wait ~1 minute for the **Deploy VeloTV to GitHub Pages** workflow to finish. Your live URL will be:
   `https://<YOUR_USERNAME>.github.io/<YOUR_REPO>/`

## Running on Mi TV Stick (Without Play Store)
- **Option A (TV Browser / Shortcut):** Open `https://<YOUR_USERNAME>.github.io/<YOUR_REPO>/` in TV Bro / Chrome on your Mi TV Stick.
- **Option B (Kotlin Android TV Wrapper + Native Media3 ExoPlayer):** Point your Android TV app at the GitHub Pages URL (or sync the built `dist/` / M3U logic). Note: `https://` GitHub Pages enforces browser mixed-content rules on `http://` IPTV streams in a standard browser, whereas a native Kotlin `Media3 ExoPlayer` implementation plays `http://`, `.mpd`, `.ts`, and CORS-restricted streams natively.

## Local Development
```bash
npm install
npm run dev
npm run build
```
