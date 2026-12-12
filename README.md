# MindSpace

Quickly save screenshots, images, links, and text from Android (including the Samsung screenshot toolbar and Instagram Sharesheet) and find them later on your Windows laptop.
and this is similar to nothing phone and also Bbk electronics oppo, oneplus phones
MindSpace combines two workflows:
- **Fast capture** (OnePlus File Dock-inspired): tap Share, choose **MindSpace**, add an optional note, tap **Save to MindSpace**, and return immediately while uploads finish in the background.
- **Findable inbox** (Nothing Essential Space-inspired): search by title, note, source URL, tags, and optional Gemini-extracted visible screenshot text, backed by your own **Google Drive** (`MindSpace/` folder) and **Google Sheet** (`MindSpace Index`).

---

## Project Structure

```text
SaveLater/
├── web/        # Next.js (TypeScript + App Router + Tailwind CSS) inbox & backend API
├── android/    # Native Kotlin Android app (Jetpack Compose + WorkManager + Sharesheet)
└── README.md
```

---

## Storage Modes

### 1. Local Demo Mode (Default when Google credentials are omitted)
- **Clearly labeled `DEMO STORAGE` in the UI.**
- Stores uploaded screenshots on local disk under `web/.savelater-data/files/` and indexes items in a local SQLite database (`web/.savelater-data/savelater.db`) using Node's built-in `node:sqlite`.
- Provides two isolated demo accounts (`alex.demo@mindspace.local` and `sam.demo@mindspace.local`) with sample captures for testing search, filters, pairing, and account isolation.
- **Note:** Real Google Drive & Google Sheets sync is **unverified** until exercised with real Google OAuth credentials.

### 2. Google Drive + Google Sheet Mode
- Uses your own Google Drive (**`MindSpace/`** folder) for original image files and one Google Sheet (**`MindSpace Index`**) created by the app as the index.
- Index fields: `itemId`, `captureTime`, `type`, `title`, `sourceUrl`, `userNote`, `tags`, `driveFileId`, `status`, `extractedText`, `aiSummary`, `mimeType`.
- Requests only the narrow `https://www.googleapis.com/auth/drive.file` scope (plus `openid email profile`) so MindSpace only accesses the folder, files, and index sheet it creates.
- Handles partial failures between the Drive upload and Sheet index write: `driveFileId` is persisted before writing the Sheet row so retrying finishes the same item without creating duplicates.

---

## Quick Start (Web Inbox & Test Backend)

```powershell
cd "SaveLater\web"
copy .env.example .env.local
npm install
npm run dev
```

To allow a physical Samsung phone on your local Wi-Fi to reach the test backend, bind Next.js to all interfaces:

```powershell
cd "SaveLater\web"
npx next dev -H 0.0.0.0 -p 3000
```

Open `http://localhost:3000` in Chrome or Edge on Windows. You can also install MindSpace as a small PWA from the browser address bar.

### Run Automated Tests, Typecheck & Production Build

```powershell
cd "SaveLater\web"
npm run typecheck
npm test
npm run build
```

---

## Environment Variables (`web/.env.local`)

| Variable | Required | Description |
| --- | --- | --- |
| `APP_URL` | Yes | Base URL of the web server (default `http://localhost:3000`; set to `http://<WINDOWS_LAN_IP>:3000` if pairing over Wi-Fi) |
| `AUTH_SECRET` | Yes | Long random secret used to sign `httpOnly` session cookies and encrypt stored OAuth tokens at rest |
| `SAVELATER_DEMO_MODE` | Optional | Set `true` to force Demo Mode, or `false` when using Google OAuth |
| `GOOGLE_CLIENT_ID` | For Google sync | OAuth 2.0 Web Application Client ID |
| `GOOGLE_CLIENT_SECRET` | For Google sync | OAuth 2.0 Web Application Client Secret (server-side only; never shipped in Android APK) |
| `GEMINI_API_KEY` | Optional (AI) | Server-side Gemini API key for opt-in OCR text extraction, title/summary suggestions, and tags |
| `GEMINI_MODEL` | Optional (AI) | Gemini model ID (default `gemini-2.5-flash`) |
| `SAVELATER_DATA_DIR` | Optional | Directory for local SQLite index and staging/demo files (default `.savelater-data`) |

---

## Setting Up Real Google Drive & Sheets Sync

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Enable **Google Drive API** and **Google Sheets API**.
3. Configure the **OAuth consent screen** (External/Testing with your Google account added as a Test User) and add scopes:
   - `openid`
   - `email`
   - `profile`
   - `https://www.googleapis.com/auth/drive.file`
4. Create an **OAuth client ID** of type **Web application**:
   - Authorized JavaScript origins: `http://localhost:3000`
   - Authorized redirect URI: `http://localhost:3000/api/auth/google/callback`
