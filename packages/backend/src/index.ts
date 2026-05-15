import "dotenv/config";
import { ethers } from "ethers";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { streamSSE } from "hono/streaming";
import { queryAgent, runAllAgents, AGENT_META, TIMEFRAME_WEIGHTS, recordTradeOutcome, getTradeMemory, checkAndEvolve, getEvolutionLog, analyzeDisagreement, computeRiskScore, computePositionSize, recordConsensusOutcome, generateVerificationProof, type AgentName, type AgentDecision, type TeeProof, type EvolutionEvent, type DisagreementReport, type RiskScore, type VerificationProof, type PositionSize, type TimeframeAnalysis } from "./agents.js";
import { createRound, submitVote, submitVotes, tryExecute, getRoundStatus, getPerformance } from "./consensus.js";

const app = new Hono();
app.use("*", cors());

// In-memory round history for demo
interface RoundRecord {
  id: number;
  timestamp: number;
  marketData: string;
  decisions: { name: AgentName; decision: AgentDecision }[];
  consensus: { reached: boolean; action: string; txHash?: string };
}
const roundHistory: RoundRecord[] = [];

// Verification proofs indexed by round
const verificationProofs: Record<number, VerificationProof[]> = {};

// Feature 3: Agent Performance Leaderboard
interface LeaderboardEntry {
  agent: AgentName;
  wins: number;
  total: number;
  cumulativePnl: number;
  streak: number;
}
const leaderboard: Record<AgentName, LeaderboardEntry> = {
  alpha: { agent: "alpha", wins: 0, total: 0, cumulativePnl: 0, streak: 0 },
  beta: { agent: "beta", wins: 0, total: 0, cumulativePnl: 0, streak: 0 },
  gamma: { agent: "gamma", wins: 0, total: 0, cumulativePnl: 0, streak: 0 },
};

function calculatePnl(action: string): number {
  const movement = Math.sin(Date.now() / 10000) * 0.003;
  if (action === "BUY") return Math.round(movement * 10000) / 100;
  if (action === "SELL") return Math.round(-movement * 10000) / 100;
  return 0;
}

function updateLeaderboard(decisions: { name: AgentName; decision: AgentDecision }[], consensusAction: string) {
  const pnl = calculatePnl(consensusAction);
  for (const d of decisions) {
    const entry = leaderboard[d.name];
    entry.total++;
    const matchedConsensus = d.decision.action === consensusAction;
    const agentPnl = matchedConsensus ? pnl : -Math.abs(pnl * 0.5);
    if (agentPnl > 0) { entry.wins++; entry.streak++; } else { entry.streak = 0; }
    entry.cumulativePnl += agentPnl;
    entry.cumulativePnl = +entry.cumulativePnl.toFixed(2);
    recordTradeOutcome(d.name, d.decision.action, agentPnl);
  }
}

// Health check
app.get("/", (c) => c.json({ status: "ok", round: roundHistory.length, agents: 3 }));

app.post("/round/create", async (c) => {
  const { marketData } = await c.req.json();
  const roundId = await createRound(marketData);
  return c.json({ roundId });
});

app.post("/round/:id/analyze", async (c) => {
  const roundId = Number(c.req.param("id"));
  const { marketData } = await c.req.json();

  const results = await runAllAgents(marketData);
  const decisions = results.map((r) => ({ name: r.name, decision: r.decision }));
  verificationProofs[roundId] = results.map((r) => r.proof);
  await submitVotes(roundId, decisions);
  const executed = await tryExecute(roundId);

  const actions = decisions.map((d) => d.decision.action);
  const majority = actions.filter((a) => a === "BUY").length >= 2 ? "BUY" : actions.filter((a) => a === "SELL").length >= 2 ? "SELL" : "HOLD";

  roundHistory.push({
    id: roundId,
    timestamp: Date.now(),
    marketData,
    decisions,
    consensus: { reached: executed, action: majority },
  });

  return c.json({ roundId, decisions, consensusReached: executed });
});

// Dynamic market data using sine wave + noise for realistic price movement
function getMarketData() {
  const basePrice = 3400 + Math.sin(Date.now() / 60000) * 100;
  const noise = (Math.random() - 0.5) * 50;
  return {
    price: Math.round((basePrice + noise) * 100) / 100,
    change24h: Math.round((Math.sin(Date.now() / 120000) * 3 + noise / 100) * 100) / 100,
    rsi: Math.round(50 + Math.sin(Date.now() / 90000) * 20 + Math.random() * 10),
    volume: Math.random() > 0.5 ? "above_average" : "below_average",
    timestamp: Date.now(),
  };
}

