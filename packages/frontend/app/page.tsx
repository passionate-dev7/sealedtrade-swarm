"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useReadContract } from "wagmi";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

const VAULT_ABI = [
  { name: "currentRound", type: "function", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
] as const;

const VAULT_ADDRESS = "0x66015f57ea89249285516bd9f48567c02654230a";

type Action = "BUY" | "SELL" | "HOLD";
interface AgentDecision { action: Action; confidence: number; reasoning: string; signals: string[]; analysis: string; storageCid?: string }
interface AgentState { name: string; status: "idle" | "thinking" | "done"; meta?: { label: string; strategy: string }; decision?: AgentDecision }
interface RoundRecord { id: number; timestamp: number; decisions: { name: string; decision: AgentDecision }[]; consensus: { reached: boolean; action: string; txHash?: string } }
interface AgentPerf { label: string; strategy: string; address: string; pnl: number; votes: number }
interface LeaderboardEntry { agent: string; label: string; strategy: string; color: string; winRate: number; wins: number; total: number; cumulativePnl: number; streak: number; recentTrades: { action: string; pnlPercent: number }[] }
interface ProofEvent { attestations: string[]; votes: { agent: string; action: string; confidence: number }[]; txHash: string; verificationUrl: string; consensusAction: string; roundId: number }
interface VerificationProofEvent { agentId: string; modelHash: string; inputHash: string; outputHash: string; teeProvider: string; teeRequestId: string; timestamp: number; proofHash: string }
interface RiskScore { score: number; level: "LOW" | "MEDIUM" | "HIGH"; factors: { name: string; contribution: number }[] }
interface DisagreementReport { summary: string; keyDisagreement: string }
interface EvolutionEvent { evolved: string; adoptedFrom: string; lesson: string; round: number }
interface PositionSizeEvent { tier: "WEAK" | "MEDIUM" | "STRONG"; vaultPercent: number; avgConfidence: number }
interface TimeframeData { agent: string; weights: { short: number; medium: number; long: number }; timeframes: { short: { bias: string; strength: number }; medium: { bias: string; strength: number }; long: { bias: string; strength: number }; weightedScore: number } | null }
interface BacktestSummary { totalReturn: number; sharpeRatio: number; maxDrawdown: number; winRate: number; totalRounds: number }
interface BacktestRound { round: number; action: string; confidence: number; pnl: number; cumulative: number; timestamp: number }
interface BacktestData { rounds: BacktestRound[]; summary: BacktestSummary }

function Timestamp({ ts }: { ts?: number }) {
  const t = ts ? new Date(ts) : new Date();
  return <span className="text-zinc-500 text-[10px]">{t.toLocaleTimeString()}</span>;
}

function Badge({ action }: { action: Action }) {
  const cls = action === "BUY" ? "text-emerald-500 border-emerald-500/40" : action === "SELL" ? "text-red-500 border-red-500/40" : "text-zinc-400 border-zinc-600";
  return <span className={`px-1.5 py-0.5 border text-[10px] font-bold uppercase ${cls}`}>{action}</span>;
}

function StrategyIcon({ strategy }: { strategy: string }) {
  const s = strategy.toLowerCase();
  if (s.includes("momentum")) return <span className="text-emerald-500 text-sm">⚡</span>;
  if (s.includes("contrarian")) return <span className="text-red-500 text-sm">↺</span>;
  if (s.includes("sentiment")) return <span className="text-blue-500 text-sm">◎</span>;
  return <span className="text-zinc-500 text-sm">●</span>;
}

function ThinkingDots() {
  return (
    <span className="inline-flex gap-0.5">
      <span className="thinking-dot w-1.5 h-1.5 rounded-full bg-emerald-500" />
      <span className="thinking-dot w-1.5 h-1.5 rounded-full bg-emerald-500" />
      <span className="thinking-dot w-1.5 h-1.5 rounded-full bg-emerald-500" />
    </span>
  );
}

const ZG_STACK = [
  { label: "Private Computer", detail: "TEE inference" },
  { label: "Storage", detail: "reasoning traces" },
  { label: "Chain", detail: "consensus votes" },
  { label: "Agent ID", detail: "ERC-7857" },
  { label: "0GM-1.0-35B-A3B", detail: "model" },
];

export default function Dashboard() {
  const [howOpen, setHowOpen] = useState(false);
  const [agents, setAgents] = useState<Record<string, AgentState>>({ alpha: { name: "alpha", status: "idle" }, beta: { name: "beta", status: "idle" }, gamma: { name: "gamma", status: "idle" } });
  const [votes, setVotes] = useState(0);
  const [consensus, setConsensus] = useState<{ reached: boolean; action: string; txHash?: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<RoundRecord[]>([]);
  const [roundId, setRoundId] = useState(1);
  const [marketData, setMarketData] = useState<{ price: number; change24h: number; rsi: number; volume: string; timestamp: number } | null>(null);
  const [storageCid, setStorageCid] = useState<string>("");
  const [agentPerf, setAgentPerf] = useState<AgentPerf[]>([]);
  const [leaderboardData, setLeaderboardData] = useState<LeaderboardEntry[]>([]);
  const [proof, setProof] = useState<ProofEvent | null>(null);
  const [verificationProofs, setVerificationProofs] = useState<VerificationProofEvent[]>([]);
  const [riskScore, setRiskScore] = useState<RiskScore | null>(null);
  const [disagreement, setDisagreement] = useState<DisagreementReport | null>(null);
  const [evolution, setEvolution] = useState<EvolutionEvent | null>(null);
  const [positionSize, setPositionSize] = useState<PositionSizeEvent | null>(null);
  const [timeframeData, setTimeframeData] = useState<TimeframeData[]>([]);
  const [backtest, setBacktest] = useState<BacktestData | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const [consensusFlash, setConsensusFlash] = useState(false);
  const [strategyCids, setStrategyCids] = useState<string[]>([]);
  const [mintModalOpen, setMintModalOpen] = useState(false);
  const esRef = useRef<EventSource | null>(null);

  const { data: currentRound } = useReadContract({ address: VAULT_ADDRESS as `0x${string}`, abi: VAULT_ABI, functionName: "currentRound" });

  const fetchHistory = useCallback(async () => {
    try { const r = await fetch(`${API}/history`); if (r.ok) setHistory(await r.json()); } catch {}
  }, []);

  const fetchAgents = useCallback(async () => {
    try { const r = await fetch(`${API}/agents`); if (r.ok) setAgentPerf(await r.json()); } catch {}
    try { const r = await fetch(`${API}/leaderboard`); if (r.ok) setLeaderboardData(await r.json()); } catch {}
    try { const r = await fetch(`${API}/backtest`); if (r.ok) setBacktest(await r.json()); } catch {}
  }, []);

  const fetchStrategies = useCallback(async () => {
    try { const r = await fetch(`${API}/strategies`); if (r.ok) { const d = await r.json(); setStrategyCids((d.strategies || []).slice(-5).map((s: { cid: string }) => s.cid)); } } catch {}
  }, []);

  useEffect(() => { fetchHistory(); fetchAgents(); fetchStrategies(); }, [fetchHistory, fetchAgents, fetchStrategies]);

  // Check backend connectivity
  useEffect(() => {
    const check = () => fetch(`${API}/`).then(() => setConnected(true)).catch(() => setConnected(false));
    check();
    const iv = setInterval(check, 10000);
    return () => clearInterval(iv);
  }, []);

  const startRound = useCallback(() => {
    setRunning(true);
    setVotes(0);
    setConsensus(null);
    setStorageCid("");
    setProof(null);
    setVerificationProofs([]);
    setRiskScore(null);
    setDisagreement(null);
    setEvolution(null);
    setPositionSize(null);
    setTimeframeData([]);
    setAgents({ alpha: { name: "alpha", status: "idle" }, beta: { name: "beta", status: "idle" }, gamma: { name: "gamma", status: "idle" } });

    const id = roundId;
    setRoundId((r) => r + 1);
    const es = new EventSource(`${API}/stream/${id}`);
    esRef.current = es;

    es.addEventListener("market", (e) => {
      const d = JSON.parse(e.data);
      setMarketData(d.data);
    });

    es.addEventListener("agent", (e) => {
      const d = JSON.parse(e.data);
      if (d.type === "agent_start") setAgents((p) => ({ ...p, [d.agent]: { ...p[d.agent], status: "thinking", meta: d.meta } }));
      else if (d.type === "agent_thinking") setAgents((p) => ({ ...p, [d.agent]: { ...p[d.agent], status: "thinking" } }));
      else if (d.type === "agent_done") setAgents((p) => ({ ...p, [d.agent]: { ...p[d.agent], status: "done", decision: d.decision } }));
    });

    es.addEventListener("vote", (e) => { setVotes(JSON.parse(e.data).total); });
    es.addEventListener("consensus", (e) => { const d = JSON.parse(e.data); setConsensus({ reached: true, action: d.action }); setConsensusFlash(true); setTimeout(() => setConsensusFlash(false), 2500); });
    es.addEventListener("storage", (e) => { const d = JSON.parse(e.data); if (d.cid) setStorageCid(d.cid); });
    es.addEventListener("proof", (e) => { setProof(JSON.parse(e.data)); });
    es.addEventListener("verification_proof", (e) => { setVerificationProofs((p) => [...p, JSON.parse(e.data)]); });
    es.addEventListener("risk", (e) => { setRiskScore(JSON.parse(e.data)); });
    es.addEventListener("position_size", (e) => { setPositionSize(JSON.parse(e.data)); });
    es.addEventListener("timeframe", (e) => { setTimeframeData(JSON.parse(e.data).agents); });
    es.addEventListener("disagreement", (e) => { setDisagreement(JSON.parse(e.data)); });
    es.addEventListener("evolution", (e) => { setEvolution(JSON.parse(e.data)); });

    es.addEventListener("done", (e) => {
      const d = JSON.parse(e.data);
      if (!d.reached) setConsensus({ reached: false, action: d.action });
      setRunning(false);
      es.close();
      fetchHistory();
      fetchAgents();
    });

    es.onerror = () => { setRunning(false); es.close(); };
  }, [roundId, fetchHistory, fetchAgents]);

  return (
    <div className={`h-screen flex flex-col overflow-hidden ${consensusFlash ? "green-pulse" : ""}`}>
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-2 border-b border-zinc-800 bg-zinc-900/80 shrink-0">
        <div className="flex items-center gap-4">
          <span className="text-sm font-bold tracking-tight text-amber-400">SealedTrade</span>
          <span className="text-[10px] text-zinc-500 border border-zinc-700 px-1.5 py-0.5">SWARM v0.1</span>
          <span className="text-[10px] text-zinc-500">Round #{currentRound?.toString() || roundId}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className={`w-2 h-2 rounded-full ${connected === true ? "bg-emerald-500" : connected === false ? "bg-red-500" : "bg-zinc-600"}`} title={connected ? "Connected" : "Disconnected"} />
          <Timestamp />
          <ConnectButton showBalance={false} chainStatus="icon" accountStatus="address" />
        </div>
      </header>

      {/* Market Strip */}
      {connected === false && (
        <div className="px-4 py-2 bg-red-950/50 border-b border-red-900 text-[11px] text-red-400">
          Backend offline - start with: <code className="text-red-300">cd packages/backend && npm run dev</code>
        </div>
      )}
      <div className="flex items-center gap-6 px-4 py-1.5 border-b border-zinc-800 bg-zinc-900/40 text-[11px] shrink-0">
        <span className="text-zinc-500">ETH/USD</span>
        {marketData ? (
          <>
            <span className="text-zinc-100 font-bold">${marketData.price.toLocaleString()}</span>
            <span className={marketData.change24h < 0 ? "text-red-500" : "text-emerald-500"}>{marketData.change24h >= 0 ? "+" : ""}{marketData.change24h}%</span>
            <span className="text-zinc-500">RSI {marketData.rsi}</span>
            <span className="text-zinc-500">Vol: {marketData.volume}</span>
          </>
        ) : (
          <span className="text-zinc-600">awaiting data...</span>
        )}
        <div className="ml-auto">
          <button onClick={startRound} disabled={running} className="px-3 py-1 text-[10px] font-bold uppercase border border-zinc-600 hover:border-emerald-500 hover:text-emerald-500 transition-colors disabled:opacity-30 disabled:cursor-not-allowed">
            {running ? "running..." : "new round"}
          </button>
        </div>
      </div>

      {/* How It Works */}
      <div className="border-b border-zinc-800 shrink-0">
        <button onClick={() => setHowOpen(!howOpen)} className="w-full flex items-center gap-2 px-4 py-1.5 text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors">
          <span className={`transition-transform ${howOpen ? "rotate-90" : ""}`}>▶</span>
          <span className="uppercase font-bold">How It Works</span>
        </button>
        {howOpen && (
          <div className="px-6 pb-2 space-y-1 text-[11px] text-zinc-400">
            <p>&#x2022; 3 AI agents analyze markets independently inside TEE</p>
            <p>&#x2022; Consensus required: 2/3 must agree before any trade executes</p>
            <p>&#x2022; Every decision is verifiable on 0G Chain with TEE attestation</p>
          </div>
        )}
      </div>

      {/* Main Grid */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Agents + Consensus */}
        <div className="flex-1 flex flex-col overflow-hidden border-r border-zinc-800">
          {/* Agent Panels */}
          <div className="grid grid-cols-3 divide-x divide-zinc-800 border-b border-zinc-800 shrink-0">
            {(["alpha", "beta", "gamma"] as const).map((name) => {
              const a = agents[name];
              const meta = a.meta || { label: name.charAt(0).toUpperCase() + name.slice(1), strategy: "—" };
              const lb = leaderboardData.find((l) => l.label.toLowerCase() === meta.label.toLowerCase());
              return (
                <div key={name} className="p-3 min-h-[200px] flex flex-col">
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <StrategyIcon strategy={meta.strategy} />
                      <span className="text-[11px] font-bold uppercase">{meta.label}</span>
                      {lb && lb.streak >= 2 && <span className="text-[10px] text-amber-400">🔥x{lb.streak}</span>}
                    </div>
                    {a.decision && <Badge action={a.decision.action} />}
                  </div>
                  <span className="text-[9px] text-zinc-500 mb-1">{meta.strategy}</span>
                  {/* Win rate mini bar */}
                  {lb && lb.total > 0 && (
                    <div className="flex items-center gap-1.5 mb-2">
                      <div className="w-16 h-1 bg-zinc-800 overflow-hidden rounded-full">
                        <div className="h-full bg-emerald-500/80 rounded-full" style={{ width: `${lb.winRate}%` }} />
                      </div>
                      <span className="text-[8px] text-zinc-500">{lb.winRate}% WR</span>
                    </div>
                  )}

                  {a.status === "idle" && <p className="text-[10px] text-zinc-600 flex-1">idle</p>}
                  {a.status === "thinking" && (
                    <div className="flex-1 flex items-start gap-1.5">
                      <ThinkingDots />
                      <span className="text-[10px] text-zinc-400">analyzing...</span>
                    </div>
                  )}
                  {a.status === "done" && a.decision && (
                    <div className="flex-1 flex flex-col gap-1.5 overflow-hidden">
                      <p className="text-[10px] text-zinc-300 leading-relaxed line-clamp-4">{a.decision.analysis}</p>
                      {a.decision.signals.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {a.decision.signals.slice(0, 3).map((s, i) => (
                            <span key={i} className="text-[9px] text-zinc-500">[{s}]</span>
                          ))}
                        </div>
                      )}
                      <div className="mt-auto pt-1 border-t border-zinc-800 flex items-center justify-between">
                        <span className="text-[9px] text-zinc-500">conf</span>
                        <div className="flex items-center gap-1.5">
                          <div className="w-16 h-1 bg-zinc-800 overflow-hidden">
                            <div className="h-full bg-emerald-500" style={{ width: `${a.decision.confidence}%` }} />
                          </div>
                          <span className="text-[10px] text-zinc-300">{a.decision.confidence}%</span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Consensus Meter */}
          <div className="px-4 py-2 border-b border-zinc-800 shrink-0">
            <div className="flex items-center gap-3">
              <span className="text-[9px] text-zinc-500 uppercase">consensus</span>
              <div className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <div key={i} className={`w-6 h-1.5 ${i < votes ? "bg-emerald-500" : "bg-zinc-800"} transition-all`} />
                ))}
              </div>
              <span className="text-[10px] text-zinc-400">{votes}/3</span>
              {consensus?.reached && (
                <>
                  <span className="text-[10px] font-bold text-emerald-500 ml-2">CONSENSUS: {consensus.action}</span>
                  {consensusFlash && (
                    <span className="consensus-flash text-[10px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/40 px-2 py-0.5 ml-2">
                      TRADE EXECUTED
                    </span>
                  )}
                </>
              )}
              {consensus && !consensus.reached && (
                <span className="text-[10px] text-zinc-500 ml-2">NO CONSENSUS - {consensus.action}</span>
              )}
              {/* Risk Score Meter */}
              {riskScore && (
                <div className="flex items-center gap-1.5 ml-3">
                  <span className="text-[9px] text-zinc-500">RISK</span>
                  <div className="w-12 h-1.5 bg-zinc-800 overflow-hidden">
                    <div className={`h-full transition-all ${riskScore.level === "LOW" ? "bg-emerald-500" : riskScore.level === "MEDIUM" ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${riskScore.score}%` }} />
                  </div>
                  <span className={`text-[9px] font-bold ${riskScore.level === "LOW" ? "text-emerald-500" : riskScore.level === "MEDIUM" ? "text-amber-500" : "text-red-500"}`}>{riskScore.score}</span>
                </div>
              )}
              {/* Position Sizing */}
              {positionSize && (
                <div className="flex items-center gap-1.5 ml-3">
                  <span className="text-[9px] text-zinc-500">SIZE</span>
                  <span className={`text-[9px] font-bold px-1.5 py-0.5 border ${positionSize.tier === "STRONG" ? "text-emerald-400 border-emerald-500/40 bg-emerald-950/30" : positionSize.tier === "MEDIUM" ? "text-amber-400 border-amber-500/40 bg-amber-950/30" : "text-zinc-400 border-zinc-600 bg-zinc-900/30"}`}>
                    {positionSize.vaultPercent}% VAULT
                  </span>
                  <span className="text-[8px] text-zinc-500">({positionSize.tier})</span>
                </div>
              )}
              {storageCid && (
                <span className="text-[9px] text-zinc-600 ml-auto truncate max-w-[180px]" title={storageCid}>0G: {storageCid.slice(0, 12)}...</span>
              )}
            </div>
            {/* Tx Hash after consensus */}
            {consensus?.reached && proof?.txHash && (
              <div className="mt-1 flex items-center gap-2">
                <span className="text-[9px] text-zinc-500">TX:</span>
                <a href={`https://chainscan-newton.0g.ai/tx/${proof.txHash}`} target="_blank" rel="noopener noreferrer" className="text-[9px] text-emerald-500 hover:underline truncate">
                  {proof.txHash.slice(0, 20)}...
                </a>
                <a
                  href={`https://zeroproof.vercel.app/attest?prompt=${encodeURIComponent(`SealedTrade consensus round #${roundId}: ${consensus.action} decision by swarm agents`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[9px] px-1.5 py-0.5 border border-blue-500/40 text-blue-400 hover:bg-blue-500/10 transition-colors"
                >
                  Prove on ZeroProof →
                </a>
              </div>
            )}
            {/* Disagreement Report */}
            {disagreement && (
              <div className="mt-1.5 px-2 py-1 border border-amber-500/30 bg-amber-950/20 text-[10px]">
                <span className="text-amber-500 font-bold">DISAGREEMENT:</span>{" "}
                <span className="text-zinc-300">{disagreement.keyDisagreement}</span>
              </div>
            )}
            {/* Evolution Event */}
            {evolution && (
              <div className="mt-1.5 px-2 py-1 border border-purple-500/30 bg-purple-950/20 text-[10px]">
                <span className="text-purple-400 font-bold">EVOLVED:</span>{" "}
                <span className="text-zinc-300">Agent {evolution.evolved} adopted strategy from {evolution.adoptedFrom} at round {evolution.round}</span>
              </div>
            )}
            {/* Multi-Timeframe Breakdown */}
            {timeframeData.length > 0 && timeframeData.some((t) => t.timeframes) && (
              <div className="mt-1.5 grid grid-cols-3 gap-1">
                {timeframeData.map((t) => (
                  <div key={t.agent} className="px-2 py-1 border border-zinc-700/50 bg-zinc-900/50 text-[9px]">
                    <span className="text-zinc-400 font-bold uppercase">{t.agent}</span>
                    {t.timeframes && (
                      <div className="mt-0.5 space-y-0.5">
                        <div className="flex justify-between"><span className="text-zinc-500">1h</span><span className={t.timeframes.short.bias === "bullish" ? "text-emerald-500" : t.timeframes.short.bias === "bearish" ? "text-red-500" : "text-zinc-500"}>{t.timeframes.short.bias} {t.timeframes.short.strength}%</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">4h</span><span className={t.timeframes.medium.bias === "bullish" ? "text-emerald-500" : t.timeframes.medium.bias === "bearish" ? "text-red-500" : "text-zinc-500"}>{t.timeframes.medium.bias} {t.timeframes.medium.strength}%</span></div>
                        <div className="flex justify-between"><span className="text-zinc-500">1d</span><span className={t.timeframes.long.bias === "bullish" ? "text-emerald-500" : t.timeframes.long.bias === "bearish" ? "text-red-500" : "text-zinc-500"}>{t.timeframes.long.bias} {t.timeframes.long.strength}%</span></div>
                        <div className="flex justify-between border-t border-zinc-800 pt-0.5"><span className="text-zinc-500">score</span><span className={t.timeframes.weightedScore > 0 ? "text-emerald-400" : t.timeframes.weightedScore < 0 ? "text-red-400" : "text-zinc-400"}>{t.timeframes.weightedScore > 0 ? "+" : ""}{t.timeframes.weightedScore}</span></div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* History Table */}
          <div className="flex-1 overflow-auto">
            <table className="w-full text-[10px]">
              <thead className="sticky top-0 bg-zinc-900 border-b border-zinc-800">
                <tr className="text-zinc-500 uppercase">
                  <th className="px-3 py-2 text-left">Round</th>
                  <th className="px-3 py-2 text-left">Consensus</th>
                  <th className="px-3 py-2 text-left">Conf</th>
                  <th className="px-3 py-2 text-left">Votes</th>
                  <th className="px-3 py-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {history.length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-center text-zinc-600">no rounds</td></tr>
                ) : history.slice(0, 10).map((r) => {
                  const avgConf = r.decisions.length ? Math.round(r.decisions.reduce((s, d) => s + d.decision.confidence, 0) / r.decisions.length) : 0;
                  return (
                    <tr key={r.id} className="hover:bg-zinc-900/50">
                      <td className="px-3 py-1.5">#{r.id}</td>
                      <td className="px-3 py-1.5"><Badge action={r.consensus.action as Action} /></td>
                      <td className="px-3 py-1.5 text-zinc-400">{avgConf}%</td>
                      <td className="px-3 py-1.5 text-zinc-500">{r.decisions.map((d) => d.decision.action[0]).join("/")}</td>
                      <td className="px-3 py-1.5 text-right text-zinc-500">{new Date(r.timestamp).toLocaleTimeString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Sidebar: Leaderboard + Proof */}
        <div className="w-56 flex flex-col overflow-hidden bg-zinc-900/30">
          {/* Swarm Health */}
          <div className="px-3 py-2 border-b border-zinc-800">
            <span className="text-[9px] text-zinc-500 uppercase block mb-1">swarm health</span>
            {(() => {
              const agentsDone = Object.values(agents).filter((a) => a.status === "done").length;
              const totalRounds = history.length;
              const consensusRounds = history.filter((r) => r.consensus.reached).length;
              const rate = totalRounds > 0 ? (consensusRounds / totalRounds) * 100 : 0;
              const allResponding = connected && agentsDone === 3;
              const color = allResponding && rate > 60 ? "bg-emerald-500" : rate >= 40 ? "bg-amber-500" : "bg-red-500";
              const label = allResponding && rate > 60 ? "HEALTHY" : rate >= 40 ? "DEGRADED" : "CRITICAL";
              return (
                <div className="flex items-center gap-2">
                  <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                  <span className="text-[10px] text-zinc-300 font-bold">{label}</span>
                  <span className="text-[9px] text-zinc-500 ml-auto">{rate.toFixed(0)}% consensus</span>
                </div>
              );
            })()}
          </div>

          {/* Strategy Vault */}
          <div className="px-3 py-2 border-b border-zinc-800">
            <span className="text-[9px] text-zinc-500 uppercase block mb-1">strategy vault</span>
            {(() => {
              const totalRounds = history.length;
              const wins = history.filter((r) => r.consensus.reached).length;
              const winRate = totalRounds > 0 ? ((wins / totalRounds) * 100).toFixed(0) : "0";
              const totalPnl = leaderboardData.reduce((s, l) => s + l.cumulativePnl, 0);
              return (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-3 gap-1 text-[9px]">
                    <div><span className="text-zinc-500 block">PnL</span><span className={`font-bold ${totalPnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>{totalPnl >= 0 ? "+" : ""}{totalPnl.toFixed(1)}%</span></div>
                    <div><span className="text-zinc-500 block">Rounds</span><span className="text-zinc-300 font-bold">{totalRounds}</span></div>
                    <div><span className="text-zinc-500 block">Win</span><span className="text-zinc-300 font-bold">{winRate}%</span></div>
                  </div>
                  <button onClick={() => setMintModalOpen(true)} className="w-full px-2 py-1.5 text-[9px] font-bold uppercase border border-purple-500/50 text-purple-400 hover:bg-purple-950/30 transition-colors">
                    Mint Strategy iNFT
                  </button>
                  {strategyCids.length > 0 && (
                    <div className="space-y-0.5">
                      <span className="text-[8px] text-zinc-500">Recent CIDs:</span>
                      {strategyCids.map((cid, i) => (
                        <div key={i} className="text-[8px] text-zinc-600 truncate" title={cid}>{cid.slice(0, 20)}...</div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="px-3 py-2 border-b border-zinc-800">
            <span className="text-[9px] text-zinc-500 uppercase">agent leaderboard</span>
          </div>
          <div className="flex-1 overflow-auto">
            {leaderboardData.length === 0 && agentPerf.length === 0 ? (
              <p className="px-3 py-4 text-[10px] text-zinc-600">run a round to populate...</p>
            ) : (leaderboardData.length > 0 ? leaderboardData : agentPerf.map((a) => ({ agent: a.address, label: a.label, strategy: a.strategy, color: "#10b981", winRate: 0, wins: 0, total: a.votes, cumulativePnl: a.pnl, streak: 0, recentTrades: [] }))).map((a, i) => (
              <div key={a.agent} className="px-3 py-2 border-b border-zinc-800/50">
                <div className="flex items-center justify-between mb-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold" style={{ color: a.color }}>#{i + 1} {a.label}</span>
                    {a.streak >= 2 && <span className="text-[8px] text-amber-500">🔥{a.streak}</span>}
                  </div>
                  <span className="text-[9px] text-zinc-500">{a.strategy}</span>
                </div>
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-zinc-400">WR: {a.winRate}%</span>
                  <span className={`font-bold ${a.cumulativePnl >= 0 ? "text-emerald-500" : "text-red-500"}`}>
                    {a.cumulativePnl >= 0 ? "+" : ""}{a.cumulativePnl.toFixed(1)}%
                  </span>
                </div>
                {a.recentTrades && a.recentTrades.length > 0 && (
                  <div className="flex gap-1 mt-1">
                    {a.recentTrades.map((t, j) => (
                      <span key={j} className={`text-[8px] px-1 border ${t.pnlPercent >= 0 ? "text-emerald-500 border-emerald-500/30" : "text-red-500 border-red-500/30"}`}>
                        {t.action[0]}{t.pnlPercent >= 0 ? "+" : ""}{t.pnlPercent.toFixed(1)}%
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Backtest Performance */}
          {backtest && (
            <div className="border-t border-zinc-800 px-3 py-2">
              <span className="text-[9px] text-zinc-500 uppercase block mb-1">backtest (20 rounds)</span>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[9px] mb-2">
                <div><span className="text-zinc-500">Return:</span> <span className={backtest.summary.totalReturn >= 0 ? "text-emerald-400" : "text-red-400"}>{backtest.summary.totalReturn >= 0 ? "+" : ""}{backtest.summary.totalReturn}%</span></div>
                <div><span className="text-zinc-500">Sharpe:</span> <span className="text-zinc-300">{backtest.summary.sharpeRatio}</span></div>
                <div><span className="text-zinc-500">Win Rate:</span> <span className="text-zinc-300">{backtest.summary.winRate}%</span></div>
                <div><span className="text-zinc-500">Max DD:</span> <span className="text-red-400">-{backtest.summary.maxDrawdown}%</span></div>
              </div>
              {/* Mini Equity Curve */}
              <div className="h-12 flex items-end gap-px">
                {backtest.rounds.map((r, i) => {
                  const max = Math.max(...backtest.rounds.map((x) => Math.abs(x.cumulative)), 1);
                  const height = Math.max(2, Math.abs(r.cumulative) / max * 40);
                  return (
                    <div key={i} className="flex-1 flex flex-col justify-end">
                      <div className={`w-full rounded-sm ${r.cumulative >= 0 ? "bg-emerald-500/70" : "bg-red-500/70"}`} style={{ height: `${height}px` }} title={`R${r.round}: ${r.cumulative}%`} />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Proof Trail */}
          {proof && (
            <div className="border-t border-zinc-800 px-3 py-2">
              <span className="text-[9px] text-zinc-500 uppercase block mb-1">consensus proof</span>
              <div className="space-y-1">
                <div className="text-[9px] text-zinc-400">TEE Attestations:</div>
                {proof.attestations.map((h, i) => (
                  <div key={i} className="text-[8px] text-zinc-600 truncate">{h.slice(0, 20)}...</div>
                ))}
                <a href={proof.verificationUrl} target="_blank" rel="noopener noreferrer" className="text-[9px] text-emerald-500 hover:underline block mt-1">
                  Verify on Explorer →
                </a>
              </div>
            </div>
          )}

          {/* ERC-7857 Verification Proofs */}
          {verificationProofs.length > 0 && (
            <div className="border-t border-zinc-800 px-3 py-2">
              <span className="text-[9px] text-zinc-500 uppercase block mb-1">erc-7857 proofs</span>
              <div className="space-y-1.5">
                {verificationProofs.map((vp, i) => (
                  <div key={i} className="space-y-0.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-zinc-300">{vp.agentId}</span>
                      <span className="text-[8px] text-zinc-600">{vp.teeProvider.slice(0, 10)}</span>
                    </div>
                    <div className="text-[8px] text-zinc-500 truncate" title={vp.proofHash}>{vp.proofHash.slice(0, 22)}...</div>
                    <a href={`https://chainscan-newton.0g.ai/tx/${vp.proofHash}`} target="_blank" rel="noopener noreferrer" className="text-[8px] text-emerald-500 hover:underline">
                      Verify →
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mint Strategy iNFT Modal */}
      {mintModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70" onClick={() => setMintModalOpen(false)}>
          <div className="bg-zinc-900 border border-purple-500/40 p-5 max-w-sm w-full mx-4 space-y-3" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-purple-400">Mint Strategy iNFT</h3>
            <p className="text-[11px] text-zinc-300">This would mint the swarm&apos;s strategy as an ERC-7857 iNFT on 0G Chain</p>
            <div className="space-y-1.5 text-[10px]">
              <div className="flex justify-between"><span className="text-zinc-500">Strategy Hash</span><span className="text-zinc-300 font-mono">0x{Array.from({length: 8}, () => Math.floor(Math.random()*16).toString(16)).join("")}...</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Total PnL</span><span className="text-emerald-400">{leaderboardData.reduce((s, l) => s + l.cumulativePnl, 0).toFixed(1)}%</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Rounds</span><span className="text-zinc-300">{history.length}</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Model</span><span className="text-zinc-300">0GM-1.0-35B-A3B</span></div>
              <div className="flex justify-between"><span className="text-zinc-500">Provenance</span><span className="text-zinc-300">TEE-attested</span></div>
            </div>
            <p className="text-[10px] text-zinc-400 border-t border-zinc-700 pt-2">The strategy iNFT can be rented by other agents for passive income</p>
            <button onClick={() => setMintModalOpen(false)} className="w-full px-3 py-1.5 text-[10px] font-bold uppercase border border-zinc-600 text-zinc-400 hover:text-zinc-200 transition-colors">Close</button>
          </div>
        </div>
      )}

      {/* 0G Stack Indicator */}
      <footer className="flex items-center gap-4 px-4 py-1.5 border-t border-zinc-800 bg-zinc-900/80 shrink-0">
        <span className="text-[9px] text-zinc-500 uppercase font-bold">0G Stack</span>
        {ZG_STACK.map((item) => (
          <div key={item.label} className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span className="text-[9px] text-zinc-400">{item.label}</span>
            <span className="text-[8px] text-zinc-600">({item.detail})</span>
          </div>
        ))}
      </footer>
    </div>
  );
}
