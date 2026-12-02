import React, { useEffect, useState } from 'react';
import {
  Cloud,
  ExternalLink,
  Film,
  FolderGit2,
  GitCommitHorizontal,
  Image as ImageIcon,
  Link2,
  Mic,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
  Video,
  Volume2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  getWorkspaceAccessToken,
  listDriveAssets,
  saveBlueprintToDrive,
  type DriveFileItem,
} from '../services/googleWorkspace';
import type { ArgAsset, ArgNode } from '../types/arg';
import { ConfirmDialog } from './ConfirmDialog';

interface AssetsAndConnectorsViewProps {
  nodes: ArgNode[];
  assets: ArgAsset[];
  workspaceUser: User | null;
  onGoogleSignIn: () => Promise<void>;
  onUpsertAsset: (asset: ArgAsset) => void;
  onLinkAssetToNode: (asset: ArgAsset, nodeId: string) => void;
  onPushAlert: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'alert') => void;
}

interface GitHubContentEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  download_url: string | null;
  html_url: string;
  size: number;
}

export const AssetsAndConnectorsView: React.FC<AssetsAndConnectorsViewProps> = ({
  nodes,
  assets,
  workspaceUser,
  onGoogleSignIn,
  onUpsertAsset,
  onLinkAssetToNode,
  onPushAlert,
}) => {
  const [subTab, setSubTab] = useState<'library' | 'drive' | 'github' | 'generators'>('library');
  const [kindFilter, setKindFilter] = useState<'all' | 'image' | 'audio' | 'video'>('all');
  const [selectedLinkNode, setSelectedLinkNode] = useState<string>(nodes[0]?.id || '');

  // Manual URL Asset Form
  const [urlName, setUrlName] = useState('');
  const [urlKind, setUrlKind] = useState<ArgAsset['kind']>('image');
  const [urlValue, setUrlValue] = useState('');

  // Google Drive State
  const [driveQuery, setDriveQuery] = useState('');
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);

  // GitHub State
  const [ghStatus, setGhStatus] = useState<{
    oauthConfigured: boolean;
    connected: boolean;
    user: { login: string; avatarUrl: string } | null;
  }>({ oauthConfigured: false, connected: false, user: null });
  const [ghOwner, setGhOwner] = useState('octocat');
  const [ghRepo, setGhRepo] = useState('Hello-World');
  const [ghPath, setGhPath] = useState('');
  const [ghEntries, setGhEntries] = useState<GitHubContentEntry[]>([]);
  const [ghLoading, setGhLoading] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghCommitPath, setGhCommitPath] = useState('blueprints/arg_manifest.json');

  // Generators (TTV + Narrative + External Art/Video Connectors)
  const [ttvScript, setTtvScript] = useState(
    'Signal three-two-three verified. Meet at the observatory pier at twenty-two hundred hours.'
  );
  const [ttvStyle, setTtvStyle] = useState('Calm, eerie late-night numbers station announcer');
  const [ttvVoice, setTtvVoice] = useState('Kore');
  const [ttvLoading, setTtvLoading] = useState(false);
  const [ttvAudioUrl, setTtvAudioUrl] = useState<string | null>(null);

  const [cluePrompt, setCluePrompt] = useState(
    'Write a short diegetic university memo hinting at an encrypted password hidden in a physics syllabus.'
  );
  const [clueOutput, setClueOutput] = useState('');
  const [clueLoading, setClueLoading] = useState(false);

  const [connectorStatus, setConnectorStatus] = useState({
    ttvReady: false,
    artWebhookConfigured: false,
    videoWebhookConfigured: false,
  });
  const [artWebhookUrl, setArtWebhookUrl] = useState('');
  const [artPrompt, setArtPrompt] = useState('High-contrast microfilm dossier photo on dark desk');
  const [videoWebhookUrl, setVideoWebhookUrl] = useState('');
  const [videoPrompt, setVideoPrompt] = useState('Static-filled CCTV hallway flicker with coordinate overlay');
  const [connectorBusy, setConnectorBusy] = useState<'art' | 'video' | null>(null);
  const [connectorResult, setConnectorResult] = useState<string | null>(null);

  // Confirmation Dialog
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const hasDriveToken = Boolean(getWorkspaceAccessToken());

  const fetchGitHubStatus = async () => {
    try {
      const res = await fetch('/api/github/status');
      const data = await res.json();
      setGhStatus(data);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    void fetchGitHubStatus();
    void fetch('/api/connectors/status')
      .then((r) => r.json())
      .then((d) => setConnectorStatus(d))
      .catch(() => {});
  }, []);

  // Listen for GitHub OAuth popup completion
  useEffect(() => {
    const onMsg = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) return;
      if (event.data?.type === 'GITHUB_OAUTH_SUCCESS') {
        void fetchGitHubStatus();
        onPushAlert('GitHub Connected', 'GitHub OAuth session is now active.', 'success');
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [onPushAlert]);

  const handleLoadDriveFiles = async () => {
    setDriveLoading(true);
    setDriveError(null);
    try {
      const list = await listDriveAssets(driveQuery);
      setDriveFiles(list);
    } catch (err) {
      setDriveError(err instanceof Error ? err.message : 'Drive query failed.');
    } finally {
      setDriveLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === 'drive' && hasDriveToken) {
      void handleLoadDriveFiles();
    }
  }, [subTab, hasDriveToken]);

  const handleLocalFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const kind: ArgAsset['kind'] = file.type.startsWith('audio/')
      ? 'audio'
      : file.type.startsWith('video/')
      ? 'video'
      : 'image';

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const asset: ArgAsset = {
        id: `ast_${Date.now()}`,
        name: file.name,
        kind,
        url: reader.result,
        source: 'local',
        mimeType: file.type,
        sizeLabel: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        linkedNodeId: selectedLinkNode || undefined,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      onUpsertAsset(asset);
      if (selectedLinkNode) onLinkAssetToNode(asset, selectedLinkNode);
      onPushAlert('Media Uploaded', `Added ${file.name} to ARG Asset Library.`, 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleAddUrlAsset = (e: React.FormEvent) => {
    e.preventDefault();
    if (!urlName.trim() || !urlValue.trim()) return;
    try {
      const parsed = new URL(urlValue.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Only http/https URLs are supported.');
      }
    } catch {
      onPushAlert('Invalid URL', 'Provide a valid http or https media URL.', 'warning');
      return;
    }

    const asset: ArgAsset = {
      id: `ast_${Date.now()}`,
      name: urlName.trim(),
      kind: urlKind,
      url: urlValue.trim(),
      source: 'url',
      linkedNodeId: selectedLinkNode || undefined,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    onUpsertAsset(asset);
    if (selectedLinkNode) onLinkAssetToNode(asset, selectedLinkNode);
    setUrlName('');
    setUrlValue('');
    onPushAlert('Media Linked', `Added ${asset.name} to Asset Library.`, 'success');
  };

  const handleConnectGitHub = async () => {
    try {
      const res = await fetch('/api/github/auth/url');
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        onPushAlert(
          'GitHub OAuth Setup Needed',
          data.error || 'Configure GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in secrets.',
          'warning'
        );
        return;
      }
      const win = window.open(data.url, 'github_oauth_popup', 'width=600,height=700');
      if (!win) {
        onPushAlert('Popup Blocked', 'Allow popups to complete GitHub sign-in.', 'warning');
      }
    } catch (err) {
      onPushAlert(
        'GitHub Error',
        err instanceof Error ? err.message : 'Failed to start GitHub OAuth.',
        'alert'
      );
    }
  };

  const handleBrowseGitHubRepo = async (nextPath = ghPath) => {
    setGhLoading(true);
    setGhError(null);
    try {
      const params = new URLSearchParams({
        owner: ghOwner.trim(),
        repo: ghRepo.trim(),
        path: nextPath.trim(),
      });
      const res = await fetch(`/api/github/contents?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || data.message || 'Failed to fetch repo contents.');
      setGhPath(nextPath);
      setGhEntries(Array.isArray(data) ? data : [data]);
    } catch (err) {
      setGhError(err instanceof Error ? err.message : 'GitHub request failed.');
    } finally {
      setGhLoading(false);
    }
  };

  const handleGenerateTtv = async () => {
    if (!ttvScript.trim()) return;
    setTtvLoading(true);
    try {
      const res = await fetch('/api/gemini/ttv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: ttvScript, style: ttvStyle, voiceName: ttvVoice }),
      });
      const data = (await res.json()) as { audioDataUrl?: string; error?: string };
      if (!res.ok || !data.audioDataUrl) throw new Error(data.error || 'TTV failed.');
      setTtvAudioUrl(data.audioDataUrl);
      const asset: ArgAsset = {
        id: `ast_ttv_${Date.now()}`,
        name: `ttv_${ttvVoice.toLowerCase()}_${Date.now().toString().slice(-4)}.wav`,
        kind: 'audio',
        url: data.audioDataUrl,
        source: 'tts',
        mimeType: 'audio/wav',
        sizeLabel: 'WAV Synthesized',
        linkedNodeId: selectedLinkNode || undefined,
        createdAt: new Date().toISOString().slice(0, 10),
        notes: ttvScript.slice(0, 90),
      };
      onUpsertAsset(asset);
      onPushAlert('TTV Clue Generated', `Saved ${asset.name} to Asset Library.`, 'success');
    } catch (err) {
      onPushAlert(
        'TTV Error',
        err instanceof Error ? err.message : 'Failed to generate audio.',
        'alert'
      );
    } finally {
      setTtvLoading(false);
    }
  };

  const handleGenerateClueText = async () => {
    if (!cluePrompt.trim()) return;
    setClueLoading(true);
    try {
      const res = await fetch('/api/gemini/clue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: cluePrompt }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Text generation failed.');
      setClueOutput(data.text || '');
    } catch (err) {
      onPushAlert(
        'Narrative Generator Error',
        err instanceof Error ? err.message : 'Generation failed.',
        'warning'
      );
    } finally {
      setClueLoading(false);
    }
  };

  const handleCallExternalConnector = async (kind: 'art' | 'video') => {
    const prompt = kind === 'art' ? artPrompt : videoPrompt;
    const webhookUrl = kind === 'art' ? artWebhookUrl : videoWebhookUrl;
    setConnectorBusy(kind);
    setConnectorResult(null);
    try {
      const res = await fetch('/api/connectors/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, prompt, webhookUrl }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Connector request failed.');
      const mediaUrl = data.url || data.imageUrl || data.videoUrl || '';
      setConnectorResult(JSON.stringify(data, null, 2));
      if (typeof mediaUrl === 'string' && mediaUrl.startsWith('http')) {
        onUpsertAsset({
          id: `ast_${kind}_${Date.now()}`,
          name: `${kind}_generated_${Date.now().toString().slice(-4)}`,
          kind: kind === 'art' ? 'image' : 'video',
          url: mediaUrl,
          source: 'connector',
          createdAt: new Date().toISOString().slice(0, 10),
        });
      }
      onPushAlert(
        `${kind === 'art' ? 'Art' : 'Video'} Connector Completed`,
        'Response received from external studio endpoint.',
        'success'
      );
    } catch (err) {
      onPushAlert(
        'Connector Notice',
        err instanceof Error ? err.message : 'Connector error.',
        'warning'
      );
    } finally {
      setConnectorBusy(null);
    }
  };

  const runConfirmed = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      onPushAlert(
        'Connector Error',
        err instanceof Error ? err.message : 'Action failed.',
        'alert'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const filteredAssets =
    kindFilter === 'all' ? assets : assets.filter((a) => a.kind === kindFilter);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Media Assets, Drive, GitHub &amp; Generators
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Manage clue images, audio loops, and video drops across local storage, Google Drive,
              GitHub repositories, and media generators.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#2D3B52] bg-[#161F30] p-1">
            {(
              [
                { id: 'library', label: 'Asset Library' },
                { id: 'drive', label: 'Google Drive' },
                { id: 'github', label: 'GitHub Repos' },
                { id: 'generators', label: 'TTV & Studio Connectors' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  subTab === t.id
                    ? 'bg-[#00E5FF] text-[#09111E]'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Target Node Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2D3B52] bg-[#161F30] px-5 py-3">
          <div className="flex items-center gap-3 text-xs">
            <Link2 className="h-4 w-4 text-[#00E5FF]" />
            <span className="text-slate-300">Default Target Node for New Attachments:</span>
            <select
              value={selectedLinkNode}
              onChange={(e) => setSelectedLinkNode(e.target.value)}
              className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-100 outline-none"
            >
              <option value="">Unlinked (Library Only)</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.id} · {n.title}
                </option>
              ))}
            </select>
          </div>
          <div className="font-mono text-xs tabular-nums text-slate-400">
            {assets.length} total assets
          </div>
        </div>

        {subTab === 'library' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Upload / Link Panel */}
            <div className="space-y-5 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div>
                <h3 className="text-sm font-semibold text-slate-100">Upload Local Media</h3>
                <p className="mt-1 text-xs text-slate-400">
                  Attach images, WAV/MP3 audio clues, or MP4/WebM video clips directly to nodes.
                </p>
                <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#2D3B52] bg-[#0B1220] px-4 py-5 text-xs font-medium text-slate-200 hover:border-[#00E5FF]">
                  <Upload className="h-4 w-4 text-[#00E5FF]" />
                  <span>Choose Image, Audio, or Video File</span>
                  <input
                    type="file"
                    accept="image/*,audio/*,video/*"
                    onChange={handleLocalFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <form onSubmit={handleAddUrlAsset} className="space-y-3 border-t border-[#2D3B52] pt-4">
                <h3 className="text-sm font-semibold text-slate-100">Link External Media URL</h3>
                <input
                  type="text"
                  required
                  value={urlName}
                  onChange={(e) => setUrlName(e.target.value)}
                  placeholder="Asset title (e.g. Rooftop CCTV)"
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                />
                <select
                  value={urlKind}
                  onChange={(e) => setUrlKind(e.target.value as ArgAsset['kind'])}
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                >
                  <option value="image">Image</option>
                  <option value="audio">Sound / Audio</option>
                  <option value="video">Video</option>
                </select>
                <input
                  type="url"
                  required
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                />
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Media Asset
                </button>
              </form>
            </div>

            {/* Asset Grid */}
            <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2D3B52] pb-3">
                <h3 className="text-sm font-semibold text-slate-100">Synced Campaign Assets</h3>
                <div className="flex items-center gap-1 rounded-lg bg-[#0B1220] p-1">
                  {(['all', 'image', 'audio', 'video'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setKindFilter(k)}
                      className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium capitalize ${
                        kindFilter === k
                          ? 'bg-[#1E293B] text-[#00E5FF]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {filteredAssets.map((ast) => (
                  <div
                    key={ast.id}
                    className="flex flex-col justify-between rounded-lg border border-[#2D3B52] bg-[#0B1220] p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-100 truncate">
                          {ast.kind === 'image' && <ImageIcon className="h-3.5 w-3.5 text-[#00E5FF]" />}
                          {ast.kind === 'audio' && <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />}
                          {ast.kind === 'video' && <Film className="h-3.5 w-3.5 text-[#F59E0B]" />}
                          <span className="truncate">{ast.name}</span>
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">{ast.source}</span>
                      </div>

                      {ast.kind === 'image' && ast.url && (
                        <img
                          src={ast.url}
                          alt={ast.name}
                          referrerPolicy="no-referrer"
                          className="mt-3 h-32 w-full rounded border border-[#2D3B52] object-cover"
                        />
                      )}
                      {ast.kind === 'audio' && ast.url && (
                        <audio controls src={ast.url} className="mt-3 h-9 w-full" />
                      )}
                      {ast.kind === 'video' && ast.url && (
                        <video
                          controls
                          src={ast.url}
                          className="mt-3 h-32 w-full rounded border border-[#2D3B52] bg-black"
                        />
                      )}
                      {!ast.url && (
                        <div className="mt-3 rounded border border-dashed border-[#2D3B52] p-4 text-center text-xs text-slate-500">
                          {ast.notes || 'No media stream attached yet.'}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-[#2D3B52] pt-2.5 text-xs text-slate-400">
                      <span>{ast.linkedNodeId ? `Node ${ast.linkedNodeId}` : 'Unlinked'}</span>
                      {selectedLinkNode && ast.url && (
                        <button
                          type="button"
                          onClick={() => onLinkAssetToNode(ast, selectedLinkNode)}
                          className="font-medium text-[#00E5FF] hover:underline"
                        >
                          Attach to {selectedLinkNode}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {subTab === 'drive' && (
          <div className="space-y-5 rounded-xl border border-[#2D3B52] bg-[#161F30] p-6">
            {!hasDriveToken ? (
              <div className="flex flex-col items-center py-10 text-center">
                <Cloud className="h-8 w-8 text-[#00E5FF]" />
                <h3 className="mt-3 text-base font-semibold text-slate-100">
                  Connect Google Drive for Asset Management
                </h3>
                <p className="mt-1 max-w-md text-sm text-slate-400">
                  Browse images, audio clues, and video drops stored in your Google Drive, or
                  back up ARG blueprint snapshots directly to Drive.
                </p>
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  className="mt-5 flex items-center gap-3 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  <span>Sign in with Google</span>
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-slate-300">
                    <span>Drive Account:</span>
                    <span className="font-mono font-semibold text-[#10B981]">
                      {workspaceUser?.email}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={driveQuery}
                      onChange={(e) => setDriveQuery(e.target.value)}
                      placeholder="Search Drive files..."
                      className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 text-xs text-slate-100 outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLoadDriveFiles()}
                      disabled={driveLoading}
                      className="flex items-center gap-1.5 rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                      Search Drive
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          open: true,
                          title: 'Save Blueprint Snapshot to Google Drive?',
                          description: `Create a new JSON file "arg_blueprint_${new Date()
                            .toISOString()
                            .slice(0, 10)}.json" in your Google Drive containing ${
                            nodes.length
                          } nodes?`,
                          action: async () => {
                            const created = await saveBlueprintToDrive(
                              `arg_blueprint_${new Date().toISOString().slice(0, 10)}.json`,
                              JSON.stringify(nodes, null, 2)
                            );
                            onPushAlert(
                              'Saved to Google Drive',
                              `Uploaded ${created.name} to Drive.`,
                              'success'
                            );
                            await handleLoadDriveFiles();
                          },
                        })
                      }
                      className="rounded-md bg-[#00E5FF] px-3.5 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                    >
                      Backup Blueprint to Drive
                    </button>
                  </div>
                </div>

                {driveError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                    {driveError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {driveFiles.length === 0 ? (
                    <div className="col-span-full py-10 text-center text-sm text-slate-500">
                      No Google Drive files found matching your search.
                    </div>
                  ) : (
                    driveFiles.map((file) => (
                      <div
                        key={file.id}
                        className="flex flex-col justify-between rounded-lg border border-[#2D3B52] bg-[#0B1220] p-4"
                      >
                        <div>
                          <div className="truncate text-xs font-semibold text-slate-100">
                            {file.name}
                          </div>
                          <div className="mt-1 truncate font-mono text-[11px] text-slate-400">
                            {file.mimeType}
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between border-t border-[#2D3B52] pt-2.5 text-xs">
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 text-slate-300 hover:text-white"
                            >
                              Open <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              const kind: ArgAsset['kind'] = file.mimeType.startsWith('audio/')
                                ? 'audio'
                                : file.mimeType.startsWith('video/')
                                ? 'video'
                                : 'image';
                              onUpsertAsset({
                                id: `ast_drv_${file.id}`,
                                name: file.name,
                                kind,
                                url: file.thumbnailLink || file.webViewLink || '',
                                source: 'drive',
                                mimeType: file.mimeType,
                                createdAt: new Date().toISOString().slice(0, 10),
                              });
                              onPushAlert(
                                'Drive Asset Imported',
                                `Added ${file.name} to ARG Asset Library.`,
                                'success'
                              );
                            }}
                            className="font-medium text-[#00E5FF] hover:underline"
                          >
                            Import to Library
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {subTab === 'github' && (
          <div className="space-y-6 rounded-xl border border-[#2D3B52] bg-[#161F30] p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2D3B52] pb-4">
              <div className="flex items-center gap-3">
                <FolderGit2 className="h-5 w-5 text-[#00E5FF]" />
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    GitHub Repository &amp; Clue Microsite Connector
                  </h3>
                  <p className="text-xs text-slate-400">
                    {ghStatus.connected && ghStatus.user
                      ? `Connected as @${ghStatus.user.login}`
                      : 'Browse public repositories immediately, or connect GitHub OAuth for private repos and commits.'}
                  </p>
                </div>
              </div>
              {ghStatus.connected ? (
                <button
                  type="button"
                  onClick={async () => {
                    await fetch('/api/github/disconnect', { method: 'POST' });
                    await fetchGitHubStatus();
                  }}
                  className="rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                >
                  Disconnect GitHub
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleConnectGitHub()}
                  className="rounded-md bg-[#00E5FF] px-3.5 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                >
                  Connect GitHub OAuth
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <input
                type="text"
                value={ghOwner}
                onChange={(e) => setGhOwner(e.target.value)}
                placeholder="Owner (e.g. octocat)"
                className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
              />
              <input
                type="text"
                value={ghRepo}
                onChange={(e) => setGhRepo(e.target.value)}
                placeholder="Repo name"
                className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
              />
              <input
                type="text"
                value={ghPath}
                onChange={(e) => setGhPath(e.target.value)}
                placeholder="Subpath (optional)"
                className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleBrowseGitHubRepo(ghPath)}
                disabled={ghLoading}
                className="rounded-md border border-[#2D3B52] bg-[#1E293B] px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                {ghLoading ? 'Loading...' : 'Browse Repository'}
              </button>
            </div>

            {ghError && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                {ghError}
              </div>
            )}

            {ghEntries.length > 0 && (
              <div className="divide-y divide-[#2D3B52] rounded-lg border border-[#2D3B52] bg-[#0B1220]">
                {ghEntries.map((item) => (
                  <div
                    key={item.path}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-mono text-slate-400">
                        {item.type === 'dir' ? '[DIR]' : '[FILE]'}
                      </span>
                      <span className="truncate font-medium text-slate-100">{item.path}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      {item.type === 'dir' ? (
                        <button
                          type="button"
                          onClick={() => void handleBrowseGitHubRepo(item.path)}
                          className="text-[#00E5FF] hover:underline"
                        >
                          Open Folder
                        </button>
                      ) : (
                        item.download_url && (
                          <button
                            type="button"
                            onClick={() => {
                              const lower = item.name.toLowerCase();
                              const kind: ArgAsset['kind'] =
                                lower.endsWith('.mp3') || lower.endsWith('.wav')
                                  ? 'audio'
                                  : lower.endsWith('.mp4') || lower.endsWith('.webm')
                                  ? 'video'
                                  : 'image';
                              onUpsertAsset({
                                id: `ast_gh_${Date.now()}`,
                                name: item.name,
                                kind,
                                url: item.download_url!,
                                source: 'github',
                                createdAt: new Date().toISOString().slice(0, 10),
                              });
                              onPushAlert(
                                'GitHub Asset Linked',
                                `Added ${item.name} from ${ghOwner}/${ghRepo}.`,
                                'success'
                              );
                            }}
                            className="text-[#00E5FF] hover:underline"
                          >
                            Import Asset
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Commit Blueprint Manifest */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#2D3B52] pt-4">
              <div className="flex flex-1 items-center gap-2">
                <GitCommitHorizontal className="h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={ghCommitPath}
                  onChange={(e) => setGhCommitPath(e.target.value)}
                  className="flex-1 rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 font-mono text-xs text-slate-100 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() =>
                  setConfirmState({
                    open: true,
                    title: 'Commit ARG Blueprint to GitHub?',
                    description: `Push ${nodes.length} nodes to ${ghOwner}/${ghRepo} at "${ghCommitPath}"?`,
                    action: async () => {
                      const res = await fetch('/api/github/commit', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          owner: ghOwner.trim(),
                          repo: ghRepo.trim(),
                          filePath: ghCommitPath.trim(),
                          message: 'Update ARG blueprint manifest from ARG Blueprint Ops',
                          content: JSON.stringify(nodes, null, 2),
                        }),
                      });
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || data.message || 'Commit failed');
                      onPushAlert(
                        'Committed to GitHub',
                        `Pushed ${ghCommitPath} to ${ghOwner}/${ghRepo}.`,
                        'success'
                      );
                    },
                  })
                }
                className="whitespace-nowrap rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#052E16] hover:bg-[#34D399]"
              >
                Push Blueprint JSON to Repo
              </button>
            </div>
          </div>
        )}

        {subTab === 'generators' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Gemini TTV (Text-to-Voice) */}
            <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Mic className="h-4 w-4 text-[#00E5FF]" />
                  Text-to-Voice (TTV) Audio Clue Generator
                </span>
                <span className="text-xs text-slate-400">
                  {connectorStatus.ttvReady ? 'Ready' : 'Server key required'}
                </span>
              </div>
              <textarea
                rows={3}
                value={ttvScript}
                onChange={(e) => setTtvScript(e.target.value)}
                className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-100 outline-none"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  value={ttvStyle}
                  onChange={(e) => setTtvStyle(e.target.value)}
                  placeholder="Voice direction..."
                  className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                />
                <select
                  value={ttvVoice}
                  onChange={(e) => setTtvVoice(e.target.value)}
                  className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                >
                  {['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'].map((v) => (
                    <option key={v} value={v}>
                      Voice: {v}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void handleGenerateTtv()}
                disabled={ttvLoading}
                className="w-full rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF] disabled:opacity-50"
              >
                {ttvLoading ? 'Synthesizing WAV...' : 'Generate TTV Audio Clue'}
              </button>
              {ttvAudioUrl && <audio controls src={ttvAudioUrl} className="w-full" />}
            </div>

            {/* Gemini Narrative Clue Architect */}
            <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Sparkles className="h-4 w-4 text-[#10B981]" />
                Narrative Clue &amp; Cipher Drafter
              </div>
              <textarea
                rows={3}
                value={cluePrompt}
                onChange={(e) => setCluePrompt(e.target.value)}
                className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleGenerateClueText()}
                disabled={clueLoading}
                className="w-full rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#052E16] hover:bg-[#34D399] disabled:opacity-50"
              >
                {clueLoading ? 'Drafting Clue...' : 'Generate Diegetic Clue Copy'}
              </button>
              {clueOutput && (
                <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-200">
                  {clueOutput}
                </pre>
              )}
            </div>

            {/* Optional Art Generator Webhook Connector */}
            <div className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <ImageIcon className="h-4 w-4 text-[#F59E0B]" />
                  Optional Art Generator Connector
                </span>
                <span className="text-xs text-slate-400">
                  {connectorStatus.artWebhookConfigured ? 'Env Endpoint Ready' : 'Custom Webhook'}
                </span>
              </div>
              <input
                type="url"
                value={artWebhookUrl}
                onChange={(e) => setArtWebhookUrl(e.target.value)}
                placeholder="External Art API Endpoint (https://...) or use server env"
                className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
              />
              <textarea
                rows={2}
                value={artPrompt}
                onChange={(e) => setArtPrompt(e.target.value)}
                className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCallExternalConnector('art')}
                disabled={connectorBusy === 'art'}
                className="w-full rounded-md border border-[#2D3B52] bg-[#1E293B] px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                {connectorBusy === 'art' ? 'Calling Art Endpoint...' : 'Invoke Art Generator API'}
              </button>
            </div>

            {/* Optional Video Generator Webhook Connector */}
            <div className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <Video className="h-4 w-4 text-[#A855F7]" />
                  Optional Video Generator Connector
                </span>
                <span className="text-xs text-slate-400">
                  {connectorStatus.videoWebhookConfigured ? 'Env Endpoint Ready' : 'Custom Webhook'}
                </span>
              </div>
              <input
                type="url"
                value={videoWebhookUrl}
                onChange={(e) => setVideoWebhookUrl(e.target.value)}
                placeholder="External Video API Endpoint (https://...) or use server env"
                className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
              />
              <textarea
                rows={2}
                value={videoPrompt}
                onChange={(e) => setVideoPrompt(e.target.value)}
                className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-100 outline-none"
              />
              <button
                type="button"
                onClick={() => void handleCallExternalConnector('video')}
                disabled={connectorBusy === 'video'}
                className="w-full rounded-md border border-[#2D3B52] bg-[#1E293B] px-4 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
              >
                {connectorBusy === 'video'
                  ? 'Calling Video Endpoint...'
                  : 'Invoke Video Generator API'}
              </button>
            </div>

            {connectorResult && (
              <pre className="col-span-full max-h-48 overflow-auto rounded-xl border border-[#2D3B52] bg-[#0B1220] p-4 font-mono text-xs text-slate-300">
                {connectorResult}
              </pre>
            )}
          </div>
        )}
      </div>

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          busy={confirmBusy}
          onConfirm={() => void runConfirmed()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
};
