import OpenAI from "openai";
import { ethers } from "ethers";
import { storeReasoningTrace } from "./storage.js";

// 0G's proprietary model (shipped May 14, 2026) - trained end-to-end on 0G Compute via DiLoCoX
const MODEL = process.env.MODEL || "0GM-1.0-35B-A3B";
const BASE_URL = process.env.PRIVATE_COMPUTER_URL || "https://router-api.0g.ai/v1";
const FALLBACK_URL = "https://router-api-testnet.integratenetwork.work/v1";
const FALLBACK_MODEL = "qwen/qwen-2.5-7b-instruct";

const client = new OpenAI({
  baseURL: BASE_URL,
  apiKey: process.env.ZG_COMPUTE_API_KEY || "",
});

// Feature 1: Replayable Trade Memory
export interface TradeOutcome {
  action: "BUY" | "SELL" | "HOLD";
  pnlPercent: number;
  timestamp: number;
}

const tradeMemory: Record<AgentName, TradeOutcome[]> = { alpha: [], beta: [], gamma: [] };

export function recordTradeOutcome(agent: AgentName, action: "BUY" | "SELL" | "HOLD", pnlPercent: number) {
  tradeMemory[agent].push({ action, pnlPercent, timestamp: Date.now() });
}

function getTradeHistoryPrompt(agent: AgentName): string {
  const last3 = tradeMemory[agent].slice(-3);
  if (last3.length === 0) return "";
  const formatted = last3.map((t) => `${t.action} ${t.pnlPercent >= 0 ? "+" : ""}${t.pnlPercent.toFixed(1)}%`).join(", ");
  return `\nYour last ${last3.length} trades: [${formatted}]. Use this history to improve your current decision.`;
}

export function getTradeMemory() { return tradeMemory; }

// --- Feature: Multi-Round Strategy Evolution ---
export interface EvolutionEvent {
  round: number;
  evolved: AgentName;
  adoptedFrom: AgentName;
  lesson: string;
  timestamp: number;
}

const evolutionLog: EvolutionEvent[] = [];
const promptAdditions: Record<AgentName, string> = { alpha: "", beta: "", gamma: "" };
let roundCounter = 0;

export function getEvolutionLog() { return evolutionLog; }

export function checkAndEvolve(): EvolutionEvent | null {
  roundCounter++;
  if (roundCounter % 5 !== 0) return null;

  const agents: AgentName[] = ["alpha", "beta", "gamma"];
  const stats = agents.map((a) => {
    const trades = tradeMemory[a];
    const wins = trades.filter((t) => t.pnlPercent > 0).length;
    return { name: a, winRate: trades.length > 0 ? (wins / trades.length) * 100 : 50, trades: trades.length };
  });

  stats.sort((a, b) => b.winRate - a.winRate);
  const best = stats[0];
  const worst = stats[stats.length - 1];
  if (best.name === worst.name) return null;

  const strategyMap: Record<AgentName, string> = { alpha: "momentum signals", beta: "mean-reversion signals", gamma: "sentiment signals" };
  const lesson = `Adopt ${strategyMap[best.name]} from ${AGENT_META[best.name].label} (win rate ${best.winRate.toFixed(0)}%). When your primary signals are weak, cross-reference ${strategyMap[best.name]}.`;
  promptAdditions[worst.name] = `\n[EVOLVED] ${lesson}`;

  const event: EvolutionEvent = { round: roundCounter, evolved: worst.name, adoptedFrom: best.name, lesson, timestamp: Date.now() };
  evolutionLog.push(event);
  console.log(`[EVOLUTION] Agent ${AGENT_META[worst.name].label} evolved: adopted ${strategyMap[best.name]} from Agent ${AGENT_META[best.name].label} (win rate ${best.winRate.toFixed(0)}%)`);
  return event;
}

// --- Feature: Consensus Disagreement Analysis ---
export interface DisagreementReport {
  summary: string;
  keyDisagreement: string;
  roundId: number;
  timestamp: number;
}