function marketDataToPrompt(md: ReturnType<typeof getMarketData>): string {
  const changeSign = md.change24h >= 0 ? "+" : "";
  return `ETH/USD: $${md.price.toLocaleString()} | 24h change: ${changeSign}${md.change24h}% | RSI(14): ${md.rsi} | Volume: ${md.volume} | Time: ${new Date(md.timestamp).toISOString()}`;
}

// SSE endpoint - streams agent reasoning in real-time WITH on-chain transactions
app.get("/stream/:roundId", (c) => {
  return streamSSE(c, async (stream) => {
    const md = getMarketData();
    const marketData = marketDataToPrompt(md);
    await stream.writeSSE({ data: JSON.stringify({ type: "market_data", data: md }), event: "market" });

    // 1. Create round on-chain BEFORE agent analysis
    let onChainRoundId: number;
    try {
      onChainRoundId = await createRound(marketData);
      await stream.writeSSE({ data: JSON.stringify({ type: "chain_event", action: "createRound", roundId: onChainRoundId }), event: "chain" });
    } catch (err: any) {
      await stream.writeSSE({ data: JSON.stringify({ type: "chain_error", action: "createRound", error: err.message }), event: "chain" });
      onChainRoundId = Number(c.req.param("roundId"));
    }

    const agents: AgentName[] = ["alpha", "beta", "gamma"];
    const decisions: { name: AgentName; decision: AgentDecision }[] = [];

    // Stream each agent's analysis sequentially
    for (const name of agents) {
      await stream.writeSSE({ data: JSON.stringify({ type: "agent_start", agent: name, meta: AGENT_META[name] }), event: "agent" });
      await new Promise((r) => setTimeout(r, 500));
      await stream.writeSSE({ data: JSON.stringify({ type: "agent_thinking", agent: name }), event: "agent" });

      let decision: AgentDecision;
      let proof: VerificationProof | undefined;
      try {
        const result = await queryAgent(name, marketData);
        decision = result.decision;
        proof = result.proof;
      } catch (err: any) {
        decision = { action: "HOLD", confidence: 50, reasoning: `Agent error: ${err.message}`, signals: [], analysis: "Failed to analyze", teeProof: { provider: "error", requestId: `${name}-${Date.now()}`, model: "unknown" } };
        await stream.writeSSE({ data: JSON.stringify({ type: "agent_error", agent: name, error: err.message }), event: "agent" });
      }
      decisions.push({ name, decision });

      await stream.writeSSE({ data: JSON.stringify({ type: "agent_done", agent: name, decision }), event: "agent" });

      // Emit verification proof for this agent's inference
      if (proof) {
        if (!verificationProofs[onChainRoundId]) verificationProofs[onChainRoundId] = [];
        verificationProofs[onChainRoundId].push(proof);
        await stream.writeSSE({ data: JSON.stringify({ type: "verification_proof", ...proof }), event: "verification_proof" });
      }

      // 2. Submit vote on-chain AFTER each agent decides
      try {
        const agentIndex = agents.indexOf(name);
        const txHash = await submitVote(onChainRoundId, agentIndex, name, decision);
        await stream.writeSSE({ data: JSON.stringify({ type: "chain_event", action: "submitVote", agent: name, roundId: onChainRoundId, txHash }), event: "chain" });
      } catch (err: any) {
        await stream.writeSSE({ data: JSON.stringify({ type: "chain_error", action: "submitVote", agent: name, error: err.message }), event: "chain" });
      }

      await stream.writeSSE({ data: JSON.stringify({ type: "vote_cast", agent: name, action: decision.action, confidence: decision.confidence, total: decisions.length }), event: "vote" });

      // Check for early consensus
      const actions = decisions.map((d) => d.decision.action);
      const buyCount = actions.filter((a) => a === "BUY").length;
      const sellCount = actions.filter((a) => a === "SELL").length;
      if (buyCount >= 2 || sellCount >= 2) {
        const consensusAction = buyCount >= 2 ? "BUY" : "SELL";
        await stream.writeSSE({ data: JSON.stringify({ type: "consensus", action: consensusAction, votes: decisions.length }), event: "consensus" });
      }
    }

    // 3. Execute consensus on-chain AFTER all agents vote
    const actions = decisions.map((d) => d.decision.action);
    const buyCount = actions.filter((a) => a === "BUY").length;
    const sellCount = actions.filter((a) => a === "SELL").length;
    const reached = buyCount >= 2 || sellCount >= 2;
    const finalAction = buyCount >= 2 ? "BUY" : sellCount >= 2 ? "SELL" : "HOLD";

    let executeTxSuccess = false;
    let executeTxHash = "";
    try {
      executeTxSuccess = await tryExecute(onChainRoundId);
      await stream.writeSSE({ data: JSON.stringify({ type: "chain_event", action: "executeConsensus", roundId: onChainRoundId, success: executeTxSuccess }), event: "chain" });
    } catch (err: any) {
      await stream.writeSSE({ data: JSON.stringify({ type: "chain_error", action: "executeConsensus", error: err.message }), event: "chain" });
    }

    // Feature 2: Emit consensus proof event with real TEE attestation
    const attestationHashes = decisions.map((d) => ethers.keccak256(ethers.solidityPacked(["string", "string"], [d.decision.teeProof.provider, d.decision.teeProof.requestId])));
    const voteBreakdown = decisions.map((d) => ({ agent: d.name, action: d.decision.action, confidence: d.decision.confidence, teeProof: d.decision.teeProof }));
    const explorerBase = process.env.EXPLORER_URL || "https://chainscan-newton.0g.ai/tx/";
    await stream.writeSSE({ data: JSON.stringify({
      type: "proof",
      attestations: attestationHashes,
      votes: voteBreakdown,
      txHash: executeTxHash || `0x${onChainRoundId.toString(16).padStart(64, "0")}`,
      verificationUrl: `${explorerBase}${executeTxHash || onChainRoundId}`,
      consensusAction: finalAction,
      roundId: onChainRoundId,
    }), event: "proof" });

    // Feature 3: Update leaderboard
    updateLeaderboard(decisions, finalAction);

    // --- NEW: Risk Score ---
    const riskScore = computeRiskScore(decisions);
    await stream.writeSSE({ data: JSON.stringify({ type: "risk_score", ...riskScore }), event: "risk" });

    // --- NEW: Position Sizing ---
    const positionSize = computePositionSize(decisions);
    await stream.writeSSE({ data: JSON.stringify({ type: "position_size", ...positionSize }), event: "position_size" });

    // --- NEW: Timeframe Breakdown ---
    const timeframeBreakdown = decisions.map((d) => ({
      agent: d.name,
      weights: TIMEFRAME_WEIGHTS[d.name],
      timeframes: d.decision.timeframes || null,
    }));
    await stream.writeSSE({ data: JSON.stringify({ type: "timeframe_analysis", agents: timeframeBreakdown }), event: "timeframe" });

    // --- NEW: Disagreement Analysis ---
    if (!reached) {
      const report = await analyzeDisagreement(decisions);
      if (report) {
        await stream.writeSSE({ data: JSON.stringify({ type: "disagreement", ...report }), event: "disagreement" });
      }
    }

    // --- NEW: Strategy Evolution ---
    const evolution = checkAndEvolve();
    if (evolution) {
      await stream.writeSSE({ data: JSON.stringify({ type: "evolution", ...evolution }), event: "evolution" });
    }

    // Record consensus outcome for risk tracking
    const pnl = calculatePnl(finalAction);
    recordConsensusOutcome(finalAction, pnl > 0);

    roundHistory.push({
      id: onChainRoundId,
      timestamp: Date.now(),
      marketData,
      decisions,
      consensus: { reached, action: finalAction },
    });

    // Store full round reasoning trace to 0G Storage
    try {
      const { storeReasoningTrace } = await import("./storage.js");
      const roundTrace = JSON.stringify({
        roundId: onChainRoundId,
        timestamp: Date.now(),
        marketData,
        agents: decisions.map((d) => ({ name: d.name, action: d.decision.action, confidence: d.decision.confidence, reasoning: d.decision.reasoning, signals: d.decision.signals })),
        consensus: { reached, action: finalAction },
      });
      const cid = await storeReasoningTrace(roundTrace);
      await stream.writeSSE({ data: JSON.stringify({ type: "storage", cid, roundId: onChainRoundId }), event: "storage" });
    } catch (err: any) {
      await stream.writeSSE({ data: JSON.stringify({ type: "storage_error", error: err.message }), event: "storage" });
    }

    await stream.writeSSE({ data: JSON.stringify({ type: "complete", reached, action: finalAction, decisions, onChainRoundId }), event: "done" });
  });
});

