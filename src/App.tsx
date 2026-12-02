import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Check,
  LogOut,
  Radio,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { AssetsAndConnectorsView } from './components/AssetsAndConnectorsView';
import { ChannelMatrixView, HiveSimulatorView } from './components/MatrixAndSimulatorView';
import { MiniGamesAndArchivesView } from './components/MiniGamesAndArchivesView';
import { NodeGraphView } from './components/NodeGraphView';
import { SocialAndCommsView } from './components/SocialAndCommsView';
import { TimelineView } from './components/TimelineView';
import {
  BLUEPRINT_TEMPLATES,
  INITIAL_ASSETS,
  INITIAL_CANNED_RESPONSES,
  INITIAL_MINIGAMES,
  INITIAL_SOCIAL_DISPATCHES,
  INITIAL_TIMELINE_EVENTS,
} from './data/templatesAndArchives';
import { useArgSync, type RoomSyncState } from './hooks/useArgSync';
import {
  googleWorkspaceLogout,
  googleWorkspaceSignIn,
  initGoogleWorkspaceAuth,
} from './services/googleWorkspace';
import type {
  ArgAsset,
  ArgNode,
  CannedResponseTemplate,
  MiniGameChallenge,
  MiniGameKind,
  PushNotificationItem,
  SocialDispatch,
  TimelineEvent,
} from './types/arg';

type TopSection =
  | 'blueprint'
  | 'timeline'
  | 'comms'
  | 'assets'
  | 'minigames'
  | 'archives';

type BlueprintSubView = 'graph' | 'matrix' | 'simulator';