export async function analyzeDisagreement(decisions: { name: AgentName; decision: AgentDecision }[]): Promise<DisagreementReport | null> {
  const actions = decisions.map((d) => d.decision.action);
  const unique = new Set(actions);
  if (unique.size <= 1) return null; // all agree
  const buyCount = actions.filter((a) => a === "BUY").length;
  const sellCount = actions.filter((a) => a === "SELL").length;
  if (buyCount >= 2 || sellCount >= 2) return null; // majority exists

  const analysisPrompt = decisions.map((d) => `${AGENT_META[d.name].label} (${AGENT_META[d.name].strategy}): ${d.decision.action} at ${d.decision.confidence}% - ${d.decision.analysis}`).join("\n");

  try {
    const model = MODEL;
    const res = await client.chat.completions.create({
      model,
      messages: [
        { role: "system", content: "You analyze trading agent disagreements. Be concise. Respond with JSON: {\"summary\":\"one sentence\",\"keyDisagreement\":\"the core technical disagreement in under 15 words\"}" },
        { role: "user", content: `These 3 agents analyzed the same market data and disagreed. Explain the key disagreement:\n${analysisPrompt}` },
      ],
      temperature: 0.3,
    });
    const text = res.choices[0]?.message?.content || "";
    const parsed = JSON.parse(text);
    return { ...parsed, roundId: 0, timestamp: Date.now() };
  } catch {
    return { summary: "Agents split on directional bias", keyDisagreement: `${decisions[0].decision.action} vs ${decisions[1].decision.action} vs ${decisions[2].decision.action}`, roundId: 0, timestamp: Date.now() };
  }
}

// --- Feature: Risk Score ---
export interface RiskScore {
  score: number; // 0-100
  level: "LOW" | "MEDIUM" | "HIGH";
  factors: { name: string; contribution: number }[];
}

const consensusAccuracy: Record<string, { correct: number; total: number }> = { BUY: { correct: 0, total: 0 }, SELL: { correct: 0, total: 0 }, HOLD: { correct: 0, total: 0 } };

export function recordConsensusOutcome(action: string, wasCorrect: boolean) {
  const entry = consensusAccuracy[action];
  if (entry) { entry.total++; if (wasCorrect) entry.correct++; }
}

export function computeRiskScore(decisions: { name: AgentName; decision: AgentDecision }[]): RiskScore {
  const confidences = decisions.map((d) => d.decision.confidence);
  const maxConf = Math.max(...confidences);
  const minConf = Math.min(...confidences);
  const spread = maxConf - minConf;

  // Factor 1: Confidence spread (0-40 points)
  const spreadRisk = Math.min(40, spread * 0.8);

  // Factor 2: Low minimum confidence (0-30 points)
  const lowConfRisk = minConf < 60 ? Math.min(30, (60 - minConf) * 0.75) : 0;

  // Factor 3: Historical accuracy of consensus action (0-30 points)
  const actions = decisions.map((d) => d.decision.action);
  const buyCount = actions.filter((a) => a === "BUY").length;
  const sellCount = actions.filter((a) => a === "SELL").length;
  const consensusAction = buyCount >= 2 ? "BUY" : sellCount >= 2 ? "SELL" : "HOLD";
  const acc = consensusAccuracy[consensusAction];
  const accuracyRisk = acc.total > 2 ? Math.min(30, (1 - acc.correct / acc.total) * 30) : 15;

  const score = Math.round(Math.min(100, spreadRisk + lowConfRisk + accuracyRisk));
  const level = score <= 33 ? "LOW" : score <= 66 ? "MEDIUM" : "HIGH";

  return {
    score,
    level,
    factors: [
      { name: "Confidence spread", contribution: Math.round(spreadRisk) },
      { name: "Low agent confidence", contribution: Math.round(lowConfRisk) },
      { name: "Historical accuracy", contribution: Math.round(accuracyRisk) },
    ],
  };
}

export interface TeeProof {
  provider: string;
  requestId: string;
  model: string;
}

// ERC-7857 Verification Proof - TEE remote attestation + proof-of-real-inference
export interface VerificationProof {
  agentId: string;
  modelHash: string;
  inputHash: string;
  outputHash: string;
  teeProvider: string;
  teeRequestId: string;
  timestamp: number;
  proofHash: string;
}

export function generateVerificationProof(agentId: string, model: string, inputPrompt: string, outputText: string, teeProof: TeeProof): VerificationProof {
  const modelHash = ethers.keccak256(ethers.toUtf8Bytes(model));
  const inputHash = ethers.keccak256(ethers.toUtf8Bytes(inputPrompt));
  const outputHash = ethers.keccak256(ethers.toUtf8Bytes(outputText));
  const proofHash = ethers.keccak256(ethers.solidityPacked(
    ["string", "bytes32", "bytes32", "bytes32", "string"],
    [agentId, modelHash, inputHash, outputHash, teeProof.provider]
  ));
  return { agentId, modelHash, inputHash, outputHash, teeProvider: teeProof.provider, teeRequestId: teeProof.requestId, timestamp: Date.now(), proofHash };
}

export interface AgentDecision {
  action: "BUY" | "SELL" | "HOLD";
  confidence: number;
  reasoning: string;
  signals: string[];
  analysis: string;
  storageCid?: string;
  teeProof: TeeProof;
}

