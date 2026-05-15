# Features Tracker

## Implemented (Done)
- [x] ConsensusVault contract - On-chain voting rounds with agent registration, BUY/SELL/HOLD actions
- [x] Contract deployment to 0G Galileo - ConsensusVault at 0x66015f57ea89249285516bd9f48567c02654230a
- [x] Agent registration - 4 agents registered (3 test + deployer)
- [x] Round creation - Market data hash committed, rounds opened for voting
- [x] Sealed voting - Agents submit BUY/SELL/HOLD with confidence scores
- [x] E2E proof - 60 transactions verified on Galileo testnet
- [x] Backend service - TypeScript API for agent coordination and market data
- [x] Frontend (Next.js) - Dashboard showing rounds, votes, agent status
- [x] 0G Compute integration - AI agents analyze market data via 0G router-api
- [x] Proof density script - Automated transaction generation for on-chain activity

## Planned (Next)
- [x] Multi-agent consensus algorithm - Weighted voting based on historical accuracy
- [x] Real market data feeds - Live price data from oracles
- [x] Agent performance tracking - Win rate, PnL simulation per agent
- [x] Round settlement with rewards - Distribute rewards to correct voters
- [x] 0G Storage for strategy persistence - Agents store/retrieve trading strategies

## Iteration 6 - Real DEX Execution + Agent Reputation
- [x] Real PnL from CoinGecko - Actual price delta tracking, random walk fallback
- [x] DEX swap execution - SwapExecutor.sol, Uniswap V3 WETH/USDC swaps on consensus
- [x] On-chain agent reputation - Win rate, calibration error, Sharpe ratio, weighted voting
- [x] TEE attestation per-agent - ecrecover verification with per-agent TEE keys
- [x] Oracle output on-chain - OracleOutput struct with price, action, confidence, timestamp
- [x] Swap API endpoints - /api/swaps, /api/position, SSE swap_executed events
- [x] Reputation-weighted consensus - Agents with higher accuracy get more voting power

## Ideas (Backlog)
- Swarm intelligence visualization (consensus formation animation)
- Agent marketplace (buy/sell trained trading agents)
- Cross-round strategy evolution (agents learn from past rounds)
- MEV-resistant order execution via TEE
- Portfolio rebalancing consensus (multi-asset voting)
