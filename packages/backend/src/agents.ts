import OpenAI from "openai";
import { storeReasoningTrace } from "./storage.js";

const client = new OpenAI({
  baseURL: process.env.PRIVATE_COMPUTER_URL || "https://router-api-testnet.integratenetwork.work/v1",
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

export interface TeeProof {
  provider: string;
  requestId: string;
  model: string;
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

export async function queryAgent(name: AgentName, marketData: string): Promise<AgentDecision> {
  const historyPrompt = getTradeHistoryPrompt(name);
  const model = process.env.MODEL || "qwen/qwen-2.5-7b-instruct";
  const res = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: SYSTEM_PROMPTS[name] + historyPrompt },
      { role: "user", content: `Current market snapshot:\n${marketData}` },
    ],
    temperature: 0.4,
  });

  // Extract TEE attestation proof from 0G Router response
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

  return decision;
}

export async function runAllAgents(marketData: string): Promise<{ name: AgentName; decision: AgentDecision }[]> {
  const [alpha, beta, gamma] = await Promise.all([
    queryAgent("alpha", marketData),
    queryAgent("beta", marketData),
    queryAgent("gamma", marketData),
  ]);
  return [
    { name: "alpha", decision: alpha },
    { name: "beta", decision: beta },
    { name: "gamma", decision: gamma },
  ];
}
