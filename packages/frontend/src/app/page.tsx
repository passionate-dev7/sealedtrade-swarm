"use client";

import { ConnectButton } from "@rainbow-me/rainbowkit";
import { useReadContract, useWriteContract } from "wagmi";
import { CONSENSUS_VAULT_ADDRESS, consensusVaultAbi } from "./abi";

const AGENTS = [
  { name: "Alpha Momentum", strategy: "Trend Following", vote: "BUY" as const, confidence: 87, attestation: "0x7a3f...c91d" },
  { name: "Beta Mean-Rev", strategy: "Mean Reversion", vote: "BUY" as const, confidence: 76, attestation: "0x4b2e...a83f" },
  { name: "Gamma Volatility", strategy: "Vol Arbitrage", vote: "HOLD" as const, confidence: 62, attestation: "0x9d1c...f47b" },
];

const HISTORY = [
  { round: 4, action: "BUY", pnl: "+2.4%", timestamp: "2025-01-14 22:30" },
  { round: 3, action: "SELL", pnl: "+1.1%", timestamp: "2025-01-14 21:00" },
  { round: 2, action: "HOLD", pnl: "0.0%", timestamp: "2025-01-14 19:30" },
  { round: 1, action: "BUY", pnl: "-0.3%", timestamp: "2025-01-14 18:00" },
];

function VoteBadge({ vote }: { vote: string }) {
  const colors = {
    BUY: "bg-emerald-500/20 text-emerald-400 border-emerald-500/30",
    SELL: "bg-red-500/20 text-red-400 border-red-500/30",
    HOLD: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  };
  return (
    <span className={`px-2 py-0.5 rounded border text-xs font-semibold ${colors[vote as keyof typeof colors]}`}>
      {vote}
    </span>
  );
}

export default function Dashboard() {
  const { writeContract } = useWriteContract();

  const { data: roundVotes } = useReadContract({
    address: CONSENSUS_VAULT_ADDRESS,
    abi: consensusVaultAbi,
    functionName: "getRoundVotes",
    args: [BigInt(5)],
  });

  const handleCreateRound = () => {
    writeContract({
      address: CONSENSUS_VAULT_ADDRESS,
      abi: consensusVaultAbi,
      functionName: "createRound",
      args: ["0x0000000000000000000000000000000000000000000000000000000000000001"],
    });
  };

  const handleExecute = () => {
    writeContract({
      address: CONSENSUS_VAULT_ADDRESS,
      abi: consensusVaultAbi,
      functionName: "executeIfConsensus",
      args: [BigInt(5)],
    });
  };

  const buyCount = AGENTS.filter((a) => a.vote === "BUY").length;
  const avgConfidence = Math.round(AGENTS.filter((a) => a.vote === "BUY").reduce((s, a) => s + a.confidence, 0) / buyCount);
  const hasConsensus = buyCount >= 2;

  return (
    <div className="max-w-5xl mx-auto px-4 py-8">
      {/* Header */}
      <header className="flex items-center justify-between mb-10">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">SealedTrade Swarm</h1>
          <p className="text-zinc-500 text-sm">Multi-agent consensus trading via TEE</p>
        </div>
        <ConnectButton />
      </header>

      {/* Round Status */}
      <section className="mb-8 p-4 rounded-xl border border-zinc-800 bg-zinc-900/50">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-zinc-500 uppercase tracking-wider">Current Round</p>
            <p className="text-lg font-mono font-bold">#5</p>
          </div>
          <div className="text-right">
            <p className="text-xs text-zinc-500 uppercase tracking-wider">Market Data Hash</p>
            <p className="text-sm font-mono text-zinc-400">0x8f2a...3b7e</p>
          </div>
        </div>
      </section>

      {/* Agent Cards */}
      <section className="mb-8">
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3">Agent Votes</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {AGENTS.map((agent) => (
            <div key={agent.name} className="p-4 rounded-xl border border-zinc-800 bg-zinc-900/50">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-semibold text-sm">{agent.name}</h3>
                <VoteBadge vote={agent.vote} />
              </div>
              <p className="text-xs text-zinc-500 mb-1">{agent.strategy}</p>
              <div className="flex items-center justify-between mt-3">
                <span className="text-xs text-zinc-400">Confidence: <span className="text-zinc-100 font-mono">{agent.confidence}%</span></span>
                <span className="text-xs font-mono text-zinc-600">{agent.attestation}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Consensus Indicator */}
      <section className="mb-8 p-4 rounded-xl border border-zinc-800 bg-zinc-900/50">
        {hasConsensus ? (
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-emerald-500 animate-pulse" />
            <p className="font-semibold">
              Consensus: <span className="text-emerald-400">BUY</span>{" "}
              <span className="text-zinc-400 font-normal text-sm">({buyCount}/3 agents, avg {avgConfidence}% confidence)</span>
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className="w-3 h-3 rounded-full bg-zinc-600" />
            <p className="text-zinc-400">No consensus yet</p>
          </div>
        )}
      </section>

      {/* Actions */}
      <section className="mb-10 flex gap-3">
        <button onClick={handleCreateRound} className="px-4 py-2 rounded-lg bg-zinc-800 border border-zinc-700 text-sm font-medium hover:bg-zinc-700 transition-colors">
          Create New Round
        </button>
        <button onClick={handleExecute} className="px-4 py-2 rounded-lg bg-emerald-600 text-sm font-medium hover:bg-emerald-500 transition-colors disabled:opacity-50" disabled={!hasConsensus}>
          Execute Trade
        </button>
      </section>

      {/* Trade History */}
      <section>
        <h2 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider mb-3">Trade History</h2>
        <div className="rounded-xl border border-zinc-800 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-zinc-900/80">
              <tr className="text-zinc-500 text-xs uppercase">
                <th className="px-4 py-3 text-left">Round</th>
                <th className="px-4 py-3 text-left">Action</th>
                <th className="px-4 py-3 text-right">PnL</th>
                <th className="px-4 py-3 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/50">
              {HISTORY.map((h) => (
                <tr key={h.round} className="hover:bg-zinc-900/30">
                  <td className="px-4 py-3 font-mono">#{h.round}</td>
                  <td className="px-4 py-3"><VoteBadge vote={h.action} /></td>
                  <td className={`px-4 py-3 text-right font-mono ${h.pnl.startsWith("+") ? "text-emerald-400" : h.pnl.startsWith("-") ? "text-red-400" : "text-zinc-400"}`}>{h.pnl}</td>
                  <td className="px-4 py-3 text-right text-zinc-500">{h.timestamp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
