# ARG Blueprint Ops

![ARG Blueprint Ops Command Center](src/assets/images/arg_hero_banner_1796234519726.jpg)

**ARG Blueprint Ops** is a full-stack, encrypted command center for designing, coordinating, and running distributed Alternate Reality Games (ARGs), narrative scavenger hunts, and live escape-room campaigns. It combines an interactive puzzle-dependency node graph, collaborative Gantt timeline, real-time WebSocket team sync, social & Gmail player-communication automation, Google Drive & GitHub asset connectors, playable anti-peek mini-games, and optional AI/external media generation hooks.

---

## Screenshots & Visual Tour

### Node Graph Editor & Clue Inspector
Design branching clue chains across physical, digital, audio, phone, and reward nodes with built-in campaign templates (*The Beast*, *Game Changer ARG*, *Avengers: Doomsday Prelude*, *Tales From Woodcreek*, or *Blank Canvas*), drag-and-drop canvas wiring, SVG/HTML blueprint exports, and inline media attachments.

![Node Graph Editor and Media Inspector](src/assets/images/arg_node_graph_screen_1796234520226.jpg)

### Collaborative Campaign Timeline, Social Dashboard & Gmail Comms
Coordinate distributed puppetmasters with live WebSocket room presence, desktop push notifications, a milestone Gantt timeline, live social channel dispatches, and automated Gmail canned responses, filters, and cooldown scheduling.

![Collaborative Campaign Timeline and Social & Gmail Comms](src/assets/images/arg_timeline_comms_screen_1796234521110.jpg)

### Playable Mini-Games & Anti-Peek SHA-256 Solution Lock
Embed interactive interstitial challenges between narrative beats (*Frequency Tuner*, *8×8 Chess Coordinate Lock*, *Terminal Logic Override*) protected by Game Master salted SHA-256 solution hashing so players cannot inspect raw answers in HTML or client source.

![Mini-Games Console and SHA-256 Solution Lock](src/assets/images/arg_minigame_hash_screen_1796234521464.jpg)

---

## Core Features

- **Interactive Node Graph Editor**: Five specialized node types (`clue`, `puzzle`, `gateway`, `minigame`, `reward`), live edge linking, zoom/pan canvas controls, JSON state portability, and standalone HTML/SVG blueprint exports.
- **Channel Matrix & Hive Simulator**: Map narrative touchpoints across real-world and digital channels and simulate player progression paths, bottlenecks, and unlock cascades before launch.
- **Collaborative Timeline & Real-Time Sync (`/ws`)**: Shared campaign Gantt scheduler synchronized in real time via WebSockets with live collaborator presence and opt-in browser push notifications.
- **Social Dashboard & Gmail Auto-Responders**:
  - Track in-universe social dispatches and player chatter across platforms.
  - Manage Gmail canned response templates, filter rules, cooldown intervals, and vacation auto-responder settings directly via Google Workspace APIs.
- **Media Asset Hub & Cloud Connectors**:
  - Organize images, audio tracks, and video clips linked directly to puzzle nodes.
  - Browse, import, and push campaign artifacts to **Google Drive** and **GitHub** repositories.
- **Playable Interstitial Mini-Games & Salted SHA-256 Hashing**:
  - Built-in mini-games (*Frequency Tuner*, *8×8 Chess Coordinate Lock*, *Terminal Logic Override*) that gate narrative rewards.
  - Client-side Web Crypto salted SHA-256 verification prevents players from reading plaintext solutions in page source.
- **Encrypted Team Vault**: Export and unlock sensitive puppetmaster runbooks using **AES-256-GCM** encryption with **PBKDF2** key derivation via the browser Web Crypto API.
- **ARG Archives & Reference Library**: Curated case studies of landmark ARGs and escape-room experiences for puzzle inspiration and pacing reference.
- **TTV, Clue Drafting & Generator Connectors**:
  - Server-side Gemini clue drafting (`gemini-4-hydrogen`) and Text-to-Voice WAV synthesis (`gemini-3.8-flash-lite-tts`).
  - Optional webhook proxies for custom external **TTV**, **Art**, and **Video** generators.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Motion
- **Backend**: Express, Node.js (`tsx`), `ws` WebSocket server
- **AI & Media**: `@google/genai` (server-side proxy routes)
- **Cloud & Auth**: Firebase Auth (Google Workspace OAuth tokens), Google Drive & Gmail REST APIs, GitHub REST API / OAuth
- **Cryptography**: Browser Web Crypto API (`AES-256-GCM`, `PBKDF2`, salted `SHA-256`)

---

## Installation & Local Development

### Prerequisites
- **Node.js** 20+ (22 recommended)
- **npm** (included with Node.js)

### 1. Clone & Install Dependencies

```bash
git clone <your-repo-url>
cd <repo-directory>
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env`:

```bash
cp .env.example .env
```

Open `.env` and set `GEMINI_API_KEY` and `APP_URL` for your local or hosted environment. All external connector variables are **optional** and can remain blank if you do not need them (see the security & connector notes below).

