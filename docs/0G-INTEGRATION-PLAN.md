# 0G-Native Integration Plan — SealedTrade Swarm

## Current 0G Depth: 4/10 (partial Compute, partial Storage, Chain contracts)
## Target: 9/10 (+KeeperHub, +DA, +Memory, +Full TEE, +Reputation weighting)

---

## Integration 1: KeeperHub Automated Round Orchestration

**Current:** All rounds are manually triggered via REST API or SSE connection.
**Fix:** Register KeeperHub jobs to automate the full consensus pipeline:

```
Every 5 min → KeeperHub triggers → fetch market data → create round on-chain
→ run 3 agents via 0G Compute → submit votes → tryExecute → record outcome
```

**Files to create/modify:**
- `packages/backend/src/keeperhub.ts` (new)
- `packages/backend/src/index.ts` (register jobs on startup)

---

## Integration 2: On-Chain Reputation-Weighted Consensus

**Current:** `executeIfConsensus` uses simple 2/3 majority. `AgentReputation.sol` exists but is unused.
**Fix:** Weight votes by agent reputation (win rate × calibration accuracy). Reputable agents' votes count more.

```solidity
// In ConsensusVault.sol:
uint256 weightedBuyVotes;
for (uint256 i = 0; i < voters.length; i++) {
  (uint256 weight,,) = agentReputation.getReputation(voters[i]);
  weightedBuyVotes += weight;
}
```

**Files to modify:**
- `packages/contracts/src/ConsensusVault.sol`
- `packages/backend/src/consensus.ts`

---

## Integration 3: 0G Memory for Persistent Agent State

**Current:** `tradeMemory`, `roundHistory`, `leaderboard` are all in-process memory.
**Fix:** Persist agent performance, trade memory, and round history to 0G Memory KV store.

```typescript
await kv.put(`agent:${name}:performance`, JSON.stringify(perf));
await kv.put(`round:${roundId}`, JSON.stringify(record));
```

**Files to modify:**
- `packages/backend/src/index.ts`
- New file: `packages/backend/src/memory.ts`

---

## Integration 4: 0G DA for Consensus Oracle Audit Trail

**Current:** Oracle outputs only in contract events. No historical DA archive.
**Fix:** After each `OraclePublished` event, anchor to 0G DA for immutable audit trail.

```typescript
const daRoot = await da.submit({
  data: JSON.stringify(oracleOutput),
  namespace: `sealedtrade-round-${roundId}`
});
```

**Files to modify:**
- `packages/backend/src/index.ts`
- `packages/backend/src/consensus.ts`

---

## Integration 5: Full TEE Attestation per Agent Vote

**Current:** TEE proof is `system_fingerprint || "0g-tee-provider"` hardcoded fallback.
**Fix:** Request real TEE attestation in 0G Compute API call. Extract PCR values, model hash, and mode hash. Verify signature before submitting vote.

```typescript
const teeAttestation = extractTeeAttestation(completion);
if (!teeAttestation) throw new Error("TEE attestation missing");
const verified = verifyTeeAttestation(teeAttestation);
votes.push({ action, confidence, teeAttestation: teeAttestation.signature });
```

**Files to modify:**
- `packages/backend/src/agents.ts`
- `packages/backend/src/consensus.ts`
- `packages/contracts/src/ConsensusVault.sol` (store full attestation, not just signature)
