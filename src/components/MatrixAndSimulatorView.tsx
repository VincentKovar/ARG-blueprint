import React, { useMemo } from 'react';
import { Globe, KeyRound, MapPin, Newspaper, Phone } from 'lucide-react';
import { TYPE_COLORS } from '../data/templatesAndArchives';
import type { ArgNode, MatrixCategory } from '../types/arg';

interface MatrixViewProps {
  nodes: ArgNode[];
  onJumpToNode: (nodeId: string) => void;
}

const MATRIX_COLUMNS: Array<{
  id: MatrixCategory;
  name: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'web', name: 'Web / Social', Icon: Globe },
  { id: 'telephony', name: 'Telephony', Icon: Phone },
  { id: 'print', name: 'Print / Media', Icon: Newspaper },
  { id: 'physical', name: 'Physical Drop', Icon: MapPin },
  { id: 'cipher', name: 'Cipher / Code', Icon: KeyRound },
];

export const ChannelMatrixView: React.FC<MatrixViewProps> = ({ nodes, onJumpToNode }) => {
  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-slate-100">Transmedia Channel Matrix</h2>
          <p className="mt-1 text-sm text-slate-400">
            Cross-reference active clues and narrative drops across player delivery mediums.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
          {MATRIX_COLUMNS.map(({ id, name, Icon }) => {
            const colNodes = nodes.filter((n) => n.matrix === id);
            return (
              <div
                key={id}
                className="flex min-h-[460px] flex-col rounded-xl border border-[#2D3B52] bg-[#161F30]"
              >
                <div className="flex items-center justify-between border-b border-[#2D3B52] px-4 py-3">
                  <span className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                    <Icon className="h-4 w-4 text-[#00E5FF]" />
                    {name}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-400">
                    {colNodes.length}
                  </span>
                </div>

                <div className="flex-1 space-y-3 p-3">
                  {colNodes.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500">
                      No nodes in this channel
                    </div>
                  ) : (
                    colNodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => onJumpToNode(node.id)}
                        className="w-full rounded-lg border border-[#2D3B52] bg-[#0B1220] p-3 text-left transition-colors hover:border-[#00E5FF]"
                      >
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-mono">{node.id}</span>
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: TYPE_COLORS[node.type] }}
                          />
                        </div>
                        <div className="mt-1.5 text-xs font-semibold text-slate-100">
                          {node.title}
                        </div>
                        <div className="mt-1 truncate text-[11px] text-slate-400">
                          {node.channel}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

interface HiveSimulatorViewProps {
  nodes: ArgNode[];
  communitySize: number;
  intelligence: number;
  timeLocks: number;
  onChangeSize: (v: number) => void;
  onChangeIntelligence: (v: number) => void;
  onChangeTimeLocks: (v: number) => void;
}

export const computeNodeDurations = (
  nodes: ArgNode[],
  communitySize: number,
  intelligence: number,
  timeLocks: number
) => {
  const map = new Map<string, { duration: number; startTime: number }>();
  nodes.forEach((node) => {
    let base = 10;
    if (node.type === 'puzzle') base = 40;
    if (node.type === 'hive') base = 80;
    if (node.type === 'climax') base = 100;
    const sizeFactor = Math.max(1, Math.log10(Math.max(10, communitySize)));
    let hours = (base * (timeLocks / 20)) / (sizeFactor * (intelligence / 2));
    hours += node.id.charCodeAt(node.id.length - 1) % 5;
    map.set(node.id, { duration: Math.max(0.5, hours), startTime: 0 });
  });

  for (let i = 0; i < nodes.length; i++) {
    nodes.forEach((node) => {
      const curr = map.get(node.id);
      if (!curr) return;
      node.next.forEach((targetId) => {
        const target = map.get(targetId);
        if (target) {
          target.startTime = Math.max(target.startTime, curr.startTime + curr.duration);
        }
      });
    });
  }

  let maxTotal = 0;
  map.forEach((v) => {
    maxTotal = Math.max(maxTotal, v.startTime + v.duration);
  });

  return { timings: map, maxHours: maxTotal };
};

export const HiveSimulatorView: React.FC<HiveSimulatorViewProps> = ({
  nodes,
  communitySize,
  intelligence,
  timeLocks,
  onChangeSize,
  onChangeIntelligence,
  onChangeTimeLocks,
}) => {
  const { timings, maxHours } = useMemo(
    () => computeNodeDurations(nodes, communitySize, intelligence, timeLocks),
    [nodes, communitySize, intelligence, timeLocks]
  );

  const intelLabel =
    intelligence < 4 ? 'Chaotic' : intelligence > 7 ? 'Organized Hive' : 'Average';
  const locksLabel =
    timeLocks < 30 ? 'Bingeable' : timeLocks > 70 ? 'Drip-Fed' : 'Balanced';

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-slate-100">Community Hive Simulator</h2>
          <p className="mt-1 text-sm text-slate-400">
            Forecast solve velocity based on player count, collective coordination, and time-gate
            throttling.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-6 rounded-xl border border-[#2D3B52] bg-[#161F30] p-6">
            <div>
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-300">Community Size</span>
                <span className="font-mono tabular-nums text-[#00E5FF]">
                  {communitySize.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={100000}
                value={communitySize}
                onChange={(e) => onChangeSize(Number(e.target.value))}
                className="mt-2 w-full accent-[#00E5FF]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-300">Collaboration Factor</span>
                <span className="font-mono text-[#F59E0B]">{intelLabel}</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={intelligence}
                onChange={(e) => onChangeIntelligence(Number(e.target.value))}
                className="mt-2 w-full accent-[#F59E0B]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-medium">
                <span className="text-slate-300">Cooldown &amp; Time Locks</span>
                <span className="font-mono text-[#10B981]">{locksLabel}</span>
              </div>
              <input
                type="range"
                min={1}
                max={100}
                value={timeLocks}
                onChange={(e) => onChangeTimeLocks(Number(e.target.value))}
                className="mt-2 w-full accent-[#10B981]"
              />
            </div>

            <div className="mt-auto border-t border-[#2D3B52] pt-4">
              <div className="text-xs text-slate-400">Estimated Campaign Duration</div>
              <div className="mt-1 font-mono text-3xl font-semibold tabular-nums text-slate-100">
                {(maxHours / 24).toFixed(1)} Days
              </div>
            </div>
          </div>

          <div className="flex flex-col rounded-xl border border-[#2D3B52] bg-[#161F30] p-6 lg:col-span-2">
            <h3 className="text-sm font-semibold text-slate-100">Node Resolution Velocity</h3>
            <p className="mt-1 text-xs text-slate-400">
              Projected hours required for the community hive to clear each node
            </p>

            <div className="mt-6 flex h-72 items-end gap-3 border-b border-l border-[#2D3B52] px-4 pt-8">
              {nodes.length === 0 ? (
                <div className="flex h-full w-full items-center justify-center text-sm text-slate-500">
                  No nodes available to simulate.
                </div>
              ) : (
                nodes.map((node) => {
                  const dur = timings.get(node.id)?.duration || 1;
                  const pct = Math.min(100, Math.max(8, (dur / 72) * 100));
                  return (
                    <div
                      key={node.id}
                      title={`${node.title}: ${dur.toFixed(1)}h`}
                      className="flex flex-1 flex-col items-center justify-end"
                      style={{ height: '100%' }}
                    >
                      <span className="mb-1.5 font-mono text-[11px] tabular-nums text-slate-300">
                        {dur.toFixed(1)}h
                      </span>
                      <div
                        className="w-full rounded-t-md transition-all"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: TYPE_COLORS[node.type],
                        }}
                      />
                    </div>
                  );
                })
              )}
            </div>
            <div className="mt-3 flex justify-between gap-2 text-[11px] text-slate-400">
              {nodes.map((n) => (
                <span key={n.id} className="flex-1 truncate text-center">
                  {n.id}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
