import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Code2,
  Download,
  Film,
  Hash,
  Image as ImageIcon,
  Link2,
  Lock,
  Play,
  Plus,
  Route,
  ShieldCheck,
  Trash2,
  Unlock,
  Volume2,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from 'lucide-react';
import { BLUEPRINT_TEMPLATES, TYPE_COLORS, TYPE_LABELS } from '../data/templatesAndArchives';
import type { ArgAsset, ArgNode, EncryptedVaultBundle, MatrixCategory, NodeType } from '../types/arg';
import { encryptPayload, decryptPayload, hashSolution, verifyHashedSolution } from '../utils/crypto';

interface NodeGraphViewProps {
  templateId: string;
  nodes: ArgNode[];
  assets: ArgAsset[];
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  onLoadTemplate: (templateId: string) => void;
  onUpsertNode: (node: ArgNode) => void;
  onDeleteNode: (id: string) => void;
  onReplaceAllNodes: (nodes: ArgNode[]) => void;
  onNotify: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'alert') => void;
  onOpenMiniGame: (kind: 'frequency' | 'hexgrid' | 'terminal') => void;
}

export const NodeGraphView: React.FC<NodeGraphViewProps> = ({
  templateId,
  nodes,
  assets,
  selectedNodeId,
  onSelectNode,
  onLoadTemplate,
  onUpsertNode,
  onDeleteNode,
  onReplaceAllNodes,
  onNotify,
  onOpenMiniGame,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [filterType, setFilterType] = useState<'all' | NodeType>('all');
  const [simulatingIds, setSimulatingIds] = useState<string[]>([]);
  const [simulatingWires, setSimulatingWires] = useState<string[]>([]);
  const [isSimulating, setIsSimulating] = useState(false);
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [exportModalCode, setExportModalCode] = useState<string | null>(null);
  const [hashOnExport, setHashOnExport] = useState(true);
  const [solutionTestInput, setSolutionTestInput] = useState('');
  const [solutionTestResult, setSolutionTestResult] = useState<'idle' | 'match' | 'miss'>('idle');

  // Encrypted Vault Modal
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [vaultBundleJson, setVaultBundleJson] = useState('');

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    mode: 'none' | 'canvas' | 'node';
    nodeId?: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ mode: 'none', startX: 0, startY: 0, origX: 0, origY: 0 });

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || null,
    [nodes, selectedNodeId]
  );

  const visibleNodes = useMemo(
    () => (filterType === 'all' ? nodes : nodes.filter((n) => n.type === filterType)),
    [nodes, filterType]
  );

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
      dragState.current = {
        mode: 'canvas',
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
    }
  };

  const handleNodeMouseDown = (e: React.MouseEvent, node: ArgNode) => {
    e.stopPropagation();
    if (connectFromId && connectFromId !== node.id) {
      const source = nodes.find((n) => n.id === connectFromId);
      if (source) {
        const exists = source.next.includes(node.id);
        const nextList = exists
          ? source.next.filter((t) => t !== node.id)
          : [...source.next, node.id];
        onUpsertNode({ ...source, next: nextList });
        onNotify(
          exists ? 'Connection Removed' : 'Connection Added',
          `${source.title} ${exists ? 'unlinked from' : 'linked to'} ${node.title}.`,
          'info'
        );
      }
      setConnectFromId(null);
      return;
    }

    onSelectNode(node.id);
    setSolutionTestInput('');
    setSolutionTestResult('idle');
    dragState.current = {
      mode: 'node',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: node.x,
      origY: node.y,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = dragState.current;
    if (d.mode === 'canvas') {
      setPan({
        x: d.origX + (e.clientX - d.startX),
        y: d.origY + (e.clientY - d.startY),
      });
    } else if (d.mode === 'node' && d.nodeId) {
      const node = nodes.find((n) => n.id === d.nodeId);
      if (!node) return;
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      onUpsertNode({
        ...node,
        x: Math.round(d.origX + dx),
        y: Math.round(d.origY + dy),
      });
    }
  };

  const handleMouseUp = () => {
    dragState.current.mode = 'none';
  };

  const handleAddNode = (type: NodeType) => {
    const id = `node_${Date.now().toString().slice(-4)}`;
    const rect = canvasRef.current?.getBoundingClientRect();
    const cx = ((-pan.x + (rect?.width || 720) / 2) / zoom) - 130;
    const cy = ((-pan.y + (rect?.height || 480) / 2) / zoom) - 60;
    const newNode: ArgNode = {
      id,
      type,
      title: `New ${TYPE_LABELS[type]}`,
      channel: type === 'puzzle' ? 'Web / Cipher' : 'Web',
      desc: 'In-universe artifact description or clue prompt.',
      solution: '',
      x: Math.round(cx),
      y: Math.round(cy),
      next: [],
      matrix: type === 'puzzle' ? 'cipher' : 'web',
      status: 'planned',
      assignee: 'Unassigned',
    };
    onUpsertNode(newNode);
    onSelectNode(id);
    onNotify('Node Added', `Created ${newNode.title} (${id}).`, 'success');
  };

  const handleHashNodeSolution = async () => {
    if (!selectedNode) return;
    if (!selectedNode.solution.trim()) {
      onNotify('Solution Required', 'Enter a plaintext solution before hashing.', 'warning');
      return;
    }
    const { hash, salt } = await hashSolution(selectedNode.solution);
    onUpsertNode({
      ...selectedNode,
      solutionHash: hash,
      solutionSalt: salt,
      isHashed: true,
    });
    onNotify(
      'Solution Hashed',
      `SHA-256 salted digest generated for ${selectedNode.title}.`,
      'success'
    );
  };

  const handleTestSolution = async () => {
    if (!selectedNode || !solutionTestInput.trim()) return;
    if (selectedNode.isHashed && selectedNode.solutionHash && selectedNode.solutionSalt) {
      const ok = await verifyHashedSolution(
        solutionTestInput,
        selectedNode.solutionHash,
        selectedNode.solutionSalt
      );
      setSolutionTestResult(ok ? 'match' : 'miss');
    } else {
      const ok =
        solutionTestInput.trim().toLowerCase() === selectedNode.solution.trim().toLowerCase();
      setSolutionTestResult(ok ? 'match' : 'miss');
    }
  };

  const handleSimulatePlayerFlow = async () => {
    if (isSimulating) return;
    const trailheads = nodes.filter((n) => n.type === 'trailhead');
    if (trailheads.length === 0) {
      onNotify('Simulation Halted', 'Add at least one Trailhead node to start.', 'warning');
      return;
    }
    setIsSimulating(true);
    setSimulatingIds([]);
    setSimulatingWires([]);
    onNotify('Flow Simulation Started', 'Tracing player traversal from trailhead nodes.', 'info');

    let frontier = trailheads;
    const visited = new Set<string>();

    while (frontier.length > 0) {
      const currentIds = frontier.map((n) => n.id);
      currentIds.forEach((id) => visited.add(id));
      setSimulatingIds((prev) => Array.from(new Set([...prev, ...currentIds])));
      await new Promise((r) => setTimeout(r, 750));

      const nextIds: string[] = [];
      const wires: string[] = [];
      frontier.forEach((n) => {
        n.next.forEach((targetId) => {
          wires.push(`${n.id}-${targetId}`);
          if (!visited.has(targetId) && !nextIds.includes(targetId)) {
            nextIds.push(targetId);
          }
        });
      });

      if (wires.length > 0) {
        setSimulatingWires((prev) => Array.from(new Set([...prev, ...wires])));
        await new Promise((r) => setTimeout(r, 650));
      }
      frontier = nextIds.map((id) => nodes.find((n) => n.id === id)).filter(Boolean) as ArgNode[];
    }

    onNotify('Flow Simulation Complete', `Reached ${visited.size} connected nodes.`, 'success');
    setTimeout(() => {
      setSimulatingIds([]);
      setSimulatingWires([]);
      setIsSimulating(false);
    }, 1800);
  };

  const handleRunFlowCheck = () => {
    if (nodes.length === 0) {
      onNotify('Flow Check', 'Canvas is empty.', 'warning');
      return;
    }
    const trailheads = nodes.filter((n) => n.type === 'trailhead');
    const climaxes = nodes.filter((n) => n.type === 'climax');
    const deadEnds = nodes.filter((n) => n.type !== 'climax' && n.next.length === 0);

    if (trailheads.length === 0) {
      onNotify('Flow Check Warning', 'No Trailhead entry node defined.', 'warning');
      return;
    }
    if (deadEnds.length > 0) {
      onNotify(
        'Dead-End Detected',
        `${deadEnds.length} non-climax node(s) have no outgoing connection: ${deadEnds
          .map((d) => d.title)
          .join(', ')}.`,
        'warning'
      );
      return;
    }
    onNotify(
      'Flow Sanity Check Passed',
      `${nodes.length} nodes validated · ${trailheads.length} trailhead(s) · ${climaxes.length} climax node(s).`,
      'success'
    );
  };

  const handleExportSvg = () => {
    if (nodes.length === 0) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    nodes.forEach((n) => {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + 260);
      maxY = Math.max(maxY, n.y + 130);
    });
    const pad = 80;
    const vbX = minX - pad;
    const vbY = minY - pad;
    const width = maxX - minX + pad * 2;
    const height = maxY - minY + pad * 2;

    const wiresSvg = nodes
      .flatMap((n) =>
        n.next.map((tId) => {
          const t = nodes.find((x) => x.id === tId);
          if (!t) return '';
          const sx = n.x + 260;
          const sy = n.y + 56;
          const ex = t.x;
          const ey = t.y + 56;
          return `<path d="M ${sx} ${sy} C ${sx + 55} ${sy}, ${ex - 55} ${ey}, ${ex} ${ey}" fill="none" stroke="#334155" stroke-width="2.5"/>`;
        })
      )
      .join('\n');

    const escapeXml = (s: string) =>
      s.replace(/[&<>'"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c] || c));

    const nodesSvg = nodes
      .map((n) => {
        const c = TYPE_COLORS[n.type];
        return `<g transform="translate(${n.x}, ${n.y})">
          <rect width="260" height="116" rx="10" fill="#161F30" stroke="#2D3B52"/>
          <rect width="260" height="3" rx="2" fill="${c}"/>
          <text x="14" y="25" fill="#F1F5F9" font-family="sans-serif" font-size="13" font-weight="bold">${escapeXml(n.title.slice(0, 30))}</text>
          <text x="14" y="48" fill="#94A3B8" font-family="monospace" font-size="10">${escapeXml(n.channel.slice(0, 34))}</text>
          <text x="14" y="72" fill="#CBD5E1" font-family="sans-serif" font-size="11">${escapeXml(n.desc.slice(0, 38))}</text>
        </g>`;
      })
      .join('\n');

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vbX} ${vbY} ${width} ${height}" width="${width}" height="${height}" style="background:#0B1220">${wiresSvg}${nodesSvg}</svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'arg_blueprint.svg';
    a.click();
    URL.revokeObjectURL(url);
    onNotify('SVG Exported', 'Visual node graph downloaded as arg_blueprint.svg.', 'success');
  };

  const handleExportHtmlSource = async () => {
    const exportedNodes = await Promise.all(
      nodes.map(async (n) => {
        if (!hashOnExport) return n;
        const hashData =
          n.solutionHash && n.solutionSalt
            ? { hash: n.solutionHash, salt: n.solutionSalt }
            : n.solution.trim()
            ? await hashSolution(n.solution)
            : null;
        return {
          ...n,
          solution: hashData ? '[HASHED_PROTECTED]' : '',
          solutionHash: hashData?.hash,
          solutionSalt: hashData?.salt,
          isHashed: Boolean(hashData),
        };
      })
    );

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ARG Player Blueprint (${hashOnExport ? 'Hashed Anti-Peek Edition' : 'Standard'})</title>
  <style>
    body { margin:0; font-family: system-ui, sans-serif; background:#0B1220; color:#F1F5F9; padding:32px; }
    .card { max-width:720px; margin:0 auto 20px; padding:20px; background:#161F30; border:1px solid #2D3B52; border-radius:10px; }
    input { padding:8px 12px; background:#0B1220; border:1px solid #2D3B52; color:#F1F5F9; border-radius:6px; width:260px; }
    button { padding:8px 14px; background:#00E5FF; color:#09111E; border:none; border-radius:6px; font-weight:600; cursor:pointer; }
  </style>
</head>
<body>
  <h1>Interactive Clue Trail</h1>
  <div id="root"></div>
  <script>
    const CLUES = ${JSON.stringify(exportedNodes, null, 2)};
    async function sha256(str) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2,'0')).join('');
    }
    const root = document.getElementById('root');
    CLUES.forEach(node => {
      const el = document.createElement('div');
      el.className = 'card';
      el.innerHTML = '<h3>' + node.title + '</h3><p>' + node.channel + '</p><p>' + node.desc + '</p>' +
        (node.solutionHash ? '<input placeholder="Enter solution..." id="in-'+node.id+'" /> <button onclick="check(\\''+node.id+'\\')">Verify</button> <span id="st-'+node.id+'"></span>' : '');
      root.appendChild(el);
    });
    window.check = async (id) => {
      const n = CLUES.find(x => x.id === id);
      const val = document.getElementById('in-' + id).value.trim().toLowerCase().replace(/\\s+/g, ' ');
      const h = await sha256(n.solutionSalt + ':' + val);
      document.getElementById('st-' + id).textContent = h === n.solutionHash ? 'Verified' : 'Incorrect';
    };
  </script>
</body>
</html>`;

    setExportModalCode(html);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = hashOnExport ? 'arg_player_hashed.html' : 'arg_blueprint_source.html';
    a.click();
    URL.revokeObjectURL(url);
    onNotify(
      'HTML Exported',
      hashOnExport
        ? 'Exported player HTML with plaintext solutions stripped and SHA-256 salted.'
        : 'Exported standalone HTML blueprint.',
      'success'
    );
  };

  const handleEncryptVault = async () => {
    if (!vaultPassphrase.trim()) {
      onNotify('Passphrase Required', 'Enter a team passphrase to encrypt the vault.', 'warning');
      return;
    }
    const bundle = await encryptPayload({ templateId, nodes }, vaultPassphrase);
    setVaultBundleJson(JSON.stringify(bundle, null, 2));
    onNotify('Vault Encrypted', 'AES-256-GCM encrypted blueprint bundle generated.', 'success');
  };

  const handleDecryptVault = async () => {
    if (!vaultPassphrase.trim() || !vaultBundleJson.trim()) return;
    try {
      const parsed = JSON.parse(vaultBundleJson) as EncryptedVaultBundle;
      const decrypted = await decryptPayload<{ nodes: ArgNode[] }>(parsed, vaultPassphrase);
      if (Array.isArray(decrypted.nodes)) {
        onReplaceAllNodes(decrypted.nodes);
        setVaultModalOpen(false);
        onNotify('Vault Decrypted', `Restored ${decrypted.nodes.length} encrypted nodes.`, 'success');
      }
    } catch {
      onNotify('Decryption Failed', 'Incorrect passphrase or invalid AES-GCM bundle.', 'alert');
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Sub-toolbar for Blueprint Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#2D3B52] bg-[#161F30] px-6 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="blueprint-select" className="text-xs font-medium text-slate-400">
            Blueprint
          </label>
          <select
            id="blueprint-select"
            value={templateId}
            onChange={(e) => onLoadTemplate(e.target.value)}
            className="rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-1.5 text-xs font-medium text-slate-100 outline-none focus:border-[#00E5FF]"
          >
            {Object.entries(BLUEPRINT_TEMPLATES).map(([id, tpl]) => (
              <option key={id} value={id}>
                {tpl.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 rounded-lg bg-[#0B1220] p-1">
            {(['all', 'trailhead', 'lore', 'puzzle', 'hive', 'climax'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilterType(t)}
                className={`whitespace-nowrap shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  filterType === t
                    ? 'bg-[#1E293B] text-[#00E5FF]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t === 'all' ? 'All' : TYPE_LABELS[t]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={hashOnExport}
              onChange={(e) => setHashOnExport(e.target.checked)}
              className="accent-[#00E5FF]"
            />
            <span className="whitespace-nowrap">Hash Solutions on Export</span>
          </label>

          <button
            type="button"
            onClick={() => setVaultModalOpen(true)}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Lock className="h-3.5 w-3.5 text-[#10B981]" />
            Encrypted Vault
          </button>

          <button
            type="button"
            onClick={handleExportHtmlSource}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Code2 className="h-3.5 w-3.5" />
            Export HTML
          </button>

          <button
            type="button"
            onClick={handleExportSvg}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Export SVG
          </button>

          <button
            type="button"
            onClick={handleSimulatePlayerFlow}
            disabled={isSimulating}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#F59E0B] px-3 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#FBBF24] disabled:opacity-50"
          >
            <Route className="h-3.5 w-3.5" />
            {isSimulating ? 'Simulating...' : 'Simulate Flow'}
          </button>

          <button
            type="button"
            onClick={handleRunFlowCheck}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#00E5FF] px-3 py-1.5 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
          >
            <Play className="h-3.5 w-3.5" />
            Validate Flow
          </button>
        </div>
      </div>

      {/* Main 3-Pane Editor */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Left Node Palette */}
        <aside className="flex w-60 shrink-0 flex-col border-r border-[#2D3B52] bg-[#161F30]">
          <div className="border-b border-[#2D3B52] p-4">
            <h2 className="text-xs font-semibold text-slate-300">Add Narrative Node</h2>
            <p className="mt-1 text-xs text-slate-400">Click any node type to place on canvas.</p>
          </div>
          <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
            {(['trailhead', 'lore', 'puzzle', 'hive', 'climax'] as NodeType[]).map((type) => (
              <button
                key={type}
                type="button"
                onClick={() => handleAddNode(type)}
                className="flex w-full items-center justify-between rounded-lg border border-[#2D3B52] bg-[#0B1220] px-3 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-[#00E5FF]"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: TYPE_COLORS[type] }}
                  />
                  {TYPE_LABELS[type]}
                </span>
                <Plus className="h-3.5 w-3.5 text-slate-400" />
              </button>
            ))}

            {connectFromId && (
              <div className="mt-4 rounded-lg border border-[#00E5FF]/50 bg-[#00E5FF]/10 p-3 text-xs text-slate-200">
                Linking from <span className="font-mono font-semibold">{connectFromId}</span>. Click a
                target node on the canvas to connect or disconnect.
                <button
                  type="button"
                  onClick={() => setConnectFromId(null)}
                  className="mt-2 block text-[#00E5FF] underline"
                >
                  Cancel link
                </button>
              </div>
            )}
          </div>

          <div className="border-t border-[#2D3B52] p-4 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span>Total Nodes</span>
              <span className="font-mono tabular-nums text-slate-100">{nodes.length}</span>
            </div>
            <div className="mt-1 flex items-center justify-between">
              <span>Hashed Gates</span>
              <span className="font-mono tabular-nums text-[#10B981]">
                {nodes.filter((n) => n.isHashed).length}
              </span>
            </div>
          </div>
        </aside>

        {/* Center Canvas */}
        <div
          ref={canvasRef}
          data-canvas-bg="true"
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}
          className="blueprint-grid relative flex-1 overflow-hidden bg-[#0B1220]"
        >
          {/* Zoom Controls */}
          <div className="absolute bottom-5 left-5 z-30 flex items-center gap-1 rounded-lg border border-[#2D3B52] bg-[#161F30] p-1 shadow-lg">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, +(z + 0.1).toFixed(2)))}
              className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
              aria-label="Zoom in"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <span className="w-12 text-center font-mono text-xs tabular-nums text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))}
              className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
              aria-label="Zoom out"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="rounded p-1.5 text-slate-300 hover:bg-slate-800"
              aria-label="Reset canvas view"
            >
              <Maximize2 className="h-4 w-4" />
            </button>
          </div>

          {/* Transformed Graph Layer */}
          <div
            data-canvas-bg="true"
            className="pointer-events-none absolute inset-0 origin-top-left"
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
          >
            <svg className="h-[3000px] w-[3000px] overflow-visible">
              <defs>
                <linearGradient id="arg-wire-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#00E5FF" />
                  <stop offset="100%" stopColor="#10B981" />
                </linearGradient>
              </defs>
              {visibleNodes.map((node) =>
                node.next.map((targetId) => {
                  const target = visibleNodes.find((t) => t.id === targetId);
                  if (!target) return null;
                  const sx = node.x + 260;
                  const sy = node.y + 56;
                  const ex = target.x;
                  const ey = target.y + 56;
                  const wireKey = `${node.id}-${targetId}`;
                  const isSim = simulatingWires.includes(wireKey);
                  const isSel = selectedNodeId === node.id || selectedNodeId === targetId;

                  return (
                    <path
                      key={wireKey}
                      d={`M ${sx} ${sy} C ${sx + 55} ${sy}, ${ex - 55} ${ey}, ${ex} ${ey}`}
                      fill="none"
                      stroke={isSim ? '#F59E0B' : isSel ? 'url(#arg-wire-grad)' : '#334155'}
                      strokeWidth={isSim || isSel ? 3.5 : 2.5}
                      className={isSim || isSel ? 'wire-animated' : ''}
                    />
                  );
                })
              )}
            </svg>

            {visibleNodes.map((node) => {
              const color = TYPE_COLORS[node.type];
              const isSelected = selectedNodeId === node.id;
              const isSimNode = simulatingIds.includes(node.id);
              const isLinkSource = connectFromId === node.id;

              return (
                <div
                  key={node.id}
                  onMouseDown={(e) => handleNodeMouseDown(e, node)}
                  style={{ left: node.x, top: node.y }}
                  className={`pointer-events-auto absolute w-[260px] cursor-grab rounded-xl border bg-[#161F30] shadow-xl transition-shadow active:cursor-grabbing ${
                    isSimNode
                      ? 'border-[#F59E0B] ring-2 ring-[#F59E0B]/40'
                      : isLinkSource
                      ? 'border-[#10B981] ring-2 ring-[#10B981]/40'
                      : isSelected
                      ? 'border-[#00E5FF] ring-2 ring-[#00E5FF]/30'
                      : 'border-[#2D3B52] hover:border-slate-500'
                  }`}
                >
                  <div
                    className="h-1 w-full rounded-t-xl"
                    style={{ backgroundColor: color }}
                  />
                  <div className="flex items-center justify-between gap-2 border-b border-[#2D3B52] px-3 py-2.5">
                    <span className="truncate text-xs font-semibold text-slate-100">
                      {node.title}
                    </span>
                    {node.isHashed && (
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0 text-[#10B981]"
                        aria-label="Solution hashed"
                      />
                    )}
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                      <span>{node.channel}</span>
                      {node.status && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="capitalize">{node.status}</span>
                        </>
                      )}
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
                      {node.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Node Inspector */}
        <aside className="flex w-[340px] shrink-0 flex-col border-l border-[#2D3B52] bg-[#161F30]">
          <div className="flex items-center justify-between border-b border-[#2D3B52] px-4 py-3">
            <h2 className="text-xs font-semibold text-slate-200">Node Inspector</h2>
            {selectedNode && (
              <button
                type="button"
                onClick={() => onSelectNode(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
                aria-label="Close inspector"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {!selectedNode ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center text-sm text-slate-400">
              Select a node on the canvas to inspect properties, attach media assets, link
              mini-games, or hash the puzzle solution.
            </div>
          ) : (
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-mono">{selectedNode.id}</span>
                <span>{TYPE_LABELS[selectedNode.type]}</span>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Title</label>
                <input
                  type="text"
                  value={selectedNode.title}
                  onChange={(e) => onUpsertNode({ ...selectedNode, title: e.target.value })}
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Channel</label>
                  <input
                    type="text"
                    value={selectedNode.channel}
                    onChange={(e) => onUpsertNode({ ...selectedNode, channel: e.target.value })}
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">Matrix</label>
                  <select
                    value={selectedNode.matrix}
                    onChange={(e) =>
                      onUpsertNode({
                        ...selectedNode,
                        matrix: e.target.value as MatrixCategory,
                      })
                    }
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                  >
                    <option value="web">Web / Social</option>
                    <option value="telephony">Telephony</option>
                    <option value="print">Print / Media</option>
                    <option value="physical">Physical Drop</option>
                    <option value="cipher">Cipher / Code</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Diegetic Artifact Description
                </label>
                <textarea
                  rows={3}
                  value={selectedNode.desc}
                  onChange={(e) => onUpsertNode({ ...selectedNode, desc: e.target.value })}
                  className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
              </div>

              {/* Solution + GM Hashing */}
              <div className="space-y-2 border-t border-[#2D3B52] pt-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#F59E0B]">
                    Required Solution / Key
                  </label>
                  <button
                    type="button"
                    onClick={handleHashNodeSolution}
                    className="flex items-center gap-1 text-xs font-medium text-[#00E5FF] hover:underline"
                  >
                    <Hash className="h-3 w-3" />
                    Hash (SHA-256)
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedNode.solution}
                  onChange={(e) =>
                    onUpsertNode({
                      ...selectedNode,
                      solution: e.target.value,
                      isHashed: false,
                    })
                  }
                  placeholder="Enter clue solution..."
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
                {selectedNode.isHashed && selectedNode.solutionHash && (
                  <div className="rounded-md border border-[#10B981]/30 bg-[#10B981]/10 p-2 font-mono text-[11px] text-[#10B981]">
                    <div className="truncate">Hash: {selectedNode.solutionHash}</div>
                    <div className="truncate text-slate-400">Salt: {selectedNode.solutionSalt}</div>
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="text"
                    value={solutionTestInput}
                    onChange={(e) => {
                      setSolutionTestInput(e.target.value);
                      setSolutionTestResult('idle');
                    }}
                    placeholder="Test player answer..."
                    className="flex-1 rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-100 outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleTestSolution}
                    className="whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    Verify
                  </button>
                </div>
                {solutionTestResult !== 'idle' && (
                  <p
                    className={`text-xs font-medium ${
                      solutionTestResult === 'match' ? 'text-[#10B981]' : 'text-red-400'
                    }`}
                  >
                    {solutionTestResult === 'match'
                      ? 'Verified against solution hash.'
                      : 'Does not match expected solution.'}
                  </p>
                )}
              </div>

              {/* Media Attachments (Image / Audio / Video) */}
              <div className="space-y-3 border-t border-[#2D3B52] pt-3">
                <div className="text-xs font-medium text-slate-300">
                  Attached Media (Image, Audio, Video)
                </div>

                <select
                  value=""
                  onChange={(e) => {
                    const ast = assets.find((a) => a.id === e.target.value);
                    if (!ast) return;
                    if (ast.kind === 'image') {
                      onUpsertNode({ ...selectedNode, imageUrl: ast.url });
                    } else if (ast.kind === 'audio') {
                      onUpsertNode({ ...selectedNode, audio: ast.url });
                    } else if (ast.kind === 'video') {
                      onUpsertNode({ ...selectedNode, videoUrl: ast.url });
                    }
                    onNotify('Asset Linked', `Attached ${ast.name} to ${selectedNode.title}.`, 'success');
                  }}
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-200 outline-none"
                >
                  <option value="">Attach from Asset Library...</option>
                  {assets.map((a) => (
                    <option key={a.id} value={a.id}>
                      [{a.kind}] {a.name}
                    </option>
                  ))}
                </select>

                {/* Image Preview */}
                {selectedNode.imageUrl && (
                  <div className="overflow-hidden rounded-lg border border-[#2D3B52] bg-[#0B1220]">
                    <img
                      src={selectedNode.imageUrl}
                      alt={selectedNode.title}
                      referrerPolicy="no-referrer"
                      className="h-28 w-full object-cover"
                    />
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <ImageIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={selectedNode.imageUrl || ''}
                    onChange={(e) => onUpsertNode({ ...selectedNode, imageUrl: e.target.value })}
                    placeholder="Image URL..."
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  />
                </div>

                {/* Audio Clue Player */}
                <div className="flex items-center gap-2">
                  <Volume2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={selectedNode.audio || ''}
                    onChange={(e) => onUpsertNode({ ...selectedNode, audio: e.target.value })}
                    placeholder="Audio clue URL or WAV data URL..."
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  />
                </div>
                {selectedNode.audio && (
                  <audio controls src={selectedNode.audio} className="h-9 w-full" />
                )}

                {/* Video Player */}
                <div className="flex items-center gap-2">
                  <Film className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    value={selectedNode.videoUrl || ''}
                    onChange={(e) => onUpsertNode({ ...selectedNode, videoUrl: e.target.value })}
                    placeholder="Video clue URL (.mp4 / .webm)..."
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  />
                </div>
                {selectedNode.videoUrl && (
                  <video
                    controls
                    src={selectedNode.videoUrl}
                    className="max-h-36 w-full rounded-lg border border-[#2D3B52] bg-black"
                  />
                )}
              </div>

              {/* Embedded Mini-Game Link */}
              <div className="space-y-2 border-t border-[#2D3B52] pt-3">
                <label className="block text-xs font-medium text-slate-300">
                  Interstitial Mini-Game Reward Gate
                </label>
                <div className="flex items-center gap-2">
                  <select
                    value={selectedNode.miniGame || ''}
                    onChange={(e) =>
                      onUpsertNode({
                        ...selectedNode,
                        miniGame: (e.target.value || undefined) as ArgNode['miniGame'],
                      })
                    }
                    className="flex-1 rounded-md border border-[#2D3B52] bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  >
                    <option value="">None</option>
                    <option value="frequency">Frequency Tuner</option>
                    <option value="hexgrid">8x8 Chess Coordinate Lock</option>
                    <option value="terminal">Terminal Logic Override</option>
                  </select>
                  {selectedNode.miniGame && (
                    <button
                      type="button"
                      onClick={() => onOpenMiniGame(selectedNode.miniGame!)}
                      className="whitespace-nowrap shrink-0 rounded-md bg-[#1E293B] px-2.5 py-1.5 text-xs font-medium text-[#00E5FF] hover:bg-slate-700"
                    >
                      Launch
                    </button>
                  )}
                </div>
              </div>

              {/* Node Actions */}
              <div className="flex items-center justify-between gap-2 border-t border-[#2D3B52] pt-4">
                <button
                  type="button"
                  onClick={() => setConnectFromId(selectedNode.id)}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Link2 className="h-3.5 w-3.5 text-[#00E5FF]" />
                  Connect Wire
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteNode(selectedNode.id);
                    onSelectNode(null);
                  }}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-400 hover:bg-red-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Exported HTML Code Viewer Modal */}
      {exportModalCode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[82vh] w-full max-w-4xl flex-col rounded-xl border border-[#2D3B52] bg-[#161F30] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2D3B52] px-5 py-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#10B981]" />
                <span className="text-sm font-semibold text-slate-100">
                  Exported Player HTML {hashOnExport ? '(SHA-256 Solutions Hashed)' : ''}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExportModalCode(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-[#0B1220] p-4 font-mono text-xs text-slate-300">
              {exportModalCode}
            </pre>
          </div>
        </div>
      )}

      {/* Encrypted Team Vault Modal */}
      {vaultModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl rounded-xl border border-[#2D3B52] bg-[#161F30] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2D3B52] pb-3">
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#10B981]" />
                <h3 className="text-sm font-semibold text-slate-100">
                  AES-256-GCM Encrypted Team Vault
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setVaultModalOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-slate-400">
              Encrypt your entire ARG graph and plaintext puzzle answers with a shared team
              passphrase before sharing over untrusted channels, or paste an encrypted bundle to
              decrypt into this workspace.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Team Passphrase
                </label>
                <input
                  type="password"
                  value={vaultPassphrase}
                  onChange={(e) => setVaultPassphrase(e.target.value)}
                  placeholder="Enter shared encryption passphrase..."
                  className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">
                  Encrypted JSON Bundle
                </label>
                <textarea
                  rows={7}
                  value={vaultBundleJson}
                  onChange={(e) => setVaultBundleJson(e.target.value)}
                  placeholder="Encrypted bundle output appears here, or paste a bundle to decrypt..."
                  className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 font-mono text-xs text-slate-300 outline-none focus:border-[#00E5FF]"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleDecryptVault}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-[#2D3B52] bg-[#1E293B] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  Decrypt &amp; Load
                </button>
                <button
                  type="button"
                  onClick={handleEncryptVault}
                  className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Encrypt Current Graph
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