```env
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
APP_URL="http://localhost:3000"
```

### 3. Run the Development Server

Start the Express + Vite middleware + WebSocket server on port `3000`:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### 4. Type-Check & Production Build

```bash
# TypeScript validation
npm run lint

# Build frontend bundle
npm run build

# Start production server (serves built bundle + API/WebSocket routes)
npm start
```

---

## Special Note: External Connectors, API Keys & Secrets

ARG Blueprint Ops is designed so **everything outside core runtime runs modularly and safely**. Every optional connector variable in `.env.example` ships blank by default—you only populate the integrations your team actually uses.

### 1. Strict Server-Side Secret Isolation
- **Never expose private credentials to the browser.** Secrets such as `GEMINI_API_KEY`, `GITHUB_CLIENT_SECRET`, `GITHUB_PERSONAL_ACCESS_TOKEN`, and `*_GENERATOR_API_KEY` are read exclusively by `server.ts` from `process.env`.
- Do **not** prefix private keys with `VITE_`, and never commit `.env` or secret files to GitHub.
- There is no in-app UI for pasting raw server secrets; manage them in `.env` locally or in your hosting platform's secret manager.

### 2. GitHub Connector (Zero-Config Public Mode vs. OAuth / PAT)
- **Public Repositories (No Keys Required)**: Leaving `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and `GITHUB_PERSONAL_ACCESS_TOKEN` blank still lets you browse public GitHub repositories and import files right away.
- **Private Repositories & Commits**:
  - **OAuth App**: Set `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, and register your callback URL in GitHub Developer Settings:
    - Local dev: `http://localhost:3000/auth/github/callback`
    - Hosted preview/dev URL: `<YOUR_APP_URL>/auth/github/callback`
  - **Personal Access Token (Fallback)**: Alternatively, supply `GITHUB_PERSONAL_ACCESS_TOKEN` on the server for headless team/CI repository access.

### 3. Google Drive & Gmail Connectors (Client-Side OAuth)
- Google Workspace integration uses **Firebase Auth** (configured in `firebase-applet-config.json`) with scoped Workspace permissions:
  - `drive.readonly` and `drive.file`
  - `gmail.modify` and `gmail.settings.basic`
- **In-Memory Tokens Only**: OAuth access tokens are kept strictly in browser memory for the active session and are **never** persisted to `localStorage`, `sessionStorage`, or backend storage.
- **Explicit Confirmation**: Destructive or mutating actions (writing files to Drive, creating Gmail filters, updating auto-responder rules, or sending dispatches) require confirmation through an in-app approval dialog before execution.

### 4. Optional TTV, Art & Video Generator Webhooks
- Built-in **Gemini Clue Drafting** and **TTV WAV Audio Synthesis** work out of the box whenever `GEMINI_API_KEY` is configured on the server.
- To connect external or self-hosted generators, optionally set any pair of variables in `.env`:
  - `TTV_GENERATOR_WEBHOOK_URL` / `TTV_GENERATOR_API_KEY`
  - `ART_GENERATOR_WEBHOOK_URL` / `ART_GENERATOR_API_KEY`
  - `VIDEO_GENERATOR_WEBHOOK_URL` / `VIDEO_GENERATOR_API_KEY`
- Requests pass through `/api/connectors/generate` on the Express backend, which attaches the optional `*_API_KEY` as a server-side `Authorization: Bearer <token>` header and enforces **SSRF validation** (blocking loopback, link-local, metadata, and private RFC-1918 network targets).

---

## Project Structure

```text
├── server.ts                          # Express API, WebSocket (/ws) room sync, GitHub & webhook proxies
├── firebase-applet-config.json        # Firebase project configuration for Google Workspace Auth
├── .env.example                       # Environment template with optional connector blanks
├── src/
│   ├── App.tsx                        # Main workspace shell, navigation & encrypted vault modal
│   ├── components/
│   │   ├── NodeGraphView.tsx          # Interactive ARG puzzle/clue graph & blueprint export
│   │   ├── MatrixAndSimulatorView.tsx # Channel matrix & progression simulator
│   │   ├── TimelineView.tsx           # Collaborative Gantt timeline
│   │   ├── SocialAndCommsView.tsx     # Social dispatch board & Gmail auto-responder manager
│   │   ├── AssetsAndConnectorsView.tsx# Media asset hub, Google Drive, GitHub & generator connectors
│   │   ├── MiniGamesAndArchivesView.tsx # Playable mini-games, SHA-256 lock & ARG archives
│   │   └── ConfirmDialog.tsx          # Approval dialog for external Drive/Gmail mutations
│   ├── hooks/useArgSync.ts            # WebSocket synchronization, presence & push notifications
│   ├── services/googleWorkspace.ts    # In-memory Firebase Google OAuth + Drive/Gmail REST clients
│   ├── utils/crypto.ts                # Salted SHA-256 hashing & AES-256-GCM vault cryptography
│   └── data/templatesAndArchives.ts   # Built-in ARG campaign templates & case study archives
```
