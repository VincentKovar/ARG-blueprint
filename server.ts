import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));

// Shared Gemini client (server-side only)
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// --- In-memory GitHub OAuth Sessions (HttpOnly cookie -> token) ---
const githubSessions = new Map<string, { token: string; login: string; avatarUrl: string }>();

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

// --- SSRF Protection for External Connectors ---
function isBlockedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (net.isIPv4(lower)) {
    const parts = lower.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  if (net.isIPv6(lower)) {
    if (lower.startsWith('fe80:') || lower.startsWith('fc') || lower.startsWith('fd')) {
      return true;
    }
  }
  return false;
}

function validateExternalHttpsUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http and https endpoints are permitted.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new Error('Private, loopback, and metadata host addresses are blocked.');
  }
  return parsed;
}

// --- Real-Time Room State (Server-Authoritative Collaboration) ---
interface RoomState {
  templateId: string;
  nodes: Array<Record<string, unknown>>;
  timeline: Array<Record<string, unknown>>;
  social: Array<Record<string, unknown>>;
  notifications: Array<Record<string, unknown>>;
  minigames: Array<Record<string, unknown>>;
  assets: Array<Record<string, unknown>>;
  cannedResponses: Array<Record<string, unknown>>;
  scheduledJobs: Array<Record<string, unknown>>;
}

const rooms = new Map<string, RoomState>();

function getOrCreateRoom(roomId: string): RoomState {
  let room = rooms.get(roomId);
  if (!room) {
    room = {
      templateId: 'beast',
      nodes: [],
      timeline: [],
      social: [],
      notifications: [],
      minigames: [],
      assets: [],
      cannedResponses: [],
      scheduledJobs: [],
    };
    rooms.set(roomId, room);
  }
  return room;
}

// --- Static local ARG SVG asset previews ---
app.get('/assets/arg_credit_microfilm.svg', (_req, res) => {
  res.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <rect width="640" height="360" fill="#0B1220"/>
  <rect x="24" y="24" width="592" height="312" rx="8" fill="#161F30" stroke="#2D3B52"/>
  <text x="48" y="76" fill="#94A3B8" font-family="monospace" font-size="12" letter-spacing="2">THEATRICAL BILLING BLOCK // ARCHIVE 2001</text>
  <line x1="48" y1="96" x2="592" y2="96" stroke="#2D3B52"/>
  <text x="48" y="142" fill="#E2E8F0" font-family="sans-serif" font-size="14">PRODUCTION DESIGNER ... RICK CARTER   COSTUMES ... BOB RINGWOOD</text>
  <text x="48" y="176" fill="#E2E8F0" font-family="sans-serif" font-size="14">VISUAL EFFECTS ... INDUSTRIAL LIGHT &amp; MAGIC</text>
  <rect x="44" y="196" width="552" height="44" rx="4" fill="#00E5FF" fill-opacity="0.12" stroke="#00E5FF"/>
  <text x="58" y="223" fill="#00E5FF" font-family="monospace" font-size="15" font-weight="bold">SENTIENT MACHINE THERAPIST ......... JEANINE SALLA</text>
  <text x="48" y="284" fill="#94A3B8" font-family="monospace" font-size="12">TRAILHEAD VECTOR: SEARCH "JEANINE SALLA" -> BANGALORE WORLD UNIVERSITY</text>
</svg>`);
});

app.get('/assets/arg_chess_grid.svg', (_req, res) => {
  const cells: string[] = [];
  const letters = ['K', 'h', '1', 'S', 'A', 'L', 'L', 'A'];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const dark = (r + c) % 2 === 1;
      const x = 180 + c * 35;
      const y = 40 + r * 35;
      cells.push(`<rect x="${x}" y="${y}" width="35" height="35" fill="${dark ? '#1E293B' : '#0F172A'}" stroke="#334155"/>`);
      if (r === 0 || r === 7 || c === 0 || c === 7) {
        const ch = letters[(r + c) % letters.length];
        cells.push(`<text x="${x + 12}" y="${y + 22}" fill="#F59E0B" font-family="monospace" font-size="12">${ch}</text>`);
      }
    }
  }
  res.type('image/svg+xml').send(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
  <rect width="640" height="360" fill="#0B1220"/>
  ${cells.join('\n')}
  <text x="20" y="340" fill="#94A3B8" font-family="monospace" font-size="11">NYT / LAT CLASSIFIED CHESS MATRIX // SOLUTION TOKEN: Kh1</text>
</svg>`);
});

