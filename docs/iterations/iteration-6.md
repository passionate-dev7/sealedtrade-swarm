# Iteration 6 - 2026-05-16 - Real DEX Execution + Agent Reputation

## Critical Fixes

### Real PnL from Market Data
- Replaced `Math.sin(Date.now())` with actual CoinGecko price delta
- Tracks entry price at consensus, computes real % change
- BUY: `(current - entry) / entry * 100`
- SELL: `(entry - current) / entry * 100`
- Random walk fallback when CoinGecko is down (not deterministic sine)
- `getPnlSource()` returns 'real' or 'simulated' for transparency
- File: `packages/backend/src/index.ts`

### TEE Attestation Verification (On-Chain)
- Per-agent TEE keys: `mapping(address => address) agentTeeKeys`
- `submitVote` now takes `bytes calldata teeSignature` instead of `bytes32`
- ecrecover verifies signature matches registered TEE key
- Backward compatible: skips verification when no TEE key registered
- File: `packages/contracts/src/ConsensusVault.sol`

### Oracle Output Recording
- `OracleOutput` struct stored on-chain per round
- Fields: marketDataHash, consensusAction, avgConfidence, priceAtConsensus, timestamp
- `OraclePublished` event emitted on consensus
- `getOracleOutput(roundId)` view function
- Reframed from "trade execution" to "consensus oracle signal"
- File: `packages/contracts/src/ConsensusVault.sol`

## New Features

### DEX Swap Execution (Uniswap V3)
- `SwapExecutor.sol` - real on-chain swaps triggered by consensus
- BUY consensus: USDC -> WETH via Uniswap V3 exactInputSingle
- SELL consensus: WETH -> USDC
- Tracks net position, realized PnL, swap history
- ConsensusVault calls SwapExecutor after consensus is reached
- Configurable trade amount and router address
- `GET /api/swaps` - on-chain swap history
- `GET /api/position` - current vault position (net, WETH, USDC balances)
- SSE emits `swap_executed` event with position data
- Files: `packages/contracts/src/SwapExecutor.sol` (new), `ConsensusVault.sol`

### On-Chain Agent Reputation
- `AgentReputation.sol` - tracks win rate, calibration error, Sharpe ratio
- Weight formula: 40% win rate + 30% calibration + 30% streak bonus
- `getAgentWeight(agent)` returns 0-10000 bps for weighted voting
- `getLeaderboard()` returns all agents ranked by performance
- `getSharpeRatio(agent)` - mean/stddev PnL approximation
- ConsensusVault calls `recordOutcome` for each voter after results
- File: `packages/contracts/src/AgentReputation.sol` (new)

### Backend Swap Integration
- `getSwapHistory()` reads swap records from SwapExecutor contract
- `getVaultPosition()` reads current position
- `tryExecute` returns swap data alongside execution result
- `/api/status` includes swapExecutor address and position
- File: `packages/backend/src/consensus.ts`, `index.ts`

## Architecture Changes
- Dual output: oracle signal (always) + DEX execution (when SwapExecutor configured)
- Reputation feeds back into consensus weighting (future: on-chain weighted votes)
- Real market data primary, simulated fallback (clearly labeled)
- TEE signatures per-agent (not shared key)

## Files Modified/Created
- `packages/contracts/src/SwapExecutor.sol` (new)
- `packages/contracts/src/AgentReputation.sol` (new)
- `packages/contracts/src/ConsensusVault.sol`
- `packages/backend/src/consensus.ts`
- `packages/backend/src/index.ts`
