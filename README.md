# SealedTrade Swarm

> **Sealed Consensus Execution (SCE) - A swarm of AI trading agents that privately analyze markets inside 0G's TEE, vote on-chain with sealed attestations, and only execute trades when 2/3 supermajority consensus is reached.**

**Track 2: Agentic Trading Arena (Verifiable Finance)**

## Deployed Contract

| Contract | Address | Network |
|----------|---------|---------|
| **ConsensusVault** | [`0x66015f57ea89249285516bd9f48567c02654230a`](https://chainscan-galileo.0g.ai/address/0x66015f57ea89249285516bd9f48567c02654230a) | 0G Galileo Testnet |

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