// --- GitHub OAuth & Repository Connector ---
function getGitHubToken(req: express.Request): { token: string; login: string; avatarUrl: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const sessionId = cookies.gh_session;
  const session = sessionId ? githubSessions.get(sessionId) : undefined;
  if (session) return session;
  if (process.env.GITHUB_PERSONAL_ACCESS_TOKEN) {
    return {
      token: process.env.GITHUB_PERSONAL_ACCESS_TOKEN,
      login: 'token-configured',
      avatarUrl: '',
    };
  }
  return null;
}

app.get('/api/github/status', (req, res) => {
  const auth = getGitHubToken(req);
  res.json({
    oauthConfigured: Boolean(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET),
    connected: Boolean(auth),
    user: auth ? { login: auth.login, avatarUrl: auth.avatarUrl } : null,
  });
});

app.get('/api/github/auth/url', (_req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const appUrl = process.env.APP_URL;
  if (!clientId || !appUrl) {
    res.status(400).json({
      error: 'GitHub OAuth requires GITHUB_CLIENT_ID and APP_URL configured in server environment.',
    });
    return;
  }
  const redirectUri = `${appUrl.replace(/\/$/, '')}/auth/github/callback`;
  const state = crypto.randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'repo read:user',
    state,
  });
  res.json({ url: `https://github.com/login/oauth/authorize?${params.toString()}` });
});

app.get(['/auth/github/callback', '/auth/github/callback/'], async (req, res) => {
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;

  if (!code || !clientId || !clientSecret) {
    res.status(400).send('Missing OAuth code or server GitHub credentials.');
    return;
  }

  try {
    const tokenResp = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
      }),
    });
    const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
    if (!tokenData.access_token) {
      res.status(400).send(`GitHub token exchange failed: ${tokenData.error || 'Unknown error'}`);
      return;
    }

    const userResp = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        'User-Agent': 'ARG-Blueprint-Ops',
      },
    });
    const userJson = (await userResp.json()) as { login?: string; avatar_url?: string };

    const sessionId = crypto.randomBytes(24).toString('hex');
    githubSessions.set(sessionId, {
      token: tokenData.access_token,
      login: userJson.login || 'github-user',
      avatarUrl: userJson.avatar_url || '',
    });

    res.setHeader(
      'Set-Cookie',
      `gh_session=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=86400`
    );

    res.send(`<!doctype html>
<html>
  <body style="background:#0B1220;color:#F1F5F9;font-family:sans-serif;padding:24px;">
    <p>GitHub account connected. Closing window...</p>
    <script>
      if (window.opener) {
        window.opener.postMessage({ type: 'GITHUB_OAUTH_SUCCESS' }, '*');
        window.close();
      } else {
        window.location.href = '/';
      }
    </script>
  </body>
</html>`);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'GitHub callback error';
    res.status(500).send(msg);
  }
});

app.post('/api/github/disconnect', (req, res) => {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.gh_session) {
    githubSessions.delete(cookies.gh_session);
  }
  res.setHeader(
    'Set-Cookie',
    'gh_session=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0'
  );
  res.json({ ok: true });
});

app.get('/api/github/repos', async (req, res) => {
  const auth = getGitHubToken(req);
  if (!auth) {
    res.status(401).json({ error: 'GitHub not connected. You can still inspect public repositories by owner/repo.' });
    return;
  }
  try {
    const ghRes = await fetch('https://api.github.com/user/repos?sort=updated&per_page=20', {
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'User-Agent': 'ARG-Blueprint-Ops',
      },
    });
    const data = await ghRes.json();
    res.status(ghRes.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub request failed' });
  }
});

const SAFE_GH_PART = /^[a-zA-Z0-9._-]+$/;

app.get('/api/github/contents', async (req, res) => {
  const owner = typeof req.query.owner === 'string' ? req.query.owner.trim() : '';
  const repo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
  const subpath = typeof req.query.path === 'string' ? req.query.path.trim() : '';

  if (!SAFE_GH_PART.test(owner) || !SAFE_GH_PART.test(repo)) {
    res.status(400).json({ error: 'Invalid GitHub owner or repository name.' });
    return;
  }
  if (subpath && subpath.includes('..')) {
    res.status(400).json({ error: 'Invalid repository path.' });
    return;
  }

  const auth = getGitHubToken(req);
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'ARG-Blueprint-Ops',
  };
  if (auth) {
    headers.Authorization = `Bearer ${auth.token}`;
  }

  const encodedPath = subpath
    ? subpath
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/')
    : '';
  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;

  try {
    const ghRes = await fetch(url, { headers });
    const data = await ghRes.json();
    res.status(ghRes.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to fetch repo contents' });
  }
});

