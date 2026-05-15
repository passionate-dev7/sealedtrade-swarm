# SealedTrade Swarm — Fixes & Feature Caveats

## Applied Fixes

| Bug | Status | Detail |
|-----|--------|--------|
| Consensus threshold floor bug | ✅ Fixed | `(n*2)/3` → `(n*2+2)/3` (ceil division). With 2 voters: threshold now 2 (was 1) |
| QUORUM flat constant | ✅ Fixed | `QUORUM = 2` → dynamic `ceil(2*agentCount/3)` via agentCount tracking |
| ABI mismatch | ✅ Fixed | `submitVote` param 4: `bytes32` → `bytes`. `executeIfConsensus`: added `priceAtConsensus`. `getRoundVotes`: `tuple[]` → `address[]`. `getAgentPerformance`: 3 outputs → 2 outputs |
| agentCount tracking | ✅ Fixed | `registerAgent`/`removeAgent` now maintain `agentCount` for quorum calculation |
| Duplicate getOracleOutput | ✅ Fixed | Removed duplicate function causing compilation error |

## Feature Caveats

### Trade Execution
- **No DEX integration**: `executeIfConsensus` sets `round.executed = true` and emits events. No swap, no transfer, no position management.
- `ISwapExecutor` interface exists but `swapExecutor` address is never set to a real DEX router.
- `tradeAmount` is configurable but no actual trade occurs — the system is a consensus oracle with trading framing.
- The vision is full DEX execution on consensus; current implementation is consensus signal publication.

### TEE Attestation
- `teeSignature` = ECDSA `signMessage()` from `ethers.Wallet(privateKey)` — NOT hardware TEE
- Contract verifies `ecrecover` against `agentTeeKeys[msg.sender]` — just checks a second Ethereum key
- `teeProof` in agents.ts extracts `x_0g_trace?.provider || system_fingerprint || "0g-tee-provider"` — hardcoded fallback
- `x_0g_trace` is not a standard OpenAI response field — the provider detection is unreliable
- Zero hardware attestation: no SGX quote, no SEV PCR, no TDX report

### Agent Intelligence
- Each "agent" is an LLM system prompt to `0GM-1.0-35B-A3B` via OpenAI-compatible API
- No technical indicator computation (EMA, RSI, MACD are just text in the prompt)
- No position sizing logic beyond LLM text generation
- No backtesting, no strategy parameter optimization
- "Strategy evolution" is text concatenation to system prompt — no model weight modification

### Market Data
- Primary: CoinGecko free API (`api.coingecko.com/api/v3/simple/price?ids=ethereum`)
- Fallback: Random walk from $3400 (`simulatedPrice += (Math.random() - 0.5) * 20`)
- RSI simulated: `Math.sin(Date.now() / 90000) * 20 + Math.random() * 10`
- Volume randomly `above_average` or `below_average`
- Agents frequently analyze hallucinated market data due to CoinGecko rate limiting

### PnL Calculation
- `calculatePnl()` uses `entryPrice` set on first call, compared to current price
- No position size, no trade execution, no entry timestamp
- PnL resets baseline every call — measures random walk step size, not trading result
- `recordOutcome` takes arbitrary `int256 pnl` from owner — fully centralized PnL recording

### Consensus Mechanism
- `executeIfConsensus` callable by anyone — no access control
- No round timeout — rounds stay open forever if votes insufficient
- HOLD actions cannot reach consensus (no HOLD majority path in executeIfConsensus)
- `getWeightedConsensus()` (PnL-weighted, backend) disconnected from `executeIfConsensus()` (simple majority, on-chain)
- Winner-takes-all PnL distribution with integer division truncation

### Backend Architecture
- All state in-process memory — server restart wipes round history, leaderboard, trade memory
- Concurrent SSE streams would corrupt shared state (entryPrice, leaderboard)
- No authentication — anyone can call `/stream/:roundId`
- 0G Storage upload errors silently swallowed — CID dropped without user notice
- `storeReasoningTrace` falls back to random key if STORAGE_ENCRYPTION_KEY not set — unrecoverable data

### Frontend
- Wagmi/RainbowKit configured but never used for writeContract — all txs via backend API
- "Mint Strategy iNFT" modal shows `Math.random()`-generated fake hashes
- `green-pulse` CSS class referenced but undefined in globals.css
- Explorer URLs hardcoded to Newton explorer despite Galileo deployment
- Backtest uses deterministic `Math.sin()` with fixed seed — same for every visitor

## Aspirational Features

- **Real DEX integration**: Uniswap Universal Router or 0G-native DEX for actual trade execution on consensus
- **Hardware TEE**: SGX/SEV quote verification with on-chain MRENCLAVE checks
- **Proper scoring implementation**: Brier score computed on-chain from oracle outcomes
- **Slashing mechanism**: Agents stake tokens, slashed for bad votes
- **Strategy iNFTs (ERC-7857)**: Agent strategies as tradeable NFTs with verifiable performance
- **Real-time data pipeline**: WebSocket price feeds from multiple sources (Chainlink/Pyth on testnet)
- **Persistence layer**: Database-backed state with round history, leaderboard, strategy storage
- **Cross-market arbitrage**: Multi-chain agent deployment for arbitrage signal detection