5. Put `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `SAVELATER_DEMO_MODE=false` into `web/.env.local` and restart the server.

---

## Optional Gemini AI Organization

- Disabled by default per user (`aiOptIn = false`). Users explicitly opt in from the top bar (`Gemini AI: Off -> Opt in & enable`) before any capture content is sent to Gemini.
- Runs **after** the original file and index row are saved.
- Extracts visible screenshot text (`extractedText`), suggests a title, summary, and editable tags, and **never guesses source URLs**.
- Missing `GEMINI_API_KEY`, rate limits (`429`), or API errors leave the original capture completely intact.
- Provider abstraction lives in `web/src/lib/ai/types.ts` and `web/src/lib/ai/index.ts`, making Gemini straightforward to swap for another model provider later.

---

## Android App (`SaveLater/android`)

### Debug APK Output Path
```text
SaveLater/android/app/build/outputs/apk/debug/app-debug.apk
```

### Building the Android App & Running Unit Tests

Open `SaveLater/android` in Android Studio, or run with Gradle (JDK 17 + Android SDK 35 required):

```powershell
cd "SaveLater\android"
.\gradlew.bat assembleDebug testDebugUnitTest
```

> **Windows OneDrive Non-ASCII Path Note:** If your workspace path contains non-ASCII characters (such as `Rīgas Tehniskā Universitāte`), `gradlew.bat` and Gradle's test worker may fail to resolve paths under Windows' ANSI code page. Map a temporary ASCII drive letter while building:
>
> ```powershell
> $target = (Resolve-Path "SaveLater\android").Path
> subst S: "$target"
> Push-Location S:\
> $env:JAVA_HOME = "C:\Program Files\Microsoft\jdk-17.0.21.103-hotspot"
> $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
> .\gradlew.bat assembleDebug testDebugUnitTest --no-daemon
> Pop-Location
> subst S: /D
> ```

### Durable Device Queue & Offline Retries
- Pending captures (including copied image bytes from temporary Sharesheet URIs) are stored in app-private storage (`filesDir/pending_captures/`) and SQLite (`savelater_queue.db`), persisting across app restarts.
- Capture status accurately reflects **Queued**, **Saved**, or **Failed**.
- When offline, captures remain **Queued** and automatically retry via `WorkManager` (`NetworkType.CONNECTED`) and `ConnectivityManager.NetworkCallback` when connectivity returns—always sending the exact same item `id` so retries never create duplicates.

### Security & Account Pairing (No OAuth Secrets on Phone)
- The Android APK contains **zero** Google OAuth client secrets and **zero** Google refresh tokens.
- Instead, MindSpace pairs using either:
  1. **Browser PKCE Handoff**: Tap **Sign in via Browser (PKCE)** -> opens `<serverUrl>/pair` -> sign in on the server -> tap **Approve** -> returns via `mindspace://pair?code=...` -> Android exchanges the one-time code + PKCE verifier for a revocable MindSpace device token (`sl_...`).
  2. **Manual One-Time Code**: In the Web Inbox, click **Connect Android -> Generate pairing code**, then enter the Backend URL and 8-character code in the Android app.

---

## Connecting Your Samsung Phone to the Test Backend

### Option A: USB Debugging via `adb reverse` (Easiest & Most Reliable)
1. On your Samsung phone, enable **Developer options -> USB debugging** and connect via USB.
2. Start the backend on Windows (`cd SaveLater\web; npm run dev`).
3. Install the debug APK and forward port `3000`:
   ```powershell
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r "SaveLater\android\app\build\outputs\apk\debug\app-debug.apk"
   & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" reverse tcp:3000 tcp:3000
   ```
4. Open **MindSpace** on your Samsung phone, set **Backend URL** to `http://localhost:3000`, and tap **Sign in via Browser (PKCE)** (or enter a manual pairing code from the Windows browser).

### Option B: Same Wi-Fi Network (No USB Cable Needed After APK Install)
1. Start the backend listening on all interfaces:
   ```powershell
   cd "SaveLater\web"
   npx next dev -H 0.0.0.0 -p 3000
   ```
2. Find your Windows laptop's Wi-Fi IPv4 address (`ipconfig`), e.g. `192.168.1.42`, and allow inbound TCP port `3000` on Private networks in Windows Defender Firewall if prompted.
3. In the MindSpace Android app, set **Backend URL** to `http://<YOUR_WINDOWS_LAN_IP>:3000` and pair via Browser PKCE or manual code.

---

## Samsung-to-Windows Test Checklist

- [ ] **Web & Google Sign-In**: Start `web` with real Google OAuth creds (`SAVELATER_DEMO_MODE=false`), sign in on Windows Chrome, and confirm `Google Drive + Sheet` badge appears.
- [ ] **Android Pairing**: Connect your Samsung phone via Option A (`adb reverse`) or Option B (LAN IP) and pair to the same account.
- [ ] **Samsung Screenshot Toolbar Flow**: Open Instagram on Samsung, take a screenshot, tap **Share** in the Samsung screenshot toolbar, choose **MindSpace**, optionally add a note, tap **Save to MindSpace**, and verify immediate **Queued / Saved** feedback returns you to Instagram.
- [ ] **Instagram Link / Text Flow**: In Instagram (or Chrome), tap Share on a post -> **MindSpace** -> verify the URL/text preview populates and saves via **Save to MindSpace**.
- [ ] **Drive & Sheet Verification**: Refresh MindSpace on Windows Chrome, verify the screenshot thumbnail loads, click **Open original in Google Drive**, and confirm the **`MindSpace`** folder and **`MindSpace Index`** Google Sheet exist in your Google Drive.
- [ ] **AI Search (Opt-In)**: Add `GEMINI_API_KEY` to `web/.env.local`, opt in via **Gemini AI** toggle, share a screenshot containing visible text (e.g., `"Kullu"`), and verify searching `"Kullu"` finds it without manual tags.
- [ ] **Offline Persistence & Retry Without Duplicates**: Turn on Airplane Mode on Samsung, share a screenshot (status stays `Queued`), force-close and reopen MindSpace (verify `Queued` capture persists across restart), turn Wi-Fi back on, and verify it auto-uploads as `Saved` with only **one** item in the Web Inbox and Google Sheet.

---

## Follow-Ups (After First Milestone)

- A Chrome shortcut for saving the current tab or selected text.
- A dock-style panel for quickly reopening or copying recent items.
- An opt-in daily digest around 9 p.m. in the user's time zone, with links to that day's saves (skipping days with zero saves).
- A documented self-host deployment setup (Docker / reverse proxy with HTTPS).
