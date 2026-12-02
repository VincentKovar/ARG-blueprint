import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  ExternalLink,
  Gamepad2,
  Hash,
  Play,
  Radio,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ARG_ARCHIVES } from '../data/templatesAndArchives';
import type { MiniGameChallenge, MiniGameKind } from '../types/arg';
import { hashSolution, verifyHashedSolution } from '../utils/crypto';

interface MiniGamesAndArchivesViewProps {
  initialSubTab: 'minigames' | 'archives';
  activeMiniGame: MiniGameKind;
  minigames: MiniGameChallenge[];
  onSelectMiniGameKind: (kind: MiniGameKind) => void;
  onUpdateMiniGame: (game: MiniGameChallenge) => void;
  onLoadTemplate: (templateId: string) => void;
  onPushAlert: (title: string, message: string, severity?: 'info' | 'success' | 'warning' | 'alert') => void;
}

function playSynthBeep(freq: number, durationMs = 140) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Ignore audio context restrictions
  }
}

export const MiniGamesAndArchivesView: React.FC<MiniGamesAndArchivesViewProps> = ({
  initialSubTab,
  activeMiniGame,
  minigames,
  onSelectMiniGameKind,
  onUpdateMiniGame,
  onLoadTemplate,
  onPushAlert,
}) => {
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Mini-Game 1: Frequency Tuner State
  const [freqMhz, setFreqMhz] = useState(104);
  const [phaseDeg, setPhaseDeg] = useState(40);
  const targetFreq = 323;
  const targetPhase = 180;
  const signalClarity = Math.max(
    0,
    Math.round(
      100 - (Math.abs(freqMhz - targetFreq) * 0.35 + Math.abs(phaseDeg - targetPhase) * 0.35)
    )
  );

  // Mini-Game 2: 8x8 Chess Coordinate Lock
  const [clickedCells, setClickedCells] = useState<string[]>([]);
  const cornerTargets = ['0-0', '0-7', '7-0', '7-7'];

  // Mini-Game 3: Terminal Logic Override
  const [relays, setRelays] = useState([false, true, false, false]);

  // Player Solution Verification State
  const [playerAttempt, setPlayerAttempt] = useState('');
  const [attemptStatus, setAttemptStatus] = useState<'idle' | 'unlocked' | 'failed'>('idle');
  const [inspectSourceMode, setInspectSourceMode] = useState(false);

  const currentChallenge =
    minigames.find((m) => m.kind === activeMiniGame) || minigames[0];

  const handleToggleHash = async () => {
    if (!currentChallenge) return;
    if (currentChallenge.isHashed) {
      onUpdateMiniGame({
        ...currentChallenge,
        isHashed: false,
      });
      onPushAlert('Hashing Disabled', `Plaintext check active for ${currentChallenge.title}.`, 'warning');
      return;
    }

    const { hash, salt } = await hashSolution(currentChallenge.plaintextAnswer);
    onUpdateMiniGame({
      ...currentChallenge,
      solutionHash: hash,
      solutionSalt: salt,
      isHashed: true,
    });
    onPushAlert(
      'Solution Hashed (Anti-Peek)',
      `Generated salted SHA-256 hash for ${currentChallenge.title}. Players cannot read the answer from source.`,
      'success'
    );
  };

  const handleVerifyAttempt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentChallenge || !playerAttempt.trim()) return;

    let ok = false;
    if (
      currentChallenge.isHashed &&
      currentChallenge.solutionHash &&
      currentChallenge.solutionSalt
    ) {
      ok = await verifyHashedSolution(
        playerAttempt,
        currentChallenge.solutionHash,
        currentChallenge.solutionSalt
      );
    } else {
      ok =
        playerAttempt.trim().toLowerCase() ===
        currentChallenge.plaintextAnswer.trim().toLowerCase();
    }

    if (ok) {
      if (soundEnabled) playSynthBeep(660, 220);
      setAttemptStatus('unlocked');
      onUpdateMiniGame({
        ...currentChallenge,
        solvedCount: currentChallenge.solvedCount + 1,
      });
      onPushAlert(
        'Mini-Game Reward Unlocked',
        `${currentChallenge.title}: ${currentChallenge.rewardClue}`,
        'success'
      );
    } else {
      if (soundEnabled) playSynthBeep(180, 180);
      setAttemptStatus('failed');
    }
  };

  const handleCellClick = (key: string) => {
    if (soundEnabled) playSynthBeep(cornerTargets.includes(key) ? 520 : 280, 90);
    setClickedCells((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const cornersUnlocked = cornerTargets.every((c) => clickedCells.includes(c));
  const relaysUnlocked = relays[0] && relays[1] && relays[2] && !relays[3];

  if (initialSubTab === 'archives') {
    return (
      <div className="h-full overflow-y-auto p-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              ARG Archives, Case Studies &amp; Escape-Room Playbooks
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Study landmark transmedia scavenger hunts, rabbit-hole triggers, and physical-digital
              escape mechanics—or fork a case study directly onto the Node Graph canvas.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {ARG_ARCHIVES.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#2D3B52] bg-[#161F30] p-5"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono">{item.year}</span>
                    <span>{item.creator}</span>
                  </div>
                  <h3 className="mt-2 text-base font-semibold text-slate-100">{item.title}</h3>
                  <div className="mt-1 text-xs text-[#00E5FF]">{item.scale}</div>

                  <p className="mt-3 text-xs leading-relaxed text-slate-300">{item.summary}</p>

                  <div className="mt-4 border-t border-[#2D3B52] pt-3">
                    <div className="text-[11px] font-semibold text-slate-200">
                      Rabbit Hole Trigger
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{item.rabbitHole}</p>
                  </div>

                  <div className="mt-3">
                    <div className="text-[11px] font-semibold text-slate-200">Core Mechanics</div>
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-300">
                      {item.coreMechanics.map((m) => (
                        <li key={m} className="flex items-start gap-2">
                          <span className="text-[#10B981]">·</span>
                          <span>{m}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="mt-3 rounded-lg border border-[#2D3B52] bg-[#0B1220] p-3 text-xs text-slate-300">
                    <span className="font-semibold text-[#F59E0B]">Escape-Room Takeaway: </span>
                    {item.escapeRoomTakeaway}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#2D3B52] pt-3 text-xs">
                  <a
                    href={item.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-1 text-slate-300 hover:text-white"
                  >
                    {item.referenceLabel}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  {item.templateId && (
                    <button
                      type="button"
                      onClick={() => onLoadTemplate(item.templateId!)}
                      className="flex items-center gap-1 whitespace-nowrap font-semibold text-[#00E5FF] hover:underline"
                    >
                      <Play className="h-3 w-3" />
                      Load Graph
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Interstitial Mini-Games &amp; Anti-Peek Solution Hashing
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Embed playable reward mini-games between clues and hash puzzle solutions with salted
              SHA-256 so players cannot inspect the HTML source.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((s) => !s)}
              className="flex items-center gap-1.5 rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#00E5FF]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              )}
              {soundEnabled ? 'Audio FX On' : 'Muted'}
            </button>
            <button
              type="button"
              onClick={() => setInspectSourceMode((v) => !v)}
              className="rounded-md border border-[#2D3B52] bg-[#161F30] px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            >
              {inspectSourceMode ? 'Hide Player JSON' : 'Inspect Player Payload'}
            </button>
          </div>
        </div>

        {/* Mini-Game Selector */}
        <div className="flex flex-wrap gap-2">
          {minigames.map((mg) => (
            <button
              key={mg.id}
              type="button"
              onClick={() => {
                onSelectMiniGameKind(mg.kind);
                setAttemptStatus('idle');
                setPlayerAttempt('');
              }}
              className={`flex items-center gap-2 whitespace-nowrap rounded-lg border px-4 py-2 text-xs font-medium transition-colors ${
                activeMiniGame === mg.kind
                  ? 'border-[#00E5FF] bg-[#00E5FF]/10 text-[#00E5FF]'
                  : 'border-[#2D3B52] bg-[#161F30] text-slate-300 hover:text-white'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              {mg.title}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Playable Mini-Game Stage */}
          <div className="space-y-5 rounded-xl border border-[#2D3B52] bg-[#161F30] p-6 lg:col-span-2">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Linked Node: {currentChallenge?.linkedNodeId || 'Standalone'}</span>
                <span className="font-mono tabular-nums">
                  {currentChallenge?.solvedCount || 0} solves logged
                </span>
              </div>
              <h3 className="mt-1 text-lg font-semibold text-slate-100">
                {currentChallenge?.title}
              </h3>
              <p className="mt-1 text-sm text-slate-300">{currentChallenge?.briefing}</p>
            </div>

            {activeMiniGame === 'frequency' && (
              <div className="space-y-5 rounded-lg border border-[#2D3B52] bg-[#0B1220] p-5">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-300">
                    <Radio className="h-4 w-4 text-[#00E5FF]" />
                    Carrier Lock Clarity
                  </span>
                  <span
                    className={`font-mono text-sm font-semibold tabular-nums ${
                      signalClarity >= 95 ? 'text-[#10B981]' : 'text-[#F59E0B]'
                    }`}
                  >
                    {signalClarity}%
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Frequency (MHz)</span>
                    <span className="font-mono tabular-nums text-slate-100">{freqMhz} MHz</span>
                  </div>
                  <input
                    type="range"
                    min={88}
                    max={450}
                    value={freqMhz}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setFreqMhz(v);
                      if (soundEnabled && v % 5 === 0) playSynthBeep(200 + v, 40);
                    }}
                    className="mt-2 w-full accent-[#00E5FF]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs text-slate-400">
                    <span>Phase Offset (deg)</span>
                    <span className="font-mono tabular-nums text-slate-100">{phaseDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={phaseDeg}
                    onChange={(e) => setPhaseDeg(Number(e.target.value))}
                    className="mt-2 w-full accent-[#10B981]"
                  />
                </div>

                <div className="rounded-md border border-[#2D3B52] bg-[#161F30] p-3 font-mono text-xs">
                  {signalClarity >= 95 ? (
                    <span className="text-[#10B981]">
                      SIGNAL LOCKED — Extracted Broadcast Code: 323
                    </span>
                  ) : (
                    <span className="text-slate-400">
                      NOISE FLOOR HIGH — Tune carrier near BWU faculty offset (323 MHz, 180°).
                    </span>
                  )}
                </div>
              </div>
            )}

            {activeMiniGame === 'hexgrid' && (
              <div className="space-y-4 rounded-lg border border-[#2D3B52] bg-[#0B1220] p-5">
                <div className="grid max-w-sm grid-cols-8 gap-1">
                  {Array.from({ length: 64 }).map((_, idx) => {
                    const r = Math.floor(idx / 8);
                    const c = idx % 8;
                    const key = `${r}-${c}`;
                    const active = clickedCells.includes(key);
                    const isCorner = cornerTargets.includes(key);
                    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
                    const label = `${files[c]}${8 - r}`;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => handleCellClick(key)}
                        className={`flex h-10 items-center justify-center rounded border font-mono text-[11px] transition-colors ${
                          active
                            ? isCorner
                              ? 'border-[#10B981] bg-[#10B981]/20 text-[#10B981]'
                              : 'border-[#F59E0B] bg-[#F59E0B]/20 text-[#F59E0B]'
                            : (r + c) % 2 === 1
                            ? 'border-[#2D3B52] bg-[#161F30] text-slate-400 hover:border-slate-500'
                            : 'border-[#2D3B52] bg-[#0F172A] text-slate-400 hover:border-slate-500'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
                <div className="font-mono text-xs text-slate-300">
                  {cornersUnlocked
                    ? '4 CORNER CIPHERS ACTIVE — Winning escape move: Kh1'
                    : 'Activate the 4 outer corner coordinates (a8, h8, a1, h1) to reveal the move.'}
                </div>
              </div>
            )}

            {activeMiniGame === 'terminal' && (
              <div className="space-y-4 rounded-lg border border-[#2D3B52] bg-[#0B1220] p-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {relays.map((on, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        if (soundEnabled) playSynthBeep(on ? 260 : 480, 90);
                        setRelays((prev) => prev.map((v, i) => (i === idx ? !v : v)));
                      }}
                      className={`rounded-lg border p-3 text-left transition-colors ${
                        on
                          ? 'border-[#00E5FF] bg-[#00E5FF]/15 text-[#00E5FF]'
                          : 'border-[#2D3B52] bg-[#161F30] text-slate-400'
                      }`}
                    >
                      <div className="font-mono text-xs">Relay 0{idx + 1}</div>
                      <div className="mt-1 text-sm font-semibold">{on ? 'CLOSED' : 'OPEN'}</div>
                    </button>
                  ))}
                </div>
                <div className="font-mono text-xs text-slate-300">
                  {relaysUnlocked
                    ? 'AUTHORIZATION BUS OPEN — Passphrase: emancipation'
                    : 'Target state: Close Relays 01, 02, 03 and leave Relay 04 OPEN.'}
                </div>
              </div>
            )}

            {/* Player Verification Form */}
            <form
              onSubmit={handleVerifyAttempt}
              className="flex flex-wrap items-center gap-3 border-t border-[#2D3B52] pt-4"
            >
              <input
                type="text"
                value={playerAttempt}
                onChange={(e) => {
                  setPlayerAttempt(e.target.value);
                  setAttemptStatus('idle');
                }}
                placeholder="Enter discovered code to claim clue reward..."
                className="flex-1 rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-[#00E5FF]"
              />
              <button
                type="submit"
                className="whitespace-nowrap rounded-md bg-[#00E5FF] px-4 py-2 text-xs font-semibold text-[#09111E] hover:bg-[#33EBFF]"
              >
                Submit Answer
              </button>
            </form>

            {attemptStatus === 'unlocked' && currentChallenge && (
              <div className="flex items-center gap-2 rounded-lg border border-[#10B981]/40 bg-[#10B981]/10 px-4 py-3 text-xs text-[#10B981]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{currentChallenge.rewardClue}</span>
              </div>
            )}
            {attemptStatus === 'failed' && (
              <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
                Incorrect token. Solve the interactive puzzle above to extract the code.
              </div>
            )}
          </div>

          {/* GM Solution Hashing & Anti-Peek Control */}
          <div className="space-y-4 rounded-xl border border-[#2D3B52] bg-[#161F30] p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              GM Anti-Peek Solution Hasher
            </div>
            <p className="text-xs leading-relaxed text-slate-400">
              When enabled, player exports strip the plaintext answer and verify inputs against a
              salted SHA-256 digest in Web Crypto so viewing HTML source reveals nothing.
            </p>

            {currentChallenge && (
              <div className="space-y-3 border-t border-[#2D3B52] pt-3">
                <div>
                  <label className="mb-1 block text-xs text-slate-300">
                    Master Solution (GM Only)
                  </label>
                  <input
                    type="text"
                    value={currentChallenge.plaintextAnswer}
                    onChange={(e) =>
                      onUpdateMiniGame({
                        ...currentChallenge,
                        plaintextAnswer: e.target.value,
                        isHashed: false,
                      })
                    }
                    className="w-full rounded-md border border-[#2D3B52] bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-100 outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs text-slate-300">Reward Clue Payload</label>
                  <textarea
                    rows={2}
                    value={currentChallenge.rewardClue}
                    onChange={(e) =>
                      onUpdateMiniGame({
                        ...currentChallenge,
                        rewardClue: e.target.value,
                      })
                    }
                    className="w-full resize-none rounded-md border border-[#2D3B52] bg-[#0B1220] p-2.5 text-xs text-slate-100 outline-none"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleHash()}
                  className={`flex w-full items-center justify-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold ${
                    currentChallenge.isHashed
                      ? 'border border-[#10B981]/50 bg-[#10B981]/15 text-[#10B981]'
                      : 'bg-[#F59E0B] text-[#09111E] hover:bg-[#FBBF24]'
                  }`}
                >
                  <Hash className="h-3.5 w-3.5" />
                  {currentChallenge.isHashed
                    ? 'SHA-256 Hash Active (Click to Re-open)'
                    : 'Hash Solution (SHA-256 + Salt)'}
                </button>

                {currentChallenge.isHashed && currentChallenge.solutionHash && (
                  <div className="rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 font-mono text-[11px] text-slate-300">
                    <div className="text-slate-400">Salted SHA-256 Digest:</div>
                    <div className="mt-1 break-all text-[#10B981]">
                      {currentChallenge.solutionHash}
                    </div>
                    <div className="mt-2 text-slate-400">Salt: {currentChallenge.solutionSalt}</div>
                  </div>
                )}

                {inspectSourceMode && (
                  <pre className="max-h-48 overflow-auto rounded-md border border-[#2D3B52] bg-[#0B1220] p-3 font-mono text-[11px] text-slate-300">
                    {JSON.stringify(
                      {
                        id: currentChallenge.id,
                        title: currentChallenge.title,
                        answer: currentChallenge.isHashed
                          ? '[STRIPPED_FOR_PLAYERS]'
                          : currentChallenge.plaintextAnswer,
                        solutionHash: currentChallenge.solutionHash || null,
                        solutionSalt: currentChallenge.solutionSalt || null,
                      },
                      null,
                      2
                    )}
                  </pre>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