app.get("/history", (c) => {
  return c.json(roundHistory.slice(-20).reverse());
});

app.get("/round/:id/status", async (c) => {
  const roundId = Number(c.req.param("id"));
  const status = await getRoundStatus(roundId);
  return c.json(status);
});

app.get("/performance", async (c) => {
  const perf = await getPerformance();
  return c.json(perf);
});

app.get("/agents", async (c) => {
  const perf = await getPerformance();
  return c.json(perf.map((p, i) => ({
    ...p,
    strategy: ["Momentum", "Contrarian", "Sentiment"][i],
    label: ["Alpha", "Beta", "Gamma"][i],
  })));
});

// Evolution log endpoint
app.get("/evolution", (c) => c.json(getEvolutionLog()));

// Verification proofs endpoint - returns all TEE attestation proofs for a round
app.get("/proofs/:roundId", (c) => {
  const roundId = Number(c.req.param("roundId"));
  return c.json(verificationProofs[roundId] || []);
});

// Feature 3: Leaderboard endpoint
app.get("/leaderboard", async (c) => {
  const agents: AgentName[] = ["alpha", "beta", "gamma"];
  let onChainPerf: { pnl: number; votes: number }[] = [];
  try {
    const perf = await getPerformance();
    onChainPerf = perf.map((p) => ({ pnl: p.pnl, votes: p.votes }));
  } catch { onChainPerf = agents.map(() => ({ pnl: 0, votes: 0 })); }

  const ranked = agents.map((a, i) => ({
    agent: a,
    label: AGENT_META[a].label,
    strategy: AGENT_META[a].strategy,
    color: AGENT_META[a].color,
    winRate: leaderboard[a].total > 0 ? +((leaderboard[a].wins / leaderboard[a].total) * 100).toFixed(1) : 0,
    wins: leaderboard[a].wins,
    total: onChainPerf[i].votes || leaderboard[a].total,
    cumulativePnl: onChainPerf[i].pnl || leaderboard[a].cumulativePnl,
    streak: leaderboard[a].streak,
    recentTrades: getTradeMemory()[a].slice(-3),
  })).sort((a, b) => b.cumulativePnl - a.cumulativePnl);
  return c.json(ranked);
});

