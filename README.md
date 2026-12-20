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

## Running on Mi TV Stick (Native Android TV APK — No Play Store)
The `android-tv/` folder contains a pure native **Kotlin + Jetpack Compose + Media3 ExoPlayer** app tuned for 1GB RAM hardware:
- **Zero browser CORS / mixed-content blocks** (`usesCleartextTraffic="true"`, custom `User-Agent`/`Referer`, HLS `.m3u8`, DASH `.mpd`, `.ts`).
- **Low RAM footprint:** ExoPlayer video buffer capped at 8 MB (`maxBufferMs = 12s`), logo `LruCache` capped at 36 downsampled `RGB_565` bitmaps, R8 minified & resource-shrunk release APK.
- **Auto-Updates Without Play Store:**
  - Channels auto-refresh every 6 hours in the background from `iptv-org`.
  - GitHub Actions (`.github/workflows/android-apk.yml`) automatically builds and publishes `app-release.apk` to **GitHub Releases** whenever `android-tv/` changes. The TV app checks `releases/latest` on launch and offers a 1-click **Update** button.

### Build & Sideload via Wi-Fi ADB
1. Enable Developer Options on Mi TV Stick (**Settings → Device Preferences → About → Click Build 7 times**), then enable **ADB Debugging**.
2. Build locally (or download `app-release.apk` from your GitHub **Releases** tab):
   ```powershell
   cd android-tv
   .\gradlew.bat :app:assembleRelease
   ```
3. Install over Wi-Fi:
   ```powershell
   adb connect <MI_TV_STICK_IP>:5555
   adb install -r android-tv\app\build\outputs\apk\release\app-release.apk
   ```

## Local Development
```bash
npm install
npm run dev
npm run build
```
