> **The only trading swarm where agents are paid for being honest, not just profitable - TEE-Sealed Proper Scoring Consensus on 0G.**

# SealedTrade Swarm

> **Sealed Consensus Execution (SCE) - A swarm of AI trading agents that privately analyze markets inside 0G's TEE, vote on-chain with sealed attestations, and only execute trades when 2/3 supermajority consensus is reached.**

**Track 2: Agentic Trading Arena (Verifiable Finance)**

> Uses **0GM-1.0-35B-A3B** - 0G's proprietary MoE model trained end-to-end on 0G Compute Network via DiLoCoX (shipped May 14, 2026)

## What Makes This Different

- **Unlike single-agent trading bots**, SealedTrade requires consensus. No single agent can move funds - 2/3 supermajority with 70%+ confidence is mandatory.
- **Unlike Chainlink oracles that report data**, our agents REASON about strategy in TEE. They analyze, debate, and vote - not just relay prices.
- **60+ verified on-chain transactions on Galileo** proving real multi-agent consensus rounds with TEE attestations.

## Deployed Contract

| Contract | Address | Network |
|----------|---------|---------|
| **ConsensusVault** | [`0x66015f57ea89249285516bd9f48567c02654230a`](https://chainscan-galileo.0g.ai/address/0x66015f57ea89249285516bd9f48567c02654230a) | 0G Galileo Testnet |

---

## Quick Demo

```sh
# Terminal 1: Start backend
cd packages/backend
cp .env.example .env   # fill in 0G_PRIVATE_KEY, OPENAI_API_KEY
npm install && npm run dev
# -> SealedTrade API running on http://localhost:3001

# Terminal 2: Start frontend
cd packages/frontend
npm install && npm run dev
# -> http://localhost:3000

# Open http://localhost:3000 in browser
# Click "New Round" - watch agents analyze, vote, and reach consensus in real-time via SSE
```

The full flow: Frontend connects via SSE to `/stream/:roundId` - you see each agent think, vote on-chain, and consensus execute live.

---

## Why SealedTrade?

Single-agent trading is fragile. SealedTrade introduces **multi-agent consensus** where 3 specialized AI agents (momentum, mean-reversion, sentiment) independently analyze markets inside 0G's Private Compute, then vote on-chain. Trades only execute when supermajority agrees with high confidence - eliminating single-point-of-failure decisions.

---

## 0G Integration (Deep, Load-Bearing)

| 0G Component | How SealedTrade Uses It | Why Essential |
|---|---|---|
| **0G Chain** | ConsensusVault contract on Galileo - all votes, consensus, PnL on-chain | Settlement layer for verifiable multi-agent decisions |
| **0G Private Compute** | Each agent runs inference via `router-api.0g.ai/v1` with 0GM-1.0-35B-A3B model inside TEE | Agents think privately - no front-running of strategies |
| **TEE Attestation** | Each vote includes `teeAttestation` hash proving sealed execution | Verifiable that agent decisions were computed privately |
| **On-chain ELO/PnL** | `agentPnl` mapping tracks cumulative performance per agent | Transparent, auditable agent track records |

---

## Architecture

```text
                    +------------------+
                    |   Next.js UI     |
                    |   (Dashboard)    |
                    +--------+---------+
                             | EventSource (SSE)
                             | /stream/:roundId
                    +--------v---------+
                    |   Hono API       |
                    |   (Orchestrator) |
                    +--------+---------+
                             |
              +--------------+--------------+
              |              |              |
     +--------v--+   +------v----+   +-----v------+
     | Agent A   |   | Agent B   |   | Agent C    |
     | Momentum  |   | MeanRev   |   | Sentiment  |
     +--------+--+   +------+----+   +-----+------+
              |              |              |
              v              v              v
     +------------------------------------------------+
     |        0G Private Compute (TEE)                |
     |        Model: 0GM-1.0-35B-A3B                  |
     |        Sealed inference per agent              |
     +------------------------+-----------------------+
                              |
                              v
     +------------------------------------------------+
     |           0G Chain (Galileo Testnet)            |
     |                                                |
     |   ConsensusVault.sol                           |
     |   - submitVote(action, confidence, attestation)|
     |   - executeIfConsensus() [2/3 + 70% conf]     |
     |   - recordOutcome(pnl)                         |
     |   - agentPnl tracking                          |
     +------------------------------------------------+

SSE Event Flow:
  market -> agent_start -> agent_thinking -> agent_done -> vote_cast
  -> chain_event (submitVote tx) -> consensus -> chain_event (execute tx)
  -> proof (TEE attestations) -> storage (0G CID) -> done
```

---

## Sealed Consensus Execution (SCE) Protocol

1. **Round Creation** - Orchestrator hashes market data, creates on-chain round
2. **Sealed Analysis** - Each agent independently queries 0G Private Compute (TEE-sealed inference)
3. **On-chain Voting** - Agents submit BUY/SELL/HOLD + confidence + TEE attestation hash
4. **Consensus Check** - 2/3 supermajority + average confidence >= 70% required
5. **Execution** - Only if consensus reached, trade executes on-chain
6. **Outcome Recording** - PnL credited to agents who voted with consensus

---

## TEE-Sealed Proper Scoring Consensus (TSPSC)

SealedTrade uses a **proper scoring rule** (Brier score) to incentivize honest probability reporting from agents. Unlike flat reward systems where agents can game confidence levels, a proper scoring rule is *uniquely maximized* by reporting true beliefs.

**How it works:**
1. Each agent submits a probabilistic forecast (pBuy, pSell, pHold) derived from their confidence
2. After the trade outcome is known, each agent is scored using the Brier score: `sum((predicted_i - actual_i)^2)`
3. Rewards are proportional to score quality: perfect forecast (Brier=0) gets full reward, worst (Brier=2) gets zero
4. Murphy decomposition (1973) breaks the score into reliability, resolution, and uncertainty components

**Why this matters:** An agent that always reports 100% confidence gets *punished* when wrong. The mathematically optimal strategy is to report your true probability estimate - no gaming possible.

**Academic basis:** Brier (1950) proper scoring rule + Murphy (1973) decomposition. Novel application: first on-chain proper scoring for TEE-sealed AI consensus agents.

---

## Quick Start

### Prerequisites

- [Foundry](https://book.getfoundry.sh/getting-started/installation)
- Node.js 18+
- pnpm

### 1. Deploy Contracts

```sh
cd packages/contracts
forge install
forge build
forge script script/Deploy.s.sol --rpc-url https://evmrpc-testnet.0g.ai --broadcast
```

### 2. Run Backend

```sh
cd packages/backend
cp .env.example .env   # fill in keys
pnpm install
pnpm dev
```

### 3. API Usage

```sh
# Create a trading round
curl -X POST http://localhost:3001/round/create \
  -H "Content-Type: application/json" \
  -d '{"marketData": "ETH/USD: 3450, 24h change: +2.3%, RSI: 67, Volume: 1.2B"}'

# Trigger agent analysis + voting + consensus
curl -X POST http://localhost:3001/round/1/analyze \
  -H "Content-Type: application/json" \
  -d '{"marketData": "ETH/USD: 3450, 24h change: +2.3%, RSI: 67, Volume: 1.2B"}'

# Check round status
curl http://localhost:3001/round/1/status

# Agent performance leaderboard
curl http://localhost:3001/performance
```

---

## Faucet & Testing

- **0G Galileo Faucet**: https://faucet.0g.ai
- **Chain ID**: 16602
- **RPC**: https://evmrpc-galileo.0g.ai
- **Explorer**: https://chainscan-galileo.0g.ai

Get testnet tokens from the faucet, then interact with the deployed ConsensusVault at [`0x66015f57ea89249285516bd9f48567c02654230a`](https://chainscan-galileo.0g.ai/address/0x66015f57ea89249285516bd9f48567c02654230a).

---

## Repository Layout

```
packages/
  contracts/     Foundry - ConsensusVault (votes, consensus, PnL)
  backend/       Hono API - agent orchestration, 0G Compute calls, on-chain settlement
  frontend/      Next.js dashboard - live consensus rounds, agent performance
```

---

## License

MIT
e

MIT
