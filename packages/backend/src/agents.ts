import OpenAI from "openai";
import { storeReasoningTrace } from "./storage.js";

const client = new OpenAI({
  baseURL: "https://router-api.0g.ai/v1",
  apiKey: process.env.ZG_API_KEY || "",
});

export interface AgentDecision {
  action: "BUY" | "SELL" | "HOLD";
  confidence: number;
  reasoning: string;
  storageCid?: string;
}

const SYSTEM_PROMPTS = {
  momentum: `You are a momentum/trend-following trading agent. Analyze market data and identify strong directional moves. You favor BUY when price is trending up with increasing volume, SELL when trending down. Respond ONLY with JSON: {"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"reasoning":"..."}`,
  meanReversion: `You are a mean-reversion trading agent. You look for overextended moves that are likely to revert. You favor SELL when price is far above moving averages, BUY when far below. Respond ONLY with JSON: {"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"reasoning":"..."}`,
  sentiment: `You are a sentiment-based trading agent. You analyze market context for fear/greed signals. You favor BUY during extreme fear (contrarian), SELL during extreme greed. Respond ONLY with JSON: {"action":"BUY"|"SELL"|"HOLD","confidence":0-100,"reasoning":"..."}`,
};

async function queryAgent(systemPrompt: string, marketData: string): Promise<AgentDecision> {
  const res = await client.chat.completions.create({
    model: "0GM-1.0-35B-A3B",
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: `Analyze this market data and decide:\n${marketData}` },
    ],
    temperature: 0.3,
  });

  const text = res.choices[0]?.message?.content || '{"action":"HOLD","confidence":50,"reasoning":"No response"}';
  let decision: AgentDecision;
  try {
    decision = JSON.parse(text);
  } catch {
    decision = { action: "HOLD", confidence: 50, reasoning: text };
  }

  try {
    decision.storageCid = await storeReasoningTrace(decision.reasoning);
  } catch (e) {
    console.error("0G Storage upload failed:", e);
  }

  return decision;
}

export async function runAllAgents(marketData: string): Promise<{ name: string; decision: AgentDecision }[]> {
  const [momentum, meanReversion, sentiment] = await Promise.all([
    queryAgent(SYSTEM_PROMPTS.momentum, marketData),
    queryAgent(SYSTEM_PROMPTS.meanReversion, marketData),
    queryAgent(SYSTEM_PROMPTS.sentiment, marketData),
  ]);

  return [
    { name: "Momentum", decision: momentum },
    { name: "MeanReversion", decision: meanReversion },
    { name: "Sentiment", decision: sentiment },
  ];
}