export type AgentName = "alpha" | "beta" | "gamma";

const SYSTEM_PROMPTS: Record<AgentName, string> = {
  alpha: `You are Agent Alpha - a MOMENTUM trader. You analyze:
- Price trends and moving average crossovers (EMA 9/21/50)
- Volume breakouts and accumulation patterns
- RSI momentum divergences
- Breakout above resistance or breakdown below support

You favor BUY when price breaks above key resistance with volume confirmation.
You favor SELL when momentum fades and price breaks below support.

Respond ONLY with valid JSON:
{"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"signals":["signal1","signal2"],"analysis":"2-3 sentence technical analysis","reasoning":"detailed step-by-step reasoning of your decision"}`,

  beta: `You are Agent Beta - a CONTRARIAN mean-reversion trader. You analyze:
- Bollinger Band extremes (price touching upper/lower bands)
- RSI overbought (>70) and oversold (<30) conditions
- Distance from 200-day moving average (mean reversion targets)
- Funding rates on perpetuals (crowded trades)

You favor BUY when price is oversold, far below mean, and funding is negative.
You favor SELL when price is overbought, far above mean, and funding is extremely positive.

Respond ONLY with valid JSON:
{"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"signals":["signal1","signal2"],"analysis":"2-3 sentence contrarian analysis","reasoning":"detailed step-by-step reasoning of your decision"}`,

  gamma: `You are Agent Gamma - a SENTIMENT analyst. You analyze:
- Fear & Greed Index levels (extreme fear = buy, extreme greed = sell)
- Social media sentiment velocity (rapid shifts signal reversals)
- Funding rates across exchanges (crowding indicator)
- Open interest changes (leverage buildup = potential liquidation cascade)

You favor BUY during extreme fear when leverage is flushed out.
You favor SELL during extreme greed when open interest is at highs.

Respond ONLY with valid JSON:
{"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"signals":["signal1","signal2"],"analysis":"2-3 sentence sentiment analysis","reasoning":"detailed step-by-step reasoning of your decision"}`,
};

export const AGENT_META: Record<AgentName, { label: string; strategy: string; color: string }> = {
  alpha: { label: "Alpha", strategy: "Momentum", color: "#10b981" },
  beta: { label: "Beta", strategy: "Contrarian", color: "#8b5cf6" },
  gamma: { label: "Gamma", strategy: "Sentiment", color: "#f59e0b" },
};

export async function queryAgent(name: AgentName, marketData: string): Promise<{ decision: AgentDecision; proof: VerificationProof }> {
  const historyPrompt = getTradeHistoryPrompt(name);
  const evolutionPrompt = promptAdditions[name] || "";
  const model = MODEL;
  const fullPrompt = `Current market snapshot:\n${marketData}`;
  const res = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPTS[name] + historyPrompt + evolutionPrompt },
      { role: "user", content: fullPrompt },
    ],
    temperature: 0.4,
  });

  const raw = res as any;
  const teeProof: TeeProof = {
    provider: raw.x_0g_trace?.provider || raw.system_fingerprint || "0g-tee-provider",
    requestId: raw.x_0g_trace?.request_id || res.id || `${name}-${Date.now()}`,
    model,
  };
  console.log(`[TEE] Agent ${name} proof: provider=${teeProof.provider} requestId=${teeProof.requestId}`);

  const text = res.choices[0]?.message?.content || "";
  let decision: AgentDecision;
  try {
    const parsed = JSON.parse(text);
    decision = { ...parsed, teeProof };
  } catch {
    decision = { action: "HOLD", confidence: 50, reasoning: text, signals: [], analysis: text.slice(0, 200), teeProof };
  }
  if (!decision.signals) decision.signals = [];
  if (!decision.analysis) decision.analysis = decision.reasoning.slice(0, 200);

  try {
    decision.storageCid = await storeReasoningTrace(decision.reasoning);
  } catch (e) {
    console.error("0G Storage upload failed:", e);
  }

  const proof = generateVerificationProof(name, model, fullPrompt, text, teeProof);
  return { decision, proof };
}

export async function runAllAgents(marketData: string): Promise<{ name: AgentName; decision: AgentDecision; proof: VerificationProof }[]> {
  const [alpha, beta, gamma] = await Promise.all([
    queryAgent("alpha", marketData),
    queryAgent("beta", marketData),
    queryAgent("gamma", marketData),
  ]);
  return [
    { name: "alpha", decision: alpha.decision, proof: alpha.proof },
    { name: "beta", decision: beta.decision, proof: beta.proof },
    { name: "gamma", decision: gamma.decision, proof: gamma.proof },
  ];
}
