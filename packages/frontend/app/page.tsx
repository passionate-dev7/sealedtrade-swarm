"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001";

type Action = "BUY" | "SELL" | "HOLD";
interface AgentDecision {
  action: Action;
  confidence: number;
  reasoning: string;
  signals: string[];
  analysis: string;
}
interface AgentState {
  name: string;
  status: "idle" | "thinking" | "done";
  meta?: { label: string; strategy: string; color: string };
  decision?: AgentDecision;
}
interface RoundRecord {
  id: number;
  timestamp: number;
  decisions: { name: string; decision: AgentDecision }[];
  consensus: { reached: boolean; action: string };
}

const ACTION_COLORS: Record<Action, string> = {
  BUY: "text-emerald-400 bg-emerald-500/10 border-emerald-500/30",
  SELL: "text-red-400 bg-red-500/10 border-red-500/30",
  HOLD: "text-amber-400 bg-amber-500/10 border-amber-500/30",
};

export default function Dashboard() {
  const [agents, setAgents] = useState<Record<string, AgentState>>({
    alpha: { name: "alpha", status: "idle" },
    beta: { name: "beta", status: "idle" },
    gamma: { name: "gamma", status: "idle" },
  });
  const [votes, setVotes] = useState<number>(0);
  const [consensus, setConsensus] = useState<{ reached: boolean; action: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [history, setHistory] = useState<RoundRecord[]>([]);
  const [roundId, setRoundId] = useState(1);
  const eventSourceRef = useRef<EventSource | null>(null);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API}/history`);
      if (res.ok) setHistory(await res.json());
    } catch {}
  }, []);

  useEffect(() => { fetchHistory(); }, [fetchHistory]);

  const startRound = useCallback(() => {
    setRunning(true);
    setVotes(0);
    setConsensus(null);
    setAgents({
      alpha: { name: "alpha", status: "idle" },
      beta: { name: "beta", status: "idle" },
      gamma: { name: "gamma", status: "idle" },
    });

    const id = roundId;
    setRoundId((r) => r + 1);
    const es = new EventSource(`${API}/stream/${id}`);
    eventSourceRef.current = es;

    es.addEventListener("agent", (e) => {
      const data = JSON.parse(e.data);
      if (data.type === "agent_start") {
        setAgents((prev) => ({ ...prev, [data.agent]: { ...prev[data.agent], status: "thinking", meta: data.meta } }));
      } else if (data.type === "agent_thinking") {
        setAgents((prev) => ({ ...prev, [data.agent]: { ...prev[data.agent], status: "thinking" } }));
      } else if (data.type === "agent_done") {
        setAgents((prev) => ({ ...prev, [data.agent]: { ...prev[data.agent], status: "done", decision: data.decision } }));
      }
    });

    es.addEventListener("vote", (e) => {
      const data = JSON.parse(e.data);
      setVotes(data.total);
    });

    es.addEventListener("consensus", (e) => {
      const data = JSON.parse(e.data);
      setConsensus({ reached: true, action: data.action });
    });

    es.addEventListener("done", (e) => {
      const data = JSON.parse(e.data);
      if (!data.reached) setConsensus({ reached: false, action: data.action });
      setRunning(false);
      es.close();
      fetchHistory();
    });

    es.onerror = () => { setRunning(false); es.close(); };
  }, [roundId, fetchHistory]);

  // Performance stats from history
  const agentStats = ["alpha", "beta", "gamma"].map((name) => {
    const trades = history.flatMap((r) => r.decisions.filter((d) => d.name === name));
    const wins = trades.filter((t) => t.decision.confidence > 70).length;
    return { name, trades: trades.length, winRate: trades.length ? Math.round((wins / trades.length) * 100) : 0 };
  });

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <header className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SealedTrade Swarm</h1>
          <p className="text-zinc-500 text-sm">Multi-agent sealed inference with live consensus</p>
        </div>
        <ConnectButton />
      </header>

      {/* Consensus Progress */}
      <section className="mb-6 p-4 rounded-xl border border-zinc-800 bg-zinc-900/50">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs text-zinc-500 uppercase tracking-wider">Consensus Progress</span>
          <span className="text-xs font-mono text-zinc-400">{votes}/3 votes</span>
        </div>
        <div className="flex gap-2 mb-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`h-2 flex-1 rounded-full transition-all duration-500 ${i < votes ? "bg-emerald-500" : "bg-zinc-800"}`} />
          ))}
        </div>
        {consensus?.reached && (
          <div className="flex items-center gap-3 mt-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 animate-pulse">
            <div className="w-3 h-3 rounded-full bg-emerald-500" />
            <span className="font-bold text-emerald-400">CONSENSUS REACHED: {consensus.action}</span>
          </div>
        )}
        {consensus && !consensus.reached && (
          <div className="flex items-center gap-3 mt-2 p-3 rounded-lg bg-zinc-800 border border-zinc-700">
            <div className="w-3 h-3 rounded-full bg-zinc-500" />
            <span className="text-zinc-400">No consensus - agents disagree. Result: {consensus.action}</span>
          </div>
        )}
      </section>

      {/* Agent Cards */}
      <section className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">Agent Reasoning (Live)</h2>
          <button
            onClick={startRound}
            disabled={running}
            className="px-4 py-2 rounded-lg bg-emerald-600 text-sm font-medium hover:bg-emerald-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {running ? "Analyzing..." : "Start New Round"}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(["alpha", "beta", "gamma"] as const).map((name) => {
            const agent = agents[name];
            const meta = agent.meta || { label: name.charAt(0).toUpperCase() + name.slice(1), strategy: "—", color: "#666" };
            return (
              <div key={name} className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/50 flex flex-col min-h-[220px]">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full" style={{ background: meta.color }} />
                    <h3 className="font-semibold text-sm">{meta.label}</h3>
                  </div>
                  {agent.decision && (
                    <span className={`px-2 py-0.5 rounded border text-xs font-bold ${ACTION_COLORS[agent.decision.action]}`}>
                      {agent.decision.action}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 mb-2">{meta.strategy}</p>

                {agent.status === "idle" && <p className="text-xs text-zinc-600 italic flex-1">Waiting...</p>}
                {agent.status === "thinking" && (
                  <div className="flex-1 flex items-center gap-2">
                    <div className="flex gap-1">
                      <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                      <div className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                    </div>
                    <span className="text-xs text-zinc-400">Analyzing market data...</span>
                  </div>
                )}
                {agent.status === "done" && agent.decision && (
                  <div className="flex-1 space-y-2">
                    <p className="text-xs text-zinc-300 leading-relaxed">{agent.decision.analysis}</p>
                    {agent.decision.signals.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {agent.decision.signals.slice(0, 3).map((s, i) => (
                          <span key={i} className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">{s}</span>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center justify-between pt-1 border-t border-zinc-800">
                      <span className="text-[10px] text-zinc-500">Confidence</span>
                      <span className="text-xs font-mono text-zinc-200">{agent.decision.confidence}%</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Performance Leaderboard */}
      <section className="mb-6">
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3">Agent Performance</h2>
        <div className="grid grid-cols-3 gap-4">
          {agentStats.map((s) => (
            <div key={s.name} className="p-3 rounded-xl border border-zinc-800 bg-zinc-900/50 text-center">
              <p className="text-xs text-zinc-500 capitalize">{s.name}</p>
              <p className="text-lg font-bold font-mono">{s.trades}</p>
              <p className="text-[10px] text-zinc-500">trades | {s.winRate}% win rate</p>
            </div>
          ))}
        </div>
      </section>

      {/* Trade History */}
      <section>
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3">Round History</h2>
        <div className="rounded-xl border border-zinc-800 overflow-hidden">
          {history.length === 0 ? (
            <p className="p-4 text-sm text-zinc-600 text-center">No rounds yet. Start one above.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-zinc-900/80">
                <tr className="text-zinc-500 text-xs uppercase">
                  <th className="px-4 py-3 text-left">Round</th>
                  <th className="px-4 py-3 text-left">Consensus</th>
                  <th className="px-4 py-3 text-left">Votes</th>
                  <th className="px-4 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/50">
                {history.slice(0, 10).map((r) => (
                  <tr key={r.id} className="hover:bg-zinc-900/30">
                    <td className="px-4 py-3 font-mono">#{r.id}</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded border text-xs font-bold ${ACTION_COLORS[r.consensus.action as Action] || "text-zinc-400"}`}>
                        {r.consensus.reached ? r.consensus.action : "NO CONSENSUS"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-zinc-400">
                      {r.decisions.map((d) => d.decision.action).join(" / ")}
                    </td>
                    <td className="px-4 py-3 text-right text-zinc-500 text-xs">
                      {new Date(r.timestamp).toLocaleTimeString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