app.post('/api/github/commit', async (req, res) => {
  const auth = getGitHubToken(req);
  if (!auth) {
    res.status(401).json({ error: 'Connect GitHub OAuth or set GITHUB_PERSONAL_ACCESS_TOKEN to push blueprint manifests.' });
    return;
  }
  const { owner, repo, filePath, message, content } = req.body as {
    owner?: string;
    repo?: string;
    filePath?: string;
    message?: string;
    content?: string;
  };
  if (!owner || !repo || !filePath || !content || !SAFE_GH_PART.test(owner) || !SAFE_GH_PART.test(repo)) {
    res.status(400).json({ error: 'Missing or invalid repository commit fields.' });
    return;
  }
  if (filePath.includes('..')) {
    res.status(400).json({ error: 'Invalid target file path.' });
    return;
  }

  const cleanPath = filePath
    .split('/')
    .filter(Boolean)
    .map((s) => encodeURIComponent(s))
    .join('/');
  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath}`;

  try {
    // Check if file already exists to get sha
    let existingSha: string | undefined;
    const headRes = await fetch(apiUrl, {
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'User-Agent': 'ARG-Blueprint-Ops',
      },
    });
    if (headRes.ok) {
      const existing = (await headRes.json()) as { sha?: string };
      existingSha = existing.sha;
    }

    const putRes = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${auth.token}`,
        'User-Agent': 'ARG-Blueprint-Ops',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: message || 'Update ARG blueprint manifest',
        content: Buffer.from(content, 'utf8').toString('base64'),
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    const result = await putRes.json();
    res.status(putRes.status).json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub commit failed' });
  }
});

// --- Gemini Server-Side API: Narrative / Puzzle Drafts + TTV (Text-to-Voice) ---
app.post('/api/gemini/clue', async (req, res) => {
  const { prompt, mode } = req.body as { prompt?: string; mode?: string };
  if (!prompt || typeof prompt !== 'string') {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }
  try {
    const ai = getGeminiClient();
    const systemInstruction =
      mode === 'canned_email'
        ? 'You write concise, atmospheric in-universe (TINAG) automated email replies for an Alternate Reality Game. Return plain email body text only.'
        : 'You are an Alternate Reality Game narrative architect. Write concise, authentic TINAG clue copy, cipher clues, or diegetic lore logs without breaking character.';
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: { systemInstruction },
    });
    res.json({ text: response.text ?? '' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gemini text generation failed';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/gemini/ttv', async (req, res) => {
  const { text, style, voiceName } = req.body as {
    text?: string;
    style?: string;
    voiceName?: string;
  };
  if (!text || typeof text !== 'string') {
    res.status(400).json({ error: 'Speech script text is required.' });
    return;
  }
  const allowedVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const selectedVoice = voiceName && allowedVoices.has(voiceName) ? voiceName : 'Kore';

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style: style || 'Calm, mysterious late-night radio broadcast',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      res.status(502).json({ error: 'No audio returned from text-to-voice model.' });
      return;
    }
    res.json({
      audioDataUrl: `data:audio/wav;base64,${base64Audio}`,
      voiceName: selectedVoice,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'TTV synthesis failed';
    res.status(500).json({ error: msg });
  }
});

// --- Optional External TTV, Art & Video Generator Connectors ---
app.get('/api/connectors/status', (_req, res) => {
  res.json({
    ttvReady: Boolean(process.env.GEMINI_API_KEY),
    ttvWebhookConfigured: Boolean(process.env.TTV_GENERATOR_WEBHOOK_URL),
    artWebhookConfigured: Boolean(process.env.ART_GENERATOR_WEBHOOK_URL),
    videoWebhookConfigured: Boolean(process.env.VIDEO_GENERATOR_WEBHOOK_URL),
  });
});

app.post('/api/connectors/generate', async (req, res) => {
  const { kind, prompt, webhookUrl } = req.body as {
    kind?: 'ttv' | 'art' | 'video';
    prompt?: string;
    webhookUrl?: string;
  };
  if (!prompt || (kind !== 'ttv' && kind !== 'art' && kind !== 'video')) {
    res.status(400).json({ error: 'Valid generator kind (ttv, art, or video) and prompt are required.' });
    return;
  }

  const envUrlMap = {
    ttv: process.env.TTV_GENERATOR_WEBHOOK_URL,
    art: process.env.ART_GENERATOR_WEBHOOK_URL,
    video: process.env.VIDEO_GENERATOR_WEBHOOK_URL,
  };
  const envKeyMap = {
    ttv: process.env.TTV_GENERATOR_API_KEY,
    art: process.env.ART_GENERATOR_API_KEY,
    video: process.env.VIDEO_GENERATOR_API_KEY,
  };
  const envVarNameMap = {
    ttv: 'TTV_GENERATOR_WEBHOOK_URL',
    art: 'ART_GENERATOR_WEBHOOK_URL',
    video: 'VIDEO_GENERATOR_WEBHOOK_URL',
  };

  const targetUrl = (webhookUrl && webhookUrl.trim()) || envUrlMap[kind] || '';

  if (!targetUrl) {
    res.status(400).json({
      error: `No ${kind} generator webhook endpoint configured. Enter an external endpoint URL or optionally set ${envVarNameMap[kind]} in server secrets.`,
    });
    return;
  }

  try {
    const validated = validateExternalHttpsUrl(targetUrl);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const optionalApiKey = envKeyMap[kind];
    if (optionalApiKey) {
      headers.Authorization = `Bearer ${optionalApiKey}`;
    }
    const upstream = await fetch(validated.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind, prompt }),
    });
    const contentType = upstream.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await upstream.json()
      : { raw: await upstream.text() };

    if (!upstream.ok) {
      res.status(upstream.status).json({
        error: `Connector returned ${upstream.status}`,
        details: data,
      });
      return;
    }
    res.json(data);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Connector request failed' });
  }
});

