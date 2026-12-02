import React, { useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Radio, Users } from 'lucide-react';
import { TYPE_COLORS } from '../data/templatesAndArchives';
import type {
  ArgNode,
  MilestoneStatus,
  TeamMemberPresence,
  TimelineEvent,
} from '../types/arg';
import { computeNodeDurations } from './MatrixAndSimulatorView';

interface TimelineViewProps {
  nodes: ArgNode[];
  timeline: TimelineEvent[];
  presence: TeamMemberPresence[];
  communitySize: number;
  intelligence: number;
  timeLocks: number;
  onUpsertTimeline: (item: TimelineEvent) => void;
  onJumpToNode: (nodeId: string) => void;
  onPushAlert: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'alert') => void;
}

const STATUS_STYLE: Record<MilestoneStatus, string> = {
  planned: 'text-slate-400',
  staged: 'text-[#F59E0B]',
  live: 'text-[#00E5FF]',
  solved: 'text-[#10B981]',
};

export const TimelineView: React.FC<TimelineViewProps> = ({
  nodes,
  timeline,
  presence,
  communitySize,
  intelligence,
  timeLocks,
  onUpsertTimeline,
  onJumpToNode,
  onPushAlert,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [newNodeId, setNewNodeId] = useState(nodes[0]?.id || '');
  const [newOwner, setNewOwner] = useState('Puzzle Team');
  const [newScheduledAt, setNewScheduledAt] = useState('2026-12-06 18:00 UTC');
  const [newNotes, setNewNotes] = useState('');

  const { timings, maxHours } = useMemo(
    () => computeNodeDurations(nodes, communitySize, intelligence, timeLocks),
    [nodes, communitySize, intelligence, timeLocks]
  );

  const sortedNodes = useMemo(
    () =>
      [...nodes].sort(
        (a, b) => (timings.get(a.id)?.startTime || 0) - (timings.get(b.id)?.startTime || 0)
      ),
    [nodes, timings]
  );

  const safeMax = Math.max(1, maxHours * 1.05);

  const handleAddMilestone = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const targetNode = nodes.find((n) => n.id === newNodeId);
    const item: TimelineEvent = {
      id: `tl_${Date.now().toString().slice(-5)}`,
      nodeId: newNodeId || 'unlinked',
      title: newTitle.trim(),
      channel: targetNode?.channel || 'Multi-Channel',
      owner: newOwner.trim() || 'Ops Team',
      status: 'planned',
      scheduledAt: newScheduledAt.trim() || 'TBD',
      updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      progressPct: 10,
      notes: newNotes.trim() || 'Scheduled in collaborative campaign tracker.',
    };
    onUpsertTimeline(item);
    onPushAlert('Timeline Milestone Added', `${item.title} assigned to ${item.owner}.`, 'info');
    setNewTitle('');
    setNewNotes('');
  };

  const handleStatusChange = (item: TimelineEvent, status: MilestoneStatus) => {
    const progressPct =
      status === 'solved' ? 100 : status === 'live' ? 75 : status === 'staged' ? 40 : 10;
    const updated: TimelineEvent = {
      ...item,
      status,
      progressPct,
      updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    };
    onUpsertTimeline(updated);
    if (status === 'live' || status === 'solved') {
      onPushAlert(
        `Milestone ${status === 'live' ? 'Went Live' : 'Solved'}`,
        `${item.title} (${item.channel}) marked ${status.toUpperCase()}.`,
        status === 'solved' ? 'success' : 'info'
      );
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl space-y-8">
        {/* Header & Live Team Presence */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Collaborative Campaign Timeline
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Track live narrative progression, assign distributed team leads, and compare against
              projected Gantt pacing.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Users className="h-4 w-4 text-[#00E5FF]" />
            <span>{presence.length} operator(s) synced</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {timeline.filter((t) => t.status === 'solved').length}/{timeline.length} solved
            </span>
          </div>
        </div>

        {/* Collaborative Live Milestone Tracker */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleAddMilestone}
            className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <CalendarClock className="h-4 w-4 text-[#00E5FF]" />
              Add Live Milestone
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Milestone Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Payphone Drop #3 Armed"
                className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">Linked Node</label>
                <select
                  value={newNodeId}
                  onChange={(e) => setNewNodeId(e.target.value)}
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-2 text-xs text-slate-100 outline-none"
                >
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.id} · {n.title.slice(0, 18)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">Team Owner</label>
                <input
                  type="text"
                  value={newOwner}
                  onChange={(e) => setNewOwner(e.target.value)}
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Target Drop Window</label>
              <input
                type="text"
                value={newScheduledAt}
                onChange={(e) => setNewScheduledAt(e.target.value)}
                className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Operational Notes</label>
              <textarea
                rows={2}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Coordination instructions..."
                className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
              />
            </div>
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add &amp; Sync Milestone
            </button>
          </form>

          <div className="space-y-3 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5 lg:col-span-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">Active Team Progress Log</h3>
              <span className="text-xs text-slate-400">Changes sync in real time</span>
            </div>

            <div className="divide-y divide-[#2D3B52]">
              {timeline.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No milestones tracked yet. Add the first beat on the left.
                </div>
              ) : (
                timeline.map((item) => (
                  <div key={item.id} className="py-3.5 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-100">{item.title}</span>
                          {item.nodeId && item.nodeId !== 'unlinked' && (
                            <button
                              type="button"
                              onClick={() => onJumpToNode(item.nodeId)}
                              className="font-mono text-xs text-[#00E5FF] hover:underline"
                            >
                              {item.nodeId}
                            </button>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          <span>{item.owner}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.channel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.scheduledAt}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span
                          className={`flex items-center gap-1 text-xs font-semibold capitalize ${
                            STATUS_STYLE[item.status]
                          }`}
                        >
                          {item.status === 'live' && <Radio className="h-3 w-3" />}
                          {item.status === 'solved' && <CheckCircle2 className="h-3 w-3" />}
                          {item.status}
                        </span>
                        <select
                          value={item.status}
                          onChange={(e) =>
                            handleStatusChange(item, e.target.value as MilestoneStatus)
                          }
                          aria-label={`Status for ${item.title}`}
                          className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1 text-xs text-slate-200 outline-none"
                        >
                          <option value="planned">Planned</option>
                          <option value="staged">Staged</option>
                          <option value="live">Live</option>
                          <option value="solved">Solved</option>
                        </select>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-300">{item.notes}</p>
                    <div className="mt-2.5 flex items-center gap-3">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={item.progressPct}
                        onChange={(e) =>
                          onUpsertTimeline({
                            ...item,
                            progressPct: Number(e.target.value),
                            updatedAt: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
                          })
                        }
                        className="h-1.5 flex-1 accent-[#00E5FF]"
                      />
                      <span className="w-10 text-right font-mono text-xs tabular-nums text-slate-300">
                        {item.progressPct}%
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Chronological Gantt Chart */}
        <div className="overflow-hidden rounded-xl border border-[#2D3B52] bg-[#161F30]">
          <div className="border-b border-[#2D3B52] px-5 py-3">
            <h3 className="text-sm font-semibold text-slate-100">
              Projected Chronological Narrative Gantt
            </h3>
          </div>

          <div className="flex border-b border-[#2D3B52] bg-[#0B1220] px-4 py-2.5 text-xs text-slate-400">
            <div className="w-1/4 shrink-0 pr-4 font-medium">Node / Beat</div>
            <div className="relative flex-1">
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => (
                <span
                  key={ratio}
                  className="absolute top-0 -translate-x-1/2 font-mono text-[11px] tabular-nums"
                  style={{ left: `${ratio * 100}%` }}
                >
                  Day {((safeMax * ratio) / 24).toFixed(1)}
                </span>
              ))}
              <div className="h-4" />
            </div>
          </div>

          <div className="divide-y divide-[#2D3B52]">
            {sortedNodes.map((node) => {
              const t = timings.get(node.id) || { startTime: 0, duration: 2 };
              const leftPct = (t.startTime / safeMax) * 100;
              const widthPct = Math.max(3, (t.duration / safeMax) * 100);
              const color = TYPE_COLORS[node.type];
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onJumpToNode(node.id)}
                  className="flex w-full items-center px-4 py-3 text-left transition-colors hover:bg-[#1E293B]"
                >
                  <div className="w-1/4 shrink-0 pr-4">
                    <div className="truncate text-xs font-semibold text-slate-100">
                      {node.title}
                    </div>
                    <div className="truncate text-[11px] text-slate-400">{node.channel}</div>
                  </div>
                  <div className="relative h-7 flex-1">
                    <div
                      className="absolute top-1 bottom-1 flex items-center rounded border px-2"
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        borderColor: color,
                        backgroundColor: `${color}22`,
                      }}
                    >
                      <span
                        className="truncate font-mono text-[11px] font-semibold tabular-nums"
                        style={{ color }}
                      >
                        {t.duration.toFixed(1)}h
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
