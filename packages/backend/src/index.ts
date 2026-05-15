import "dotenv/config";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { streamSSE } from "hono/streaming";
import { queryAgent, runAllAgents, AGENT_META, type AgentName, type AgentDecision } from "./agents.js";
import { createRound, submitVotes, tryExecute, getRoundStatus, getPerformance } from "./consensus.js";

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

app.post("/round/create", async (c) => {
  const { marketData } = await c.req.json();
  const roundId = await createRound(marketData);
  return c.json({ roundId });
});

app.post("/round/:id/analyze", async (c) => {
  const roundId = Number(c.req.param("id"));
  const { marketData } = await c.req.json();

  const decisions = await runAllAgents(marketData);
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

// SSE endpoint - streams agent reasoning in real-time
app.get("/stream/:roundId", (c) => {
  const marketData = c.req.query("market") || "ETH/USD: $3,450 | 24h change: +2.3% | Volume: $18.2B | RSI(14): 62 | EMA9: $3,420 | EMA21: $3,380 | Funding: +0.01% | Fear&Greed: 68 | OI: $12.4B";

  return streamSSE(c, async (stream) => {
    const agents: AgentName[] = ["alpha", "beta", "gamma"];
    const decisions: { name: AgentName; decision: AgentDecision }[] = [];

    // Stream each agent's analysis sequentially for dramatic effect
    for (const name of agents) {
      await stream.writeSSE({ data: JSON.stringify({ type: "agent_start", agent: name, meta: AGENT_META[name] }), event: "agent" });

      // Simulate thinking delay
      await new Promise((r) => setTimeout(r, 500));
      await stream.writeSSE({ data: JSON.stringify({ type: "agent_thinking", agent: name }), event: "agent" });

      const decision = await queryAgent(name, marketData);
      decisions.push({ name, decision });

      await stream.writeSSE({ data: JSON.stringify({ type: "agent_done", agent: name, decision }), event: "agent" });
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

    // Final summary
    const actions = decisions.map((d) => d.decision.action);
    const buyCount = actions.filter((a) => a === "BUY").length;
    const sellCount = actions.filter((a) => a === "SELL").length;
    const reached = buyCount >= 2 || sellCount >= 2;
    const finalAction = buyCount >= 2 ? "BUY" : sellCount >= 2 ? "SELL" : "HOLD";

    const roundId = Number(c.req.param("roundId"));
    roundHistory.push({
      id: roundId,
      timestamp: Date.now(),
      marketData,
      decisions,
      consensus: { reached, action: finalAction },
    });

    await stream.writeSSE({ data: JSON.stringify({ type: "complete", reached, action: finalAction, decisions }), event: "done" });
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

serve({ fetch: app.fetch, port: 3001 }, (info) => {
  console.log(`SealedTrade API running on http://localhost:${info.port}`);
});
