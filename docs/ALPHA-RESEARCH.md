# SealedTrade Swarm — Alpha Integration Research

## Top Protocols to 10x SealedTrade

| # | Protocol | What It Adds | Key Innovation |
|---|----------|-------------|---------------|
| 1 | **Numerai** | Encrypted predictions + proper scoring at scale | $50M+ staked NMR, production TSPSC |
| 2 | **Pyth Network** | Low-latency price feeds | Free on testnet, immediate integration |
| 3 | **Autonolas (OLAS)** | Multi-agent services framework | Agent staking, canonical agent sets |
| 4 | **UMA Optimistic Oracle** | PnL dispute resolution | Decentralizes centralized PnL recording |
| 5 | **Gelato** | Gasless execution + automated rounds | MEV-protected, cron-based round creation |
| 6 | **CoW Protocol** | Batch auction execution | MEV protection for consensus trades |
| 7 | **ElizaOS / ai16z** | Multi-agent trading swarms | Swarm architecture patterns |
| 8 | **AutoGen (Microsoft)** | Agent debate before voting | Makes "swarm intelligence" real |

### SealedTrade's Unfair Advantage

| Capability | SealedTrade | Provus (968 votes) | 0gSignal (1069) | NeoSoul (2565) |
|-----------|-------------|------|------|------|
| Proper scoring (Brier) | ✅ | ❌ | ❌ | ❌ |
| Multi-agent consensus on decisions | ✅ | ❌ | ❌ | ✅ |
| TEE-sealed reasoning | ✅ | ✅ | ✅ | ❓ |
| Confidence-weighted voting | ✅ | ❌ | ❌ | ❓ |
| On-chain PnL attribution | ✅ | ❌ | ❌ | ❌ |

### Critical Bugs Found

| Severity | Bug |
|----------|-----|
| CRITICAL | TEE attestation entirely optional — bypass if key not set |
| CRITICAL | `priceAtConsensus` attacker-supplied with zero validation |
| CRITICAL | `recordOutcome` fabricates PnL via onlyOwner |
| CRITICAL | All 6 private keys in env vars, single owner controls all |
| HIGH | `executeIfConsensus` is permissionless |
| HIGH | No round timeout — immortal rounds |
| HIGH | LLM output injected into SSE without sanitization |
| HIGH | Votes fully public and attributable — enables bribery markets |
| HIGH | SwapExecutor mixes WETH/USDC in PnL math |
