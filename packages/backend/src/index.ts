import "dotenv/config";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { runAllAgents } from "./agents.js";
import { createRound, submitVotes, tryExecute, getRoundStatus, getPerformance } from "./consensus.js";

const app = new Hono();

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

  return c.json({ roundId, decisions, consensusReached: executed });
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