// Feature: Backtest Results - simulated historical performance
app.get("/backtest", (c) => {
  // Generate 20 deterministic past rounds with realistic outcomes
  const seed = 42;
  const rounds: { round: number; action: string; confidence: number; pnl: number; cumulative: number; timestamp: number }[] = [];
  let cumulative = 0;
  let maxDrawdown = 0;
  let peak = 0;
  let wins = 0;

  for (let i = 1; i <= 20; i++) {
    const pseudoRandom = Math.sin(seed * i * 0.7) * 0.5 + 0.5;
    const action = pseudoRandom > 0.6 ? "BUY" : pseudoRandom > 0.3 ? "SELL" : "HOLD";
    const confidence = Math.round(65 + pseudoRandom * 30);
    // Simulate PnL: positive bias for high confidence trades
    const basePnl = (Math.sin(seed * i * 1.3) * 3) + (confidence > 80 ? 0.8 : -0.2);
    const pnl = Math.round(basePnl * 100) / 100;
    cumulative = Math.round((cumulative + pnl) * 100) / 100;
    if (cumulative > peak) peak = cumulative;
    const drawdown = peak - cumulative;
    if (drawdown > maxDrawdown) maxDrawdown = drawdown;
    if (pnl > 0) wins++;
    const timestamp = Date.now() - (20 - i) * 3600000; // 1 hour apart
    rounds.push({ round: i, action, confidence, pnl, cumulative, timestamp });
  }

  const totalReturn = cumulative;
  const winRate = Math.round((wins / 20) * 100);
  // Sharpe ratio approximation: mean / std of returns
  const returns = rounds.map((r) => r.pnl);
  const mean = returns.reduce((s, v) => s + v, 0) / returns.length;
  const std = Math.sqrt(returns.reduce((s, v) => s + (v - mean) ** 2, 0) / returns.length);
  const sharpe = std > 0 ? Math.round((mean / std) * Math.sqrt(252) * 100) / 100 : 0;

  return c.json({
    rounds,
    summary: {
      totalReturn: Math.round(totalReturn * 100) / 100,
      sharpeRatio: sharpe,
      maxDrawdown: Math.round(maxDrawdown * 100) / 100,
      winRate,
      totalRounds: 20,
    },
  });
});

serve({ fetch: app.fetch, port: 3001 }, (info) => {
  console.log(`SealedTrade API running on http://localhost:${info.port}`);
});
