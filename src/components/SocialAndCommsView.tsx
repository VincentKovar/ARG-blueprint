import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Clock,
  Filter,
  Inbox,
  Mail,
  Pin,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  createGmailFilter,
  deleteGmailFilter,
  getGmailVacationSettings,
  getWorkspaceAccessToken,
  listGmailFilters,
  listGmailMessages,
  sendGmailMessage,
  updateGmailVacationSettings,
  type GmailFilterItem,
  type GmailMessageSummary,
  type GmailVacationSettings,
} from '../services/googleWorkspace';
import type {
  ArgNode,
  CannedResponseTemplate,
  ScheduledReplyJob,
  SocialDispatch,
} from '../types/arg';
import { ConfirmDialog } from './ConfirmDialog';

interface SocialAndCommsViewProps {
  nodes: ArgNode[];
  social: SocialDispatch[];
  cannedResponses: CannedResponseTemplate[];
  workspaceUser: User | null;
  onGoogleSignIn: () => Promise<void>;
  onPostSocial: (post: SocialDispatch) => void;
  onUpsertCanned: (tmpl: CannedResponseTemplate) => void;
  onJumpToNode: (nodeId: string) => void;
  onPushAlert: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'alert') => void;
}

export const SocialAndCommsView: React.FC<SocialAndCommsViewProps> = ({
  nodes,
  social,
  cannedResponses,
  workspaceUser,
  onGoogleSignIn,
  onPostSocial,
  onUpsertCanned,
  onJumpToNode,
  onPushAlert,
}) => {
  const [subTab, setSubTab] = useState<'social' | 'gmail'>('social');

  // Social Feed State
  const [platformFilter, setPlatformFilter] = useState<string>('All');
  const [dispatchPlatform, setDispatchPlatform] = useState<SocialDispatch['platform']>('Discord');
  const [dispatchAuthor, setDispatchAuthor] = useState('Puppetmaster Desk');
  const [dispatchHandle, setDispatchHandle] = useState('#live-ops');
  const [dispatchContent, setDispatchContent] = useState('');
  const [dispatchNodeId, setDispatchNodeId] = useState('');
  const [pushWithPost, setPushWithPost] = useState(true);

  // Gmail State
  const [gmailQuery, setGmailQuery] = useState('');
  const [messages, setMessages] = useState<GmailMessageSummary[]>([]);
  const [filters, setFilters] = useState<GmailFilterItem[]>([]);
  const [vacation, setVacation] = useState<GmailVacationSettings>({
    enableAutoReply: false,
    responseSubject: 'Automated Clue Response [ARG Dispatch]',
    responseBodyPlainText:
      'Your transmission was received. Watch the 323 frequency for the next drop.',
  });
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);

  // Canned Response Form
  const [editingCanned, setEditingCanned] = useState<CannedResponseTemplate | null>(null);
  const [draftAiLoading, setDraftAiLoading] = useState(false);

  // Filter Creation Form
  const [newFilterQuery, setNewFilterQuery] = useState('subject:(Jeanine OR 323)');
  const [newFilterMarkRead, setNewFilterMarkRead] = useState(false);
  const [newFilterStar, setNewFilterStar] = useState(true);

  // Direct Send / Scheduled Cooldown Queue
  const [sendTo, setSendTo] = useState('');
  const [sendSubject, setSendSubject] = useState('');
  const [sendBody, setSendBody] = useState('');
  const [scheduleDelayMin, setScheduleDelayMin] = useState(0);
  const [scheduledJobs, setScheduledJobs] = useState<ScheduledReplyJob[]>([]);

  // Confirmation modal for mutating Gmail actions
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    variant?: 'default' | 'danger';
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const hasToken = Boolean(getWorkspaceAccessToken());

  const loadGmailWorkspaceData = async () => {
    if (!getWorkspaceAccessToken()) return;
    setLoadingGmail(true);
    setGmailError(null);
    try {
      const [msgs, flts, vac] = await Promise.all([
        listGmailMessages(gmailQuery),
        listGmailFilters(),
        getGmailVacationSettings(),
      ]);
      setMessages(msgs);
      setFilters(flts);
      setVacation({
        enableAutoReply: Boolean(vac.enableAutoReply),
        responseSubject: vac.responseSubject || 'Automated Clue Response',
        responseBodyPlainText: vac.responseBodyPlainText || '',
        startTime: vac.startTime,
        endTime: vac.endTime,
      });
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Failed to load Gmail workspace data.');
    } finally {
      setLoadingGmail(false);
    }
  };

  useEffect(() => {
    if (subTab === 'gmail' && hasToken) {
      void loadGmailWorkspaceData();
    }
  }, [subTab, hasToken]);

  const handlePublishSocial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchContent.trim()) return;
    const post: SocialDispatch = {
      id: `soc_${Date.now()}`,
      author: dispatchAuthor.trim() || 'Puppetmaster',
      handle: dispatchHandle.trim() || '@ops',
      platform: dispatchPlatform,
      content: dispatchContent.trim(),
      linkedNodeId: dispatchNodeId || undefined,
      engagementCount: 1,
      pinned: false,
      timestamp: 'Just now',
    };
    onPostSocial(post);
    if (pushWithPost) {
      onPushAlert(
        `Social Dispatch (${dispatchPlatform})`,
        post.content.slice(0, 120),
        'info'
      );
    }
    setDispatchContent('');
  };

  const handleDraftCannedWithGemini = async () => {
    if (!editingCanned) return;
    setDraftAiLoading(true);
    try {
      const res = await fetch('/api/gemini/clue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'canned_email',
          prompt: `Write an in-universe ARG canned email auto-response named "${editingCanned.name}" triggered by keywords "${editingCanned.triggerKeywords}". Include {{player_email}} and {{clue_code}} placeholders.`,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Generation failed');
      if (data.text) {
        setEditingCanned({ ...editingCanned, body: data.text });
      }
    } catch (err) {
      onPushAlert(
        'Draft Generation Failed',
        err instanceof Error ? err.message : 'Could not draft email response.',
        'warning'
      );
    } finally {
      setDraftAiLoading(false);
    }
  };

  const applyCannedToComposer = (tmpl: CannedResponseTemplate, recipientEmail = '') => {
    const code = `ARG-${Math.floor(1000 + Math.random() * 9000)}`;
    const resolvedBody = tmpl.body
      .replace(/\{\{player_email\}\}/g, recipientEmail || 'agent@cloudmakers.org')
      .replace(/\{\{clue_code\}\}/g, code);
    setSendTo(recipientEmail);
    setSendSubject(tmpl.subject);
    setSendBody(resolvedBody);
    setScheduleDelayMin(tmpl.delayMinutes);
  };

  const runConfirmed = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      onPushAlert(
        'Gmail Operation Error',
        err instanceof Error ? err.message : 'Operation failed.',
        'alert'
      );
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleRequestSendEmail = () => {
    if (!sendTo.trim() || !sendSubject.trim() || !sendBody.trim()) {
      onPushAlert('Missing Fields', 'Recipient, subject, and message body are required.', 'warning');
      return;
    }

    if (scheduleDelayMin > 0) {
      const targetTime = new Date(Date.now() + scheduleDelayMin * 60000);
      const job: ScheduledReplyJob = {
        id: `job_${Date.now()}`,
        recipient: sendTo.trim(),
        subject: sendSubject.trim(),
        body: sendBody.trim(),
        templateName: 'Scheduled Cooldown Dispatch',
        scheduledFor: targetTime.toLocaleTimeString(),
        status: 'scheduled',
      };
      setScheduledJobs((prev) => [job, ...prev]);
      onPushAlert(
        'Cooldown Reply Scheduled',
        `Queued reply to ${job.recipient} for ${job.scheduledFor} (${scheduleDelayMin}m delay).`,
        'info'
      );
      return;
    }

    setConfirmState({
      open: true,
      title: 'Send Gmail Auto-Response?',
      description: `Send email "${sendSubject}" to ${sendTo} from your connected Gmail account?`,
      action: async () => {
        await sendGmailMessage(sendTo.trim(), sendSubject.trim(), sendBody.trim());
        onPushAlert('Email Sent', `Dispatched "${sendSubject}" to ${sendTo}.`, 'success');
      },
    });
  };

  const handleRequestCreateFilter = () => {
    if (!newFilterQuery.trim()) return;
    setConfirmState({
      open: true,
      title: 'Create Gmail Filter?',
      description: `Create a live Gmail filter matching "${newFilterQuery}" (${
        newFilterStar ? 'Star match' : 'No star'
      }${newFilterMarkRead ? ', Mark read' : ''})?`,
      action: async () => {
        await createGmailFilter(newFilterQuery.trim(), newFilterMarkRead, newFilterStar);
        await loadGmailWorkspaceData();
        onPushAlert('Gmail Filter Created', `Filter "${newFilterQuery}" is now active.`, 'success');
      },
    });
  };

  const handleRequestDeleteFilter = (filterId: string) => {
    setConfirmState({
      open: true,
      title: 'Delete Gmail Filter?',
      description: `Permanently delete Gmail filter ${filterId}? Incoming player emails will no longer match this rule.`,
      variant: 'danger',
      action: async () => {
        await deleteGmailFilter(filterId);
        await loadGmailWorkspaceData();
        onPushAlert('Gmail Filter Deleted', `Removed filter ${filterId}.`, 'info');
      },
    });
  };

  const handleRequestSaveAutoResponder = () => {
    setConfirmState({
      open: true,
      title: 'Update Gmail Auto-Responder Schedule?',
      description: `${
        vacation.enableAutoReply ? 'Enable' : 'Disable'
      } the Gmail automated vacation responder with subject "${vacation.responseSubject}"?`,
      action: async () => {
        await updateGmailVacationSettings(vacation);
        onPushAlert(
          'Gmail Auto-Responder Updated',
          vacation.enableAutoReply
            ? 'Automated responder is now active.'
            : 'Automated responder has been paused.',
          'success'
        );
      },
    });
  };

  const filteredPosts =
    platformFilter === 'All'
      ? social
      : social.filter((s) => s.platform === platformFilter);

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Social Engagement &amp; Gmail Auto-Responders
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Coordinate multi-platform player dispatches, real-time push broadcasts, and automated
              Gmail filters &amp; canned replies.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[#161F30] p-1 border border-[#2D3B52]">
            <button
              type="button"
              onClick={() => setSubTab('social')}
              className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                subTab === 'social'
                  ? 'bg-[#00E5FF] text-[#09111E]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Social Dashboard
            </button>
            <button
              type="button"
              onClick={() => setSubTab('gmail')}
              className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                subTab === 'gmail'
                  ? 'bg-[#00E5FF] text-[#09111E]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              Gmail Auto-Responders &amp; Filters
            </button>
          </div>
        </div>

        {subTab === 'social' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Dispatch Composer */}
            <form
              onSubmit={handlePublishSocial}
              className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <BellRing className="h-4 w-4 text-[#00E5FF]" />
                Compose Team / Social Dispatch
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Platform</label>
                  <select
                    value={dispatchPlatform}
                    onChange={(e) =>
                      setDispatchPlatform(e.target.value as SocialDispatch['platform'])
                    }
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-2 text-xs text-slate-100 outline-none"
                  >
                    <option value="Discord">Discord</option>
                    <option value="Reddit">Reddit</option>
                    <option value="Bluesky">Bluesky</option>
                    <option value="X">X</option>
                    <option value="Puppetmaster">Puppetmaster</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Link Clue Node</label>
                  <select
                    value={dispatchNodeId}
                    onChange={(e) => setDispatchNodeId(e.target.value)}
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-2 text-xs text-slate-100 outline-none"
                  >
                    <option value="">None</option>
                    {nodes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.id} · {n.title.slice(0, 16)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Persona / Author</label>
                  <input
                    type="text"
                    value={dispatchAuthor}
                    onChange={(e) => setDispatchAuthor(e.target.value)}
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs text-slate-400">Channel / Handle</label>
                  <input
                    type="text"
                    value={dispatchHandle}
                    onChange={(e) => setDispatchHandle(e.target.value)}
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-slate-400">Dispatch Message</label>
                <textarea
                  rows={4}
                  required
                  value={dispatchContent}
                  onChange={(e) => setDispatchContent(e.target.value)}
                  placeholder="Broadcast sighting report, trailhead drop, or puzzle hint..."
                  className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={pushWithPost}
                  onChange={(e) => setPushWithPost(e.target.checked)}
                  className="accent-[#00E5FF]"
                />
                <span>Send real-time push notification to connected team</span>
              </label>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
              >
                <Send className="h-3.5 w-3.5" />
                Publish &amp; Sync Dispatch
              </button>
            </form>

            {/* Social Feed */}
            <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2D3B52] pb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Live Community &amp; Puppetmaster Feed
                </h3>
                <div className="flex items-center gap-1 rounded-lg bg-[#0B1220] p-1">
                  {['All', 'Discord', 'Reddit', 'Bluesky', 'Puppetmaster'].map((pf) => (
                    <button
                      key={pf}
                      type="button"
                      onClick={() => setPlatformFilter(pf)}
                      className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                        platformFilter === pf
                          ? 'bg-[#1E293B] text-[#00E5FF]'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {pf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="divide-y divide-[#2D3B52]">
                {filteredPosts.map((post) => (
                  <div key={post.id} className="py-4 first:pt-1 last:pb-1">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-slate-100">{post.author}</span>
                        <span className="text-slate-400">{post.handle}</span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-[#00E5FF]">{post.platform}</span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-400">{post.timestamp}</span>
                      </div>
                      {post.pinned && <Pin className="h-3.5 w-3.5 text-[#F59E0B]" />}
                    </div>

                    <p className="mt-2 text-sm leading-relaxed text-slate-200">{post.content}</p>

                    <div className="mt-2.5 flex items-center gap-4 text-xs text-slate-400">
                      <span className="font-mono tabular-nums">
                        {post.engagementCount} interactions
                      </span>
                      {post.linkedNodeId && (
                        <button
                          type="button"
                          onClick={() => onJumpToNode(post.linkedNodeId!)}
                          className="font-mono text-[#00E5FF] hover:underline"
                        >
                          Open {post.linkedNodeId}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* GMAIL AUTO-RESPONDERS & FILTERS */
          <div className="space-y-6">
            {!hasToken ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-[#2D3B52] bg-[#161F30] p-10 text-center">
                <Mail className="h-8 w-8 text-[#00E5FF]" />
                <h3 className="mt-3 text-base font-semibold text-slate-100">
                  Connect Google Workspace to Manage Gmail Auto-Responders
                </h3>
                <p className="mt-1 max-w-lg text-sm text-slate-400">
                  Sign in with Google to inspect incoming player messages, configure live Gmail
                  filters, schedule automated vacation/clue responders, and dispatch canned replies.
                </p>
                <button
                  type="button"
                  onClick={() => void onGoogleSignIn()}
                  className="mt-5 flex items-center gap-3 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-xs hover:bg-slate-100"
                >
                  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>Sign in with Google</span>
                </button>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2D3B52] bg-[#161F30] px-5 py-3">
                  <div className="text-xs text-slate-300">
                    Connected Gmail account:{' '}
                    <span className="font-mono font-semibold text-[#10B981]">
                      {workspaceUser?.email}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadGmailWorkspaceData()}
                    disabled={loadingGmail}
                    className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingGmail ? 'animate-spin' : ''}`} />
                    Refresh Gmail
                  </button>
                </div>

                {gmailError && (
                  <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                    {gmailError}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  {/* Player Inbox + Send / Schedule Canned Reply */}
                  <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <Inbox className="h-4 w-4 text-[#00E5FF]" />
                        Player Inbox Monitor
                      </span>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={gmailQuery}
                          onChange={(e) => setGmailQuery(e.target.value)}
                          placeholder="Filter query (e.g. Jeanine)..."
                          className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1 text-xs text-slate-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void loadGmailWorkspaceData()}
                          className="rounded-md border border-[#2D3B52] bg-[#1E293B] px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                        >
                          Search
                        </button>
                      </div>
                    </div>

                    <div className="max-h-72 divide-y divide-[#2D3B52] overflow-y-auto">
                      {messages.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500">
                          No messages matched your current Gmail query.
                        </div>
                      ) : (
                        messages.map((msg) => (
                          <div key={msg.id} className="py-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-xs font-semibold text-slate-100">
                                {msg.subject}
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  const matchEmail = msg.from.match(/<([^>]+)>/)?.[1] || msg.from;
                                  const matchedTemplate = cannedResponses.find((c) => c.active);
                                  if (matchedTemplate) {
                                    applyCannedToComposer(matchedTemplate, matchEmail);
                                  } else {
                                    setSendTo(matchEmail);
                                    setSendSubject(`RE: ${msg.subject}`);
                                  }
                                }}
                                className="whitespace-nowrap shrink-0 text-xs font-medium text-[#00E5FF] hover:underline"
                              >
                                Load Reply
                              </button>
                            </div>
                            <div className="mt-0.5 truncate text-[11px] text-slate-400">
                              {msg.from}
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs text-slate-300">{msg.snippet}</p>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Composer / Cooldown Scheduler */}
                    <div className="space-y-3 border-t border-[#2D3B52] pt-4">
                      <div className="text-xs font-semibold text-slate-200">
                        Dispatch or Schedule Canned Reply
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <input
                          type="email"
                          value={sendTo}
                          onChange={(e) => setSendTo(e.target.value)}
                          placeholder="Player email..."
                          className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                        />
                        <div className="flex items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-slate-400" />
                          <input
                            type="number"
                            min={0}
                            max={1440}
                            value={scheduleDelayMin}
                            onChange={(e) => setScheduleDelayMin(Number(e.target.value))}
                            className="w-20 rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-2 font-mono text-xs text-slate-100 outline-none"
                          />
                          <span className="text-xs text-slate-400">min cooldown</span>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={sendSubject}
                        onChange={(e) => setSendSubject(e.target.value)}
                        placeholder="Email subject..."
                        className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                      />
                      <textarea
                        rows={4}
                        value={sendBody}
                        onChange={(e) => setSendBody(e.target.value)}
                        placeholder="Canned response body..."
                        className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-400">
                          {scheduleDelayMin > 0
                            ? `Schedules cooldown queue (+${scheduleDelayMin}m)`
                            : 'Prompts confirmation before sending via Gmail'}
                        </span>
                        <button
                          type="button"
                          onClick={handleRequestSendEmail}
                          className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                        >
                          <Send className="h-3.5 w-3.5" />
                          {scheduleDelayMin > 0 ? 'Queue Scheduled Reply' : 'Send via Gmail'}
                        </button>
                      </div>
                    </div>

                    {scheduledJobs.length > 0 && (
                      <div className="space-y-2 border-t border-[#2D3B52] pt-3">
                        <div className="text-xs font-semibold text-slate-300">
                          Scheduled Cooldown Queue ({scheduledJobs.length})
                        </div>
                        {scheduledJobs.map((job) => (
                          <div
                            key={job.id}
                            className="flex items-center justify-between rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs"
                          >
                            <div className="truncate">
                              <span className="font-medium text-slate-100">{job.recipient}</span>
                              <span className="mx-1.5 text-slate-500">·</span>
                              <span className="font-mono text-[#F59E0B]">{job.scheduledFor}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSendTo(job.recipient);
                                setSendSubject(job.subject);
                                setSendBody(job.body);
                                setScheduleDelayMin(0);
                              }}
                              className="whitespace-nowrap text-[#00E5FF] hover:underline"
                            >
                              Send Now
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Gmail Filters & Automated Responder Schedule */}
                  <div className="space-y-6">
                    {/* Vacation / Automated Responder */}
                    <div className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-slate-100">
                          Automated Gmail Responder Schedule
                        </span>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                          <input
                            type="checkbox"
                            checked={vacation.enableAutoReply}
                            onChange={(e) =>
                              setVacation({ ...vacation, enableAutoReply: e.target.checked })
                            }
                            className="accent-[#10B981]"
                          />
                          <span>{vacation.enableAutoReply ? 'Active' : 'Paused'}</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        value={vacation.responseSubject || ''}
                        onChange={(e) =>
                          setVacation({ ...vacation, responseSubject: e.target.value })
                        }
                        placeholder="Auto-responder subject..."
                        className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                      />
                      <textarea
                        rows={3}
                        value={vacation.responseBodyPlainText || ''}
                        onChange={(e) =>
                          setVacation({ ...vacation, responseBodyPlainText: e.target.value })
                        }
                        placeholder="Automated reply text..."
                        className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                      />
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleRequestSaveAutoResponder}
                          className="whitespace-nowrap rounded-md bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#052E16] hover:bg-[#34D399]"
                        >
                          Save Gmail Auto-Responder
                        </button>
                      </div>
                    </div>

                    {/* Gmail Filters */}
                    <div className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                        <Filter className="h-4 w-4 text-[#F59E0B]" />
                        Gmail Routing Filters
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={newFilterQuery}
                          onChange={(e) => setNewFilterQuery(e.target.value)}
                          placeholder="Match query (e.g. subject:323)"
                          className="flex-1 rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none"
                        />
                        <label className="flex items-center gap-1 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={newFilterStar}
                            onChange={(e) => setNewFilterStar(e.target.checked)}
                            className="accent-[#00E5FF]"
                          />
                          Star
                        </label>
                        <label className="flex items-center gap-1 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={newFilterMarkRead}
                            onChange={(e) => setNewFilterMarkRead(e.target.checked)}
                            className="accent-[#00E5FF]"
                          />
                          Mark Read
                        </label>
                        <button
                          type="button"
                          onClick={handleRequestCreateFilter}
                          className="whitespace-nowrap rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-700"
                        >
                          Add Filter
                        </button>
                      </div>

                      <div className="max-h-48 divide-y divide-[#2D3B52] overflow-y-auto">
                        {filters.length === 0 ? (
                          <div className="py-4 text-center text-xs text-slate-500">
                            No Gmail filters configured on this account.
                          </div>
                        ) : (
                          filters.map((flt) => (
                            <div
                              key={flt.id}
                              className="flex items-center justify-between gap-2 py-2.5 text-xs"
                            >
                              <div className="truncate font-mono text-slate-300">
                                {flt.criteria?.query ||
                                  flt.criteria?.from ||
                                  flt.criteria?.subject ||
                                  flt.id}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRequestDeleteFilter(flt.id)}
                                className="rounded p-1 text-slate-400 hover:bg-red-500/10 hover:text-red-400"
                                aria-label={`Delete filter ${flt.id}`}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Canned Responses Library (Always accessible for team planning) */}
            <div className="rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#2D3B52] pb-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-100">
                    Canned Auto-Response Templates
                  </h3>
                  <p className="text-xs text-slate-400">
                    Synced across distributed team members with keyword triggers and cooldown delays.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setEditingCanned({
                      id: `cr_${Date.now().toString().slice(-4)}`,
                      name: 'New Clue Auto-Responder',
                      triggerKeywords: 'keyword, clue',
                      subject: 'RE: Transmission Received',
                      body: 'Agent {{player_email}}, coordinate {{clue_code}} is verified.',
                      delayMinutes: 5,
                      active: true,
                      sentCount: 0,
                    })
                  }
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-[#00E5FF] px-3 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Template
                </button>
              </div>

              {editingCanned && (
                <div className="my-4 space-y-3 rounded-lg border border-[#00E5FF]/40 bg-[#0B1220] p-4">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    <input
                      type="text"
                      value={editingCanned.name}
                      onChange={(e) =>
                        setEditingCanned({ ...editingCanned, name: e.target.value })
                      }
                      placeholder="Template Name"
                      className="rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-2 text-xs text-slate-100 outline-none"
                    />
                    <input
                      type="text"
                      value={editingCanned.triggerKeywords}
                      onChange={(e) =>
                        setEditingCanned({ ...editingCanned, triggerKeywords: e.target.value })
                      }
                      placeholder="Trigger keywords (comma-separated)"
                      className="rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-2 text-xs text-slate-100 outline-none"
                    />
                    <input
                      type="number"
                      min={0}
                      value={editingCanned.delayMinutes}
                      onChange={(e) =>
                        setEditingCanned({
                          ...editingCanned,
                          delayMinutes: Number(e.target.value),
                        })
                      }
                      placeholder="Delay (minutes)"
                      className="rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-2 font-mono text-xs text-slate-100 outline-none"
                    />
                  </div>
                  <input
                    type="text"
                    value={editingCanned.subject}
                    onChange={(e) =>
                      setEditingCanned({ ...editingCanned, subject: e.target.value })
                    }
                    placeholder="Subject line"
                    className="w-full rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-2 text-xs text-slate-100 outline-none"
                  />
                  <textarea
                    rows={4}
                    value={editingCanned.body}
                    onChange={(e) => setEditingCanned({ ...editingCanned, body: e.target.value })}
                    className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-2 text-xs text-slate-100 outline-none"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => void handleDraftCannedWithGemini()}
                      disabled={draftAiLoading}
                      className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-[#00E5FF] hover:bg-slate-700"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      {draftAiLoading ? 'Drafting...' : 'Draft In-Universe Reply'}
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingCanned(null)}
                        className="rounded-md border border-[#2D3B52] px-3 py-1.5 text-xs text-slate-300"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpsertCanned(editingCanned);
                          setEditingCanned(null);
                          onPushAlert(
                            'Canned Template Saved',
                            `Updated "${editingCanned.name}".`,
                            'success'
                          );
                        }}
                        className="rounded-md bg-[#00E5FF] px-4 py-1.5 text-xs font-semibold text-[#09111E]"
                      >
                        Save Template
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
                {cannedResponses.map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="flex flex-col justify-between rounded-lg border border-[#2D3B52] bg-[#0B1220] p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-100">{tmpl.name}</span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          {tmpl.delayMinutes}m delay
                        </span>
                      </div>
                      <div className="mt-1 text-[11px] text-[#00E5FF]">
                        Triggers: {tmpl.triggerKeywords}
                      </div>
                      <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-300">
                        {tmpl.body}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#2D3B52] pt-3 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditingCanned(tmpl)}
                        className="text-slate-300 hover:text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => applyCannedToComposer(tmpl)}
                        className="font-medium text-[#00E5FF] hover:underline"
                      >
                        Load into Composer
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {confirmState && (
        <ConfirmDialog
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          variant={confirmState.variant}
          busy={confirmBusy}
          onConfirm={() => void runConfirmed()}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
};