// --- Create HTTP + WebSocket Server ---
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  interface ClientMeta {
    clientId: string;
    roomId: string;
    name: string;
    role: string;
    color: string;
    activeTab: string;
    selectedNodeId?: string | null;
    lastSeen: number;
  }

  const clients = new Map<WebSocket, ClientMeta>();

  function broadcastToRoom(roomId: string, payload: unknown, exclude?: WebSocket) {
    const raw = JSON.stringify(payload);
    for (const [sock, meta] of clients.entries()) {
      if (meta.roomId === roomId && sock !== exclude && sock.readyState === WebSocket.OPEN) {
        sock.send(raw);
      }
    }
  }

  function getRoomPresence(roomId: string) {
    const list: ClientMeta[] = [];
    for (const meta of clients.values()) {
      if (meta.roomId === roomId) list.push(meta);
    }
    return list;
  }

  wss.on('connection', (ws) => {
    const clientId = crypto.randomBytes(6).toString('hex');
    const palette = ['#00E5FF', '#10B981', '#F59E0B', '#A855F7', '#EC4899'];
    const meta: ClientMeta = {
      clientId,
      roomId: 'arg-alpha',
      name: `Operator ${clientId.slice(0, 4).toUpperCase()}`,
      role: 'Puppetmaster',
      color: palette[Math.floor(Math.random() * palette.length)],
      activeTab: 'graph',
      selectedNodeId: null,
      lastSeen: Date.now(),
    };
    clients.set(ws, meta);

    ws.on('message', (raw) => {
      let msg: { type: string; roomId?: string; payload?: any };
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      const roomId = msg.roomId || meta.roomId;
      const room = getOrCreateRoom(roomId);
      meta.lastSeen = Date.now();

      switch (msg.type) {
        case 'room:join': {
          meta.roomId = roomId;
          if (msg.payload?.name) meta.name = String(msg.payload.name).slice(0, 32);
          if (msg.payload?.role) meta.role = String(msg.payload.role).slice(0, 24);
          ws.send(
            JSON.stringify({
              type: 'room:init',
              clientId: meta.clientId,
              roomId,
              state: room,
              presence: getRoomPresence(roomId),
            })
          );
          broadcastToRoom(
            roomId,
            { type: 'presence:sync', presence: getRoomPresence(roomId) },
            ws
          );
          break;
        }

        case 'room:seed': {
          // Initialize room state from client starter template only if empty
          if (room.nodes.length === 0 && Array.isArray(msg.payload?.nodes)) {
            room.templateId = msg.payload.templateId || 'beast';
            room.nodes = msg.payload.nodes;
            room.timeline = msg.payload.timeline || [];
            room.social = msg.payload.social || [];
            room.minigames = msg.payload.minigames || [];
            room.assets = msg.payload.assets || [];
            room.cannedResponses = msg.payload.cannedResponses || [];
          }
          ws.send(
            JSON.stringify({
              type: 'room:init',
              clientId: meta.clientId,
              roomId,
              state: room,
              presence: getRoomPresence(roomId),
            })
          );
          break;
        }

        case 'presence:update': {
          if (msg.payload?.name) meta.name = String(msg.payload.name).slice(0, 32);
          if (msg.payload?.activeTab) meta.activeTab = String(msg.payload.activeTab);
          if ('selectedNodeId' in (msg.payload || {})) meta.selectedNodeId = msg.payload.selectedNodeId;
          broadcastToRoom(roomId, { type: 'presence:sync', presence: getRoomPresence(roomId) });
          break;
        }

        case 'template:load': {
          room.templateId = msg.payload?.templateId || 'beast';
          room.nodes = Array.isArray(msg.payload?.nodes) ? msg.payload.nodes : [];
          broadcastToRoom(
            roomId,
            { type: 'template:loaded', templateId: room.templateId, nodes: room.nodes },
            ws
          );
          break;
        }

        case 'node:upsert': {
          const incoming = msg.payload;
          if (!incoming?.id) break;
          const idx = room.nodes.findIndex((n) => n.id === incoming.id);
          if (idx >= 0) {
            room.nodes[idx] = incoming;
          } else {
            room.nodes.push(incoming);
          }
          broadcastToRoom(roomId, { type: 'node:upsert', payload: incoming }, ws);
          break;
        }

        case 'node:delete': {
          const id = msg.payload?.id;
          if (!id) break;
          room.nodes = room.nodes
            .filter((n) => n.id !== id)
            .map((n) => ({
              ...n,
              next: Array.isArray(n.next) ? n.next.filter((t) => t !== id) : [],
            }));
          broadcastToRoom(roomId, { type: 'node:delete', payload: { id } }, ws);
          break;
        }

        case 'timeline:upsert': {
          const item = msg.payload;
          if (!item?.id) break;
          const idx = room.timeline.findIndex((t) => t.id === item.id);
          if (idx >= 0) {
            room.timeline[idx] = item;
          } else {
            room.timeline.unshift(item);
          }
          broadcastToRoom(roomId, { type: 'timeline:upsert', payload: item }, ws);
          break;
        }

        case 'social:post': {
          const post = msg.payload;
          if (!post?.id) break;
          if (!room.social.some((s) => s.id === post.id)) {
            room.social.unshift(post);
          }
          broadcastToRoom(roomId, { type: 'social:post', payload: post }, ws);
          break;
        }

        case 'asset:upsert': {
          const asset = msg.payload;
          if (!asset?.id) break;
          const idx = room.assets.findIndex((a) => a.id === asset.id);
          if (idx >= 0) room.assets[idx] = asset;
          else room.assets.unshift(asset);
          broadcastToRoom(roomId, { type: 'asset:upsert', payload: asset }, ws);
          break;
        }

        case 'minigame:upsert': {
          const game = msg.payload;
          if (!game?.id) break;
          const idx = room.minigames.findIndex((g) => g.id === game.id);
          if (idx >= 0) room.minigames[idx] = game;
          else room.minigames.push(game);
          broadcastToRoom(roomId, { type: 'minigame:upsert', payload: game }, ws);
          break;
        }

        case 'canned:upsert': {
          const tmpl = msg.payload;
          if (!tmpl?.id) break;
          const idx = room.cannedResponses.findIndex((c) => c.id === tmpl.id);
          if (idx >= 0) room.cannedResponses[idx] = tmpl;
          else room.cannedResponses.unshift(tmpl);
          broadcastToRoom(roomId, { type: 'canned:upsert', payload: tmpl }, ws);
          break;
        }

        case 'notification:push': {
          const notif = msg.payload;
          if (!notif?.id) break;
          if (!room.notifications.some((n) => n.id === notif.id)) {
            room.notifications.unshift(notif);
            room.notifications = room.notifications.slice(0, 50);
          }
          broadcastToRoom(roomId, { type: 'notification:push', payload: notif }, ws);
          break;
        }
      }
    });

    ws.on('close', () => {
      const { roomId } = meta;
      clients.delete(ws);
      broadcastToRoom(roomId, { type: 'presence:sync', presence: getRoomPresence(roomId) });
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ARG Blueprint Ops listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