export default function App() {
  const [section, setSection] = useState<TopSection>('blueprint');
  const [blueprintSubView, setBlueprintSubView] = useState<BlueprintSubView>('graph');

  // Distributed Team & Room State
  const [roomId, setRoomId] = useState('arg-alpha');
  const [operatorName, setOperatorName] = useState('Lead Puppetmaster');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopPushEnabled, setDesktopPushEnabled] = useState(false);

  // Core ARG State
  const [templateId, setTemplateId] = useState('beast');
  const [nodes, setNodes] = useState<ArgNode[]>(() =>
    JSON.parse(JSON.stringify(BLUEPRINT_TEMPLATES.beast.nodes))
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>(INITIAL_TIMELINE_EVENTS);
  const [social, setSocial] = useState<SocialDispatch[]>(INITIAL_SOCIAL_DISPATCHES);
  const [assets, setAssets] = useState<ArgAsset[]>(INITIAL_ASSETS);
  const [cannedResponses, setCannedResponses] = useState<CannedResponseTemplate[]>(
    INITIAL_CANNED_RESPONSES
  );
  const [minigames, setMinigames] = useState<MiniGameChallenge[]>(INITIAL_MINIGAMES);
  const [activeMiniGame, setActiveMiniGame] = useState<MiniGameKind>('frequency');
  const [notifications, setNotifications] = useState<PushNotificationItem[]>([]);
  const [toasts, setToasts] = useState<PushNotificationItem[]>([]);

  // Hive Simulator Parameters
  const [communitySize, setCommunitySize] = useState(1500);
  const [intelligence, setIntelligence] = useState(7);
  const [timeLocks, setTimeLocks] = useState(40);

  // Google Workspace Auth State
  const [workspaceUser, setWorkspaceUser] = useState<User | null>(null);
  const [workspaceAuthReady, setWorkspaceAuthReady] = useState(false);

  useEffect(() => {
    const unsub = initGoogleWorkspaceAuth(
      (user) => {
        setWorkspaceUser(user);
        setWorkspaceAuthReady(true);
      },
      () => {
        setWorkspaceUser(null);
        setWorkspaceAuthReady(false);
      }
    );
    return () => unsub();
  }, []);

  const addLocalToast = useCallback(
    (notif: PushNotificationItem) => {
      setToasts((prev) => [notif, ...prev].slice(0, 4));
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== notif.id));
      }, 4500);

      if (
        desktopPushEnabled &&
        typeof Notification !== 'undefined' &&
        Notification.permission === 'granted'
      ) {
        new Notification(notif.title, { body: notif.message });
      }
    },
    [desktopPushEnabled]
  );

  const initialSeedRef = useRef<RoomSyncState>({
    templateId: 'beast',
    nodes: BLUEPRINT_TEMPLATES.beast.nodes,
    timeline: INITIAL_TIMELINE_EVENTS,
    social: INITIAL_SOCIAL_DISPATCHES,
    notifications: [],
    minigames: INITIAL_MINIGAMES,
    assets: INITIAL_ASSETS,
    cannedResponses: INITIAL_CANNED_RESPONSES,
  });

  const { connected, presence, sendMessage } = useArgSync({
    roomId,
    operatorName,
    activeTab: section === 'blueprint' ? blueprintSubView : section,
    initialSeed: initialSeedRef.current,
    onRemoteState: (state) => {
      setTemplateId(state.templateId || 'beast');
      setNodes(state.nodes || []);
      if (state.timeline?.length) setTimeline(state.timeline);
      if (state.social?.length) setSocial(state.social);
      if (state.assets?.length) setAssets(state.assets);
      if (state.minigames?.length) setMinigames(state.minigames);
      if (state.cannedResponses?.length) setCannedResponses(state.cannedResponses);
      if (state.notifications?.length) setNotifications(state.notifications);
    },
    onRemoteTemplate: (tplId, nextNodes) => {
      setTemplateId(tplId);
      setNodes(nextNodes);
      setSelectedNodeId(null);
    },
    onNodeUpsert: (node) => {
      setNodes((prev) => {
        const idx = prev.findIndex((n) => n.id === node.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = node;
          return copy;
        }
        return [...prev, node];
      });
    },
    onNodeDelete: (id) => {
      setNodes((prev) =>
        prev
          .filter((n) => n.id !== id)
          .map((n) => ({ ...n, next: n.next.filter((t) => t !== id) }))
      );
    },
    onTimelineUpsert: (item) => {
      setTimeline((prev) => {
        const idx = prev.findIndex((t) => t.id === item.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = item;
          return copy;
        }
        return [item, ...prev];
      });
    },
    onSocialPost: (post) => {
      setSocial((prev) => (prev.some((s) => s.id === post.id) ? prev : [post, ...prev]));
    },
    onAssetUpsert: (asset) => {
      setAssets((prev) => {
        const idx = prev.findIndex((a) => a.id === asset.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = asset;
          return copy;
        }
        return [asset, ...prev];
      });
    },
    onMinigameUpsert: (game) => {
      setMinigames((prev) => {
        const idx = prev.findIndex((g) => g.id === game.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = game;
          return copy;
        }
        return [...prev, game];
      });
    },
    onCannedUpsert: (tmpl) => {
      setCannedResponses((prev) => {
        const idx = prev.findIndex((c) => c.id === tmpl.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = tmpl;
          return copy;
        }
        return [tmpl, ...prev];
      });
    },
    onPushNotification: (notif) => {
      setNotifications((prev) =>
        prev.some((n) => n.id === notif.id) ? prev : [notif, ...prev].slice(0, 50)
      );
      addLocalToast(notif);
    },
  });

  const pushNotification = useCallback(
    (
      title: string,
      message: string,
      severity: 'info' | 'success' | 'warning' | 'alert' = 'info'
    ) => {
      const item: PushNotificationItem = {
        id: `ntf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        message,
        category: 'system',
        severity,
        timestamp: new Date().toLocaleTimeString(),
        read: false,
        actor: operatorName,
      };
      setNotifications((prev) => [item, ...prev].slice(0, 50));
      addLocalToast(item);
      sendMessage('notification:push', item);
    },
    [operatorName, addLocalToast, sendMessage]
  );

  const handleGoogleSignIn = async () => {
    try {
      const res = await googleWorkspaceSignIn();
      if (res) {
        setWorkspaceUser(res.user);
        setWorkspaceAuthReady(true);
        pushNotification(
          'Google Workspace Connected',
          `Authenticated as ${res.user.email} for Drive and Gmail operations.`,
          'success'
        );
      }
    } catch (err) {
      pushNotification(
        'Google Sign-In Error',
        err instanceof Error ? err.message : 'Unable to complete sign-in.',
        'alert'
      );
    }
  };

  const handleGoogleLogout = async () => {
    await googleWorkspaceLogout();
    setWorkspaceUser(null);
    setWorkspaceAuthReady(false);
    pushNotification('Signed Out', 'Google Workspace session cleared.', 'info');
  };

  const handleLoadTemplate = (tplId: string) => {
    const tpl = BLUEPRINT_TEMPLATES[tplId];
    if (!tpl) return;
    const cloned: ArgNode[] = JSON.parse(JSON.stringify(tpl.nodes));
    setTemplateId(tplId);
    setNodes(cloned);
    setSelectedNodeId(null);
    setSection('blueprint');
    setBlueprintSubView('graph');
    sendMessage('template:load', { templateId: tplId, nodes: cloned });
    pushNotification('Blueprint Loaded', `Switched canvas to ${tpl.label}.`, 'info');
  };

  const handleUpsertNode = (node: ArgNode) => {
    setNodes((prev) => {
      const idx = prev.findIndex((n) => n.id === node.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = node;
        return copy;
      }
      return [...prev, node];
    });
    sendMessage('node:upsert', node);
  };

  const handleDeleteNode = (id: string) => {
    setNodes((prev) =>
      prev
        .filter((n) => n.id !== id)
        .map((n) => ({ ...n, next: n.next.filter((t) => t !== id) }))
    );
    sendMessage('node:delete', { id });
  };

  const handleReplaceAllNodes = (nextNodes: ArgNode[]) => {
    setNodes(nextNodes);
    sendMessage('template:load', { templateId, nodes: nextNodes });
  };

  const handleUpsertTimeline = (item: TimelineEvent) => {
    setTimeline((prev) => {
      const idx = prev.findIndex((t) => t.id === item.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = item;
        return copy;
      }
      return [item, ...prev];
    });
    sendMessage('timeline:upsert', item);
  };

  const handlePostSocial = (post: SocialDispatch) => {
    setSocial((prev) => [post, ...prev]);
    sendMessage('social:post', post);
  };

  const handleUpsertAsset = (asset: ArgAsset) => {
    setAssets((prev) => {
      const idx = prev.findIndex((a) => a.id === asset.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = asset;
        return copy;
      }
      return [asset, ...prev];
    });
    sendMessage('asset:upsert', asset);
  };

  const handleLinkAssetToNode = (asset: ArgAsset, nodeId: string) => {
    const target = nodes.find((n) => n.id === nodeId);
    if (!target) return;
    const updated: ArgNode = { ...target };
    if (asset.kind === 'image') updated.imageUrl = asset.url;
    if (asset.kind === 'audio') updated.audio = asset.url;
    if (asset.kind === 'video') updated.videoUrl = asset.url;
    handleUpsertNode(updated);
    handleUpsertAsset({ ...asset, linkedNodeId: nodeId });
    pushNotification('Asset Attached', `Linked ${asset.name} to ${target.title}.`, 'success');
  };

  const handleUpdateMiniGame = (game: MiniGameChallenge) => {
    setMinigames((prev) => prev.map((g) => (g.id === game.id ? game : g)));
    sendMessage('minigame:upsert', game);
  };

  const handleUpsertCanned = (tmpl: CannedResponseTemplate) => {
    setCannedResponses((prev) => {
      const idx = prev.findIndex((c) => c.id === tmpl.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = tmpl;
        return copy;
      }
      return [tmpl, ...prev];
    });
    sendMessage('canned:upsert', tmpl);
  };

  const handleJumpToNode = (nodeId: string) => {
    setSection('blueprint');
    setBlueprintSubView('graph');
    setSelectedNodeId(nodeId);
  };

  const handleToggleDesktopPush = async () => {
    if (typeof Notification === 'undefined') {
      pushNotification('Push Unsupported', 'This browser does not support Notifications.', 'warning');
      return;
    }
    if (!desktopPushEnabled) {
      const perm = await Notification.requestPermission();
      if (perm === 'granted') {
        setDesktopPushEnabled(true);
        pushNotification('Desktop Push Enabled', 'Real-time team alerts will appear on desktop.', 'success');
      } else {
        pushNotification('Permission Denied', 'Notification permission was not granted.', 'warning');
      }
    } else {
      setDesktopPushEnabled(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="flex h-screen w-full flex-col overflow-hidden bg-[#0B1220] text-slate-100">
      {/* Top Bar Contract: 3 Clean Zones separated by gap-8 */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-[#2D3B52] bg-[#161F30] px-6">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => setSection('blueprint')}
          className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          ARG Blueprint Ops
        </button>

        {/* Zone 2: Concise Single-Line Nav Links */}
        <nav className="flex items-center gap-6 overflow-x-auto text-sm font-medium">
          {(
            [
              { id: 'blueprint', label: 'Blueprint' },
              { id: 'timeline', label: 'Timeline' },
              { id: 'comms', label: 'Social & Mail' },
              { id: 'assets', label: 'Assets' },
              { id: 'minigames', label: 'Mini-Games' },
              { id: 'archives', label: 'Archives' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`whitespace-nowrap shrink-0 border-b-2 py-4 text-xs font-semibold transition-colors ${
                section === item.id
                  ? 'border-[#00E5FF] text-[#00E5FF]'
                  : 'border-transparent text-slate-400 hover:text-slate-100'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Primary Action & Live Team Drawer Trigger */}
        <div className="flex items-center gap-3 shrink-0">
          {workspaceAuthReady && workspaceUser ? (
            <button
              type="button"
              onClick={() => void handleGoogleLogout()}
              title={`Signed in as ${workspaceUser.email}`}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 text-xs text-slate-300 hover:text-white"
            >
              <span className="max-w-[120px] truncate font-mono">{workspaceUser.email}</span>
              <LogOut className="h-3.5 w-3.5 text-slate-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleGoogleSignIn()}
              className="whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#00E5FF]"
            >
              Sign in with Google
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDrawerOpen(true);
              setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
            }}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 rounded-md bg-[#00E5FF] px-3.5 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
          >
            <Bell className="h-3.5 w-3.5" />
            <span>Team &amp; Alerts</span>
            {unreadCount > 0 && (
              <span className="font-mono tabular-nums">({unreadCount})</span>
            )}
          </button>
        </div>
      </header>

      {/* Secondary Mode Switcher when inside Blueprint Section */}
      {section === 'blueprint' && (
        <div className="flex items-center justify-between border-b border-[#2D3B52] bg-[#0B1220] px-6 py-2">
          <div className="flex items-center gap-1 rounded-lg bg-[#161F30] p-1 border border-[#2D3B52]">
            {(
              [
                { id: 'graph', label: 'Node Graph Editor' },
                { id: 'matrix', label: 'Channel Matrix' },
                { id: 'simulator', label: 'Hive Simulator' },
              ] as const
            ).map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setBlueprintSubView(sub.id)}
                className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  blueprintSubView === sub.id
                    ? 'bg-[#1E293B] text-[#00E5FF]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? 'bg-[#10B981]' : 'bg-slate-500'
                }`}
              />
              {connected ? `Live Room: ${roomId}` : 'Connecting...'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{presence.length} online</span>
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {section === 'blueprint' && blueprintSubView === 'graph' && (
          <NodeGraphView
            templateId={templateId}
            nodes={nodes}
            assets={assets}
            selectedNodeId={selectedNodeId}
            onSelectNode={setSelectedNodeId}
            onLoadTemplate={handleLoadTemplate}
            onUpsertNode={handleUpsertNode}
            onDeleteNode={handleDeleteNode}
            onReplaceAllNodes={handleReplaceAllNodes}
            onNotify={pushNotification}
            onOpenMiniGame={(kind) => {
              setActiveMiniGame(kind);
              setSection('minigames');
            }}
          />
        )}

        {section === 'blueprint' && blueprintSubView === 'matrix' && (
          <ChannelMatrixView nodes={nodes} onJumpToNode={handleJumpToNode} />
        )}

        {section === 'blueprint' && blueprintSubView === 'simulator' && (
          <HiveSimulatorView
            nodes={nodes}
            communitySize={communitySize}
            intelligence={intelligence}
            timeLocks={timeLocks}
            onChangeSize={setCommunitySize}
            onChangeIntelligence={setIntelligence}
            onChangeTimeLocks={setTimeLocks}
          />
        )}

        {section === 'timeline' && (
          <TimelineView
            nodes={nodes}
            timeline={timeline}
            presence={presence}
            communitySize={communitySize}
            intelligence={intelligence}
            timeLocks={timeLocks}
            onUpsertTimeline={handleUpsertTimeline}
            onJumpToNode={handleJumpToNode}
            onPushAlert={pushNotification}
          />
        )}

        {section === 'comms' && (
          <SocialAndCommsView
            nodes={nodes}
            social={social}
            cannedResponses={cannedResponses}
            workspaceUser={workspaceUser}
            onGoogleSignIn={handleGoogleSignIn}
            onPostSocial={handlePostSocial}
            onUpsertCanned={handleUpsertCanned}
            onJumpToNode={handleJumpToNode}
            onPushAlert={pushNotification}
          />
        )}

        {section === 'assets' && (
          <AssetsAndConnectorsView
            nodes={nodes}
            assets={assets}
            workspaceUser={workspaceUser}
            onGoogleSignIn={handleGoogleSignIn}
            onUpsertAsset={handleUpsertAsset}
            onLinkAssetToNode={handleLinkAssetToNode}
            onPushAlert={pushNotification}
          />
        )}

        {section === 'minigames' && (
          <MiniGamesAndArchivesView
            initialSubTab="minigames"
            activeMiniGame={activeMiniGame}
            minigames={minigames}
            onSelectMiniGameKind={setActiveMiniGame}
            onUpdateMiniGame={handleUpdateMiniGame}
            onLoadTemplate={handleLoadTemplate}
            onPushAlert={pushNotification}
          />
        )}

        {section === 'archives' && (
          <MiniGamesAndArchivesView
            initialSubTab="archives"
            activeMiniGame={activeMiniGame}
            minigames={minigames}
            onSelectMiniGameKind={setActiveMiniGame}
            onUpdateMiniGame={handleUpdateMiniGame}
            onLoadTemplate={handleLoadTemplate}
            onPushAlert={pushNotification}
          />
        )}
      </main>

      {/* Real-Time Team Presence & Push Notification Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <div className="flex h-full w-full max-w-md flex-col border-l border-[#2D3B52] bg-[#161F30] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2D3B52] px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Radio className="h-4 w-4 text-[#00E5FF]" />
                Distributed Team &amp; Push Notifications
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* Team Room Controls */}
              <div className="space-y-3 border-b border-[#2D3B52] pb-5">
                <div className="text-xs font-semibold text-slate-200">
                  Team Channel &amp; Operator Identity
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Room ID</label>
                    <input
                      type="text"
                      value={roomId}
                      onChange={(e) => setRoomId(e.target.value.trim() || 'arg-alpha')}
                      className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 font-mono text-xs text-slate-100 outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">Operator Name</label>
                    <input
                      type="text"
                      value={operatorName}
                      onChange={(e) => setOperatorName(e.target.value)}
                      className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 text-xs text-slate-100 outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs text-slate-300">Browser Desktop Push Alerts</span>
                  <button
                    type="button"
                    onClick={() => void handleToggleDesktopPush()}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium ${
                      desktopPushEnabled
                        ? 'bg-[#10B981] text-[#052E16]'
                        : 'border border-[#2D3B52] bg-[#0B1220] text-slate-200'
                    }`}
                  >
                    {desktopPushEnabled && <Check className="h-3.5 w-3.5" />}
                    {desktopPushEnabled ? 'Enabled' : 'Enable Desktop Push'}
                  </button>
                </div>
              </div>

              {/* Active Presence List */}
              <div className="space-y-2 border-b border-[#2D3B52] pb-5">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                  <Users className="h-3.5 w-3.5 text-[#00E5FF]" />
                  Connected Operators ({presence.length})
                </div>
                <div className="space-y-2">
                  {presence.map((member) => (
                    <div
                      key={member.clientId}
                      className="flex items-center justify-between rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-100">{member.name}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {member.activeTab}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Push Notification History */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-200">
                    Real-Time Alert Stream
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      pushNotification(
                        'Team Ping',
                        `${operatorName} requested eyes on ${
                          selectedNodeId || 'active campaign flow'
                        }.`,
                        'info'
                      )
                    }
                    className="text-xs font-medium text-[#00E5FF] hover:underline"
                  >
                    Send Test Push
                  </button>
                </div>

                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No push notifications received in this session yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        className="rounded-lg border border-[#2D3B52] bg-[#0B1220] p-3 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100">{n.title}</span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {n.timestamp}
                          </span>
                        </div>
                        <p className="mt-1 leading-relaxed text-slate-300">{n.message}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Non-intrusive Toast Stack */}
      <div className="pointer-events-none fixed right-5 bottom-5 z-40 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto w-80 rounded-lg border border-[#2D3B52] bg-[#161F30] p-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between text-xs">
              <span
                className={`font-semibold ${
                  t.severity === 'success'
                    ? 'text-[#10B981]'
                    : t.severity === 'warning'
                    ? 'text-[#F59E0B]'
                    : t.severity === 'alert'
                    ? 'text-red-400'
                    : 'text-[#00E5FF]'
                }`}
              >
                {t.title}
              </span>
              <span className="font-mono text-[10px] text-slate-400">{t.timestamp}</span>
            </div>
            <p className="mt-1 text-xs leading-snug text-slate-200">{t.message}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
