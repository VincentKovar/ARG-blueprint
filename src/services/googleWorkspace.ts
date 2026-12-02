import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.settings.basic',
];

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// Strictly in-memory token cache (never persisted to localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export function initGoogleWorkspaceAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      if (!user) cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function googleWorkspaceSignIn(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve Google Workspace access token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedAccessToken;
}

export async function googleWorkspaceLogout(): Promise<void> {
  await auth.signOut();
  cachedAccessToken = null;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  thumbnailLink?: string;
  modifiedTime?: string;
}

export async function listDriveAssets(searchQuery = ''): Promise<DriveFileItem[]> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to access Google Drive.');

  const qParts = ["trashed = false"];
  if (searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
  }
  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: '24',
    fields: 'files(id,name,mimeType,size,webViewLink,thumbnailLink,modifiedTime)',
    orderBy: 'modifiedTime desc',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as { files?: DriveFileItem[]; error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to list Google Drive files.');
  }
  return data.files || [];
}

export async function saveBlueprintToDrive(
  fileName: string,
  jsonContent: string
): Promise<DriveFileItem> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to save files to Google Drive.');

  const boundary = 'arg_blueprint_multipart_' + Date.now();
  const metadata = JSON.stringify({
    name: fileName,
    mimeType: 'application/json',
  });

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonContent}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,webViewLink,modifiedTime',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const data = (await res.json()) as DriveFileItem & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to upload blueprint to Google Drive.');
  }
  return data;
}

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
}

export async function listGmailMessages(query = ''): Promise<GmailMessageSummary[]> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to read Gmail inbox.');

  const params = new URLSearchParams({ maxResults: '10' });
  if (query.trim()) params.set('q', query.trim());

  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string; threadId: string }>;
    error?: { message?: string };
  };
  if (!listRes.ok) {
    throw new Error(listData.error?.message || 'Failed to fetch Gmail messages.');
  }

  const refs = (listData.messages || []).slice(0, 8);
  const details = await Promise.all(
    refs.map(async (ref) => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${ref.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const msg = (await msgRes.json()) as {
        id: string;
        threadId: string;
        snippet?: string;
        payload?: { headers?: Array<{ name: string; value: string }> };
      };
      const hdrs = msg.payload?.headers || [];
      const findHdr = (name: string) =>
        hdrs.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      return {
        id: msg.id,
        threadId: msg.threadId,
        from: findHdr('From') || 'Unknown sender',
        subject: findHdr('Subject') || '(No Subject)',
        snippet: msg.snippet || '',
        date: findHdr('Date') || '',
      };
    })
  );
  return details;
}

function encodeBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sendGmailMessage(
  to: string,
  subject: string,
  bodyText: string
): Promise<{ id: string }> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to send Gmail auto-responses.');

  const rawMime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    bodyText,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encodeBase64Url(rawMime) }),
  });
  const data = (await res.json()) as { id?: string; error?: { message?: string } };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || 'Failed to send Gmail message.');
  }
  return { id: data.id };
}

export interface GmailFilterItem {
  id: string;
  criteria?: { from?: string; subject?: string; query?: string };
  action?: { addLabelIds?: string[]; removeLabelIds?: string[]; forward?: string };
}

export async function listGmailFilters(): Promise<GmailFilterItem[]> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to view Gmail filters.');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/filters', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as {
    filter?: GmailFilterItem[];
    error?: { message?: string };
  };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to load Gmail filters.');
  }
  return data.filter || [];
}

export async function createGmailFilter(
  query: string,
  markRead: boolean,
  starMatch: boolean
): Promise<GmailFilterItem> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to create Gmail filters.');

  const removeLabelIds = markRead ? ['UNREAD'] : [];
  const addLabelIds = starMatch ? ['STARRED'] : [];

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/filters', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      criteria: { query },
      action: { addLabelIds, removeLabelIds },
    }),
  });
  const data = (await res.json()) as GmailFilterItem & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to create Gmail filter.');
  }
  return data;
}

export async function deleteGmailFilter(filterId: string): Promise<void> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to delete Gmail filters.');

  const res = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/settings/filters/${encodeURIComponent(filterId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(err.error?.message || 'Failed to delete Gmail filter.');
  }
}

export interface GmailVacationSettings {
  enableAutoReply: boolean;
  responseSubject?: string;
  responseBodyPlainText?: string;
  restrictToContacts?: boolean;
  startTime?: string;
  endTime?: string;
}

export async function getGmailVacationSettings(): Promise<GmailVacationSettings> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to inspect Gmail auto-responder settings.');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = (await res.json()) as GmailVacationSettings & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to read Gmail auto-responder schedule.');
  }
  return data;
}

export async function updateGmailVacationSettings(
  settings: GmailVacationSettings
): Promise<GmailVacationSettings> {
  const token = getWorkspaceAccessToken();
  if (!token) throw new Error('Sign in with Google to update Gmail auto-responder.');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/settings/vacation', {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(settings),
  });
  const data = (await res.json()) as GmailVacationSettings & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data.error?.message || 'Failed to update Gmail auto-responder.');
  }
  return data;
}
