# PRD: SealedTrade Swarm

## 1. Project Overview

| Field | Value |
|-------|-------|
| **Name** | SealedTrade Swarm |
| **Track** | Track 2: Agentic Trading Arena (Verifiable Finance) |
| **One-liner** | Multi-agent trading swarm where 3+ AI agents reason privately in TEE, reach sealed consensus, and execute only when supermajority agrees with high confidence. |
| **Named Primitive** | Sealed Consensus Execution (SCE) |
| **Hackathon** | 0G APAC Hackathon |

---

## 2. Problem Statement

### Single-Agent Trading = Single Point of Failure

One AI agent making all trading decisions is the FTX problem at algorithmic scale. A single compromised model, a single hallucination, a single adversarial prompt - and funds are drained. There is no check, no balance, no dissent.

### Front-Running Kills DeFi Strategies

Every on-chain strategy is visible in the mempool. MEV bots extract value from every predictable trade. Proprietary alpha decays to zero the moment it touches a public chain. Traders need execution privacy, but current solutions sacrifice verifiability.

### No Way to Verify AI Reasoning Was Honest

When an AI agent says "I bought because of X," there is no proof. The reasoning could be fabricated post-hoc. Model weights could have been tampered with. There is no cryptographic link between the model's actual computation and the action taken on-chain.

**The gap:** DeFi needs autonomous agents that are (1) redundant against single-point failures, (2) private against front-running, and (3) verifiable in their reasoning - simultaneously.

---

## 3. Solution

**SealedTrade Swarm** deploys 3+ independent AI trading agents, each reasoning inside a 0G Private Computer TEE enclave:

1. **Private Reasoning** - Each agent receives market data and reasons using 0GM-1.0-35B-A3B inside TEE. No agent can see another's strategy or decision until votes are revealed.

2. **Sealed Voting** - Each agent submits a sealed vote to `ConsensusVault.sol`:
   - Action: BUY / SELL / HOLD
   - Confidence: 0-100 (integer)
   - TEE Attestation: cryptographic proof the vote came from unmodified code in a genuine TEE

3. **Consensus Gate** - The contract executes a trade ONLY when:
   - At least 2 out of 3 agents agree on the same action
   - The agreeing agents' average confidence exceeds 70%
   - All votes carry valid TEE attestations

4. **Outcome Recording** - After execution, P&L is recorded on-chain per agent, building a verifiable track record that feeds back into strategy evolution.

**Result:** No single agent can unilaterally move funds. Strategies remain private. Every decision is cryptographically attested. Front-running is impossible because decisions are sealed until consensus is reached on-chain.

---

## 4. 0G Integration Map

| 0G Component | How SealedTrade Uses It | Why It's Structurally Required |
|---|---|---|
| **0G Private Computer** (pc.0g.ai) | Each agent's inference runs inside TEE. Strategy logic, market analysis, and vote generation happen in sealed enclaves. Uses **0GM-1.0-35B-A3B** model. | Without TEE, agents' strategies leak. Front-running becomes trivial. The entire privacy guarantee collapses. |
| **0G Storage** | Reasoning traces stored AES-256-GCM encrypted after each round. **Persistent Memory KV** stores trade history, pattern matches, and agent memory across sessions. | Agents need persistent memory to learn from past trades. Encrypted storage ensures reasoning traces are auditable post-hoc without leaking alpha in real-time. |
| **0G Chain** (Galileo) | `ConsensusVault.sol` deployed on-chain handles: vote submission, consensus verification, trade execution triggers, outcome recording, and agent performance tracking. | Settlement layer. Consensus logic must be trustless and immutable. On-chain execution ensures no operator can override the swarm's decision. |
| **Agent ID (ERC-7857 iNFTs)** | Each trading agent is minted as an iNFT carrying encrypted strategy weights, performance history, and lineage. Agents are **tradeable** - buy a proven strategy. | Composable ownership. Strategy weights are the agent's IP. ERC-7857 enables transfer with re-encryption, clone rights, and time-bounded inference authorization. |
| **0G Compute** | Strategy evolution via `crossoverMerge` - breed better strategies from top-performing agents. Merge winning agents' weights to produce offspring with combined alpha. | Evolutionary pressure. Without compute-backed breeding, strategies stagnate. crossoverMerge produces verifiably new strategies from proven parents. |

**Every component is load-bearing.** Remove Private Computer and strategies leak. Remove Storage and agents have no memory. Remove Chain and there's no trustless consensus. Remove Agent ID and strategies aren't ownable. Remove Compute and strategies can't evolve.

---

## 5. Architecture Diagram

```
                    ┌─────────────────────────────────────────────┐
                    │              MARKET DATA FEEDS               │
                    │   (Price, Volume, Sentiment, On-chain Flows) │
                    └──────────────────┬──────────────────────────┘
                                       │
                    ┌──────────────────┼──────────────────┐
                    │                  │                  │
                    v                  v                  v
         ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
         │  AGENT ALPHA     │ │  AGENT BETA      │ │  AGENT GAMMA     │
         │  ┌────────────┐  │ │  ┌────────────┐  │ │  ┌────────────┐  │
         │  │ 0G Private │  │ │  │ 0G Private │  │ │  │ 0G Private │  │
         │  │ Computer   │  │ │  │ Computer   │  │ │  │ Computer   │  │
         │  │ (TEE)      │  │ │  │ (TEE)      │  │ │  │ (TEE)      │  │
         │  │            │  │ │  │            │  │ │  │            │  │
         │  │ 0GM-1.0    │  │ │  │ 0GM-1.0    │  │ │  │ 0GM-1.0    │  │
         │  │ 35B-A3B    │  │ │  │ 35B-A3B    │  │ │  │ 35B-A3B    │  │
         │  └─────┬──────┘  │ │  └─────┬──────┘  │ │  └─────┬──────┘  │
         │        │         │ │        │         │ │        │         │
         │  Vote + Attest   │ │  Vote + Attest   │ │  Vote + Attest   │
         └────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘
                  │                    │                    │
                  └────────────────────┼────────────────────┘
                                       │
                                       v
                    ┌─────────────────────────────────────────────┐
                    │          CONSENSUS VAULT (0G Chain)          │
                    │                                             │
                    │  ┌─────────────────────────────────────┐   │
                    │  │ 1. Collect sealed votes              │   │
                    │  │ 2. Verify TEE attestations           │   │
                    │  │ 3. Check 2/3 agreement               │   │
                    │  │ 4. Check avg confidence > 70%        │   │
                    │  │ 5. Execute or reject                 │   │
                    │  └─────────────────────────────────────┘   │
                    └──────────────────┬──────────────────────────┘
                                       │
                          ┌────────────┼────────────┐
                          │            │            │
                          v            v            v
                    ┌──────────┐ ┌──────────┐ ┌──────────┐
                    │ EXECUTE  │ │  RECORD  │ │  STORE   │
                    │  TRADE   │ │  P&L     │ │ TRACES   │
                    │ (DEX/Perp)│ │(On-chain)│ │(0G Store)│
                    └──────────┘ └──────────┘ └──────────┘
```

---

## 6. Smart Contract: ConsensusVault.sol

### Interface

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IConsensusVault {
    enum Action { BUY, SELL, HOLD }
    
    struct Vote {
        address agent;
        Action action;
        uint8 confidence;      // 0-100
        bytes32 teeAttestation;
        uint256 timestamp;
    }
    
    struct Round {
        bytes32 marketDataHash;
        uint256 createdAt;
        Vote[] votes;
        bool executed;
        Action consensusAction;
        int256 pnl;
    }
    
    struct AgentPerformance {
        int256 cumulativePnl;
        uint256 wins;
        uint256 losses;
        uint256 totalVotes;
        uint256 consensusHits;  // times agent was on winning side
    }

    // --- Round Lifecycle ---
    
    /// @notice Create a new trading round with hashed market data
    /// @param marketDataHash Keccak256 of the market snapshot used by agents
    /// @return roundId The ID of the created round
    function createRound(bytes32 marketDataHash) external returns (uint256 roundId);
    
    /// @notice Submit a sealed vote. Only callable by registered agents.
    /// @param roundId The round to vote on
    /// @param action BUY(0), SELL(1), or HOLD(2)
    /// @param confidence 0-100 confidence score
    /// @param teeAttestation Attestation hash from 0G Private Computer TEE
    function submitVote(
        uint256 roundId,
        Action action,
        uint8 confidence,
        bytes32 teeAttestation
    ) external;
    
    /// @notice Check consensus and execute if 2/3 agree with >70% avg confidence
    /// @param roundId The round to evaluate
    /// @return executed Whether consensus was reached and trade executed
    function executeIfConsensus(uint256 roundId) external returns (bool executed);
    
    /// @notice Record the outcome P&L after trade settlement
    /// @param roundId The round whose outcome is being recorded
    /// @param pnl Profit or loss in basis points (positive = profit)
    function recordOutcome(uint256 roundId, int256 pnl) external;

    // --- Agent Management ---
    
    /// @notice Register an agent by its ERC-7857 iNFT token ID
    /// @param agentTokenId The iNFT token ID of the agent being registered
    function registerAgent(uint256 agentTokenId) external;
    
    /// @notice Remove an agent from the swarm
    /// @param agentTokenId The iNFT token ID to deregister
    function removeAgent(uint256 agentTokenId) external;

    // --- View Functions ---
    
    /// @notice Get cumulative performance metrics for an agent
    /// @param agent The agent's address
    /// @return performance The agent's performance struct
    function getAgentPerformance(address agent) external view returns (AgentPerformance memory);
    
    /// @notice Get round details
    /// @param roundId The round ID
    /// @return round The round struct
    function getRound(uint256 roundId) external view returns (Round memory);

    // --- Events ---
    
    event RoundCreated(uint256 indexed roundId, bytes32 marketDataHash);
    event VoteSubmitted(uint256 indexed roundId, address indexed agent, Action action, uint8 confidence);
    event ConsensusReached(uint256 indexed roundId, Action action, uint8 avgConfidence);
    event ConsensusNotReached(uint256 indexed roundId, string reason);
    event TradeExecuted(uint256 indexed roundId, Action action);
    event OutcomeRecorded(uint256 indexed roundId, int256 pnl);
    event AgentRegistered(uint256 indexed agentTokenId, address agentAddress);
    event AgentRemoved(uint256 indexed agentTokenId);
}
```

### Consensus Logic (Pseudocode)

```
function executeIfConsensus(roundId):
    votes = rounds[roundId].votes
    require(votes.length >= 3, "Need minimum 3 votes")
    
    // Count votes per action
    buyVotes, sellVotes, holdVotes = countByAction(votes)
    
    // Find majority action (must be >= 2/3)
    majorityAction = findMajority(buyVotes, sellVotes, holdVotes)
    require(majorityCount >= (votes.length * 2) / 3, "No supermajority")
    
    // Check confidence threshold
    avgConfidence = sumConfidence(majorityVotes) / majorityCount
    require(avgConfidence >= 70, "Confidence too low")
    
    // Verify all TEE attestations
    for vote in majorityVotes:
        require(verifyTEEAttestation(vote.teeAttestation), "Invalid attestation")
    
    // Execute
    executeTrade(majorityAction)
    emit ConsensusReached(roundId, majorityAction, avgConfidence)
```

---

## 7. Named Primitive: Sealed Consensus Execution (SCE)

### Definition

**Sealed Consensus Execution (SCE)** is a coordination primitive where multiple independent AI agents each produce a decision inside a Trusted Execution Environment, submit cryptographically attested votes to a smart contract, and the contract executes only when a supermajority of agents independently reach the same conclusion with sufficient confidence.

### Why Consensus on DECISIONS (Not Data) Is Novel

Existing multi-party systems (Chainlink, multi-sig wallets, oracle networks) achieve consensus on **data** - "what is the price of ETH?" They agree on facts.

SCE achieves consensus on **decisions** - "given this market state, should we BUY?" This is fundamentally harder and more valuable because:

1. **Decisions encode strategy.** Two agents can see the same price and reach different conclusions based on different models, risk tolerances, and time horizons. Agreement among diverse strategies is a stronger signal than agreement on a number.

2. **Decision consensus is adversarial-robust.** If one agent is compromised (poisoned weights, adversarial prompt), it will disagree with honest agents. The consensus gate catches this. Data oracles can't detect a compromised decision-maker.

3. **Decision consensus enables autonomous execution.** You can't build "execute when 3 oracles agree on price" into a trading strategy. You CAN build "execute when 3 AI agents independently decide to buy" into one.

### How TEE Prevents Collusion

Each agent runs in an isolated 0G Private Computer TEE enclave:

- **No agent can read another agent's memory.** Strategies are isolated at the hardware level.
- **No agent can see another's vote before submitting.** The TEE attestation proves the vote was generated before any other vote was visible.
- **No external party can influence the computation.** The TEE guarantees code integrity - the model that ran is the model that was registered.
- **Attestation is unforgeable.** The TEE hardware signs the output. You cannot produce a valid attestation without actually running the computation inside the enclave.

This means even if an attacker controls the network layer, they cannot:
- Make agents copy each other's votes (isolation)
- Inject false votes (attestation verification)
- Front-run the consensus (votes are sealed until on-chain)

### Why 2/3 Threshold with Confidence Weighting

- **2/3 (supermajority):** Tolerates 1 Byzantine agent in a 3-agent swarm. Scales to f < n/3 fault tolerance in larger swarms.
- **70% confidence floor:** Prevents low-conviction consensus. If agents agree but aren't confident, the signal is weak. The confidence threshold filters noise.
- **Confidence weighting in execution:** When agents agree with 95% confidence vs 72% confidence, position sizing can scale accordingly. High-conviction consensus = larger position.

### SCE vs Alternatives

| Approach | Consensus On | Privacy | Verifiable | Autonomous |
|----------|-------------|---------|-----------|-----------|
| Multi-sig | Human approval | No | Yes | No |
| Chainlink | Data (prices) | No | Yes | No (just feeds) |
| MPC | Shared computation | Partial | Complex | No |
| **SCE** | **AI decisions** | **Full (TEE)** | **Yes (attestation)** | **Yes** |

---

## 8. Agent Architecture

### Per-Agent Pipeline

```
┌─────────────────────────────────────────────────────────────────┐
│                    SINGLE AGENT (inside TEE)                     │
│                                                                 │
│  ┌──────────┐    ┌──────────────┐    ┌───────────────────────┐ │
│  │  INGEST  │───>│   RECALL     │───>│      REASON           │ │
│  │          │    │              │    │                       │ │
│  │ - Price  │    │ Query 0G     │    │ 0GM-1.0-35B-A3B      │ │
│  │ - Volume │    │ Persistent   │    │ in Private Computer   │ │
│  │ - Sent.  │    │ Memory KV    │    │                       │ │
│  │ - Flows  │    │ for similar  │    │ Prompt:               │ │
│  │          │    │ past patterns│    │ "Given {market_data}  │ │
│  └──────────┘    └──────────────┘    │  and {past_patterns}, │ │
│                                      │  output BUY/SELL/HOLD │ │
│                                      │  + confidence 0-100   │ │
│                                      │  + reasoning trace"   │ │
│                                      └───────────┬───────────┘ │
│                                                  │             │
│                                                  v             │
│                                      ┌───────────────────────┐ │
│                                      │       OUTPUT          │ │
│                                      │                       │ │
│                                      │ action: BUY           │ │
│                                      │ confidence: 84        │ │
│                                      │ reasoning: "ETH broke │ │
│                                      │   200-day MA with 3x  │ │
│                                      │   avg volume..."      │ │
│                                      │ tee_attestation: 0x.. │ │
│                                      └───────────┬───────────┘ │
└──────────────────────────────────────────────────┼─────────────┘
                                                   │
                              ┌─────────────────────┼──────────────────┐
                              │                     │                  │
                              v                     v                  v
                    ┌──────────────────┐  ┌──────────────────┐  ┌──────────┐
                    │ Submit vote to   │  │ Encrypt & store  │  │ Update   │
                    │ ConsensusVault   │  │ reasoning trace  │  │ Persist. │
                    │ on 0G Chain      │  │ on 0G Storage    │  │ Memory   │
                    └──────────────────┘  └──────────────────┘  └──────────┘
```

### Agent Inputs

| Input | Source | Update Frequency |
|-------|--------|-----------------|
| Price feeds | DEX TWAP / oracle | Every round (30s-5min) |
| Volume data | On-chain DEX volume | Every round |
| Sentiment | Social signals, funding rates | Every round |
| On-chain flows | Whale movements, exchange flows | Every round |
| Historical patterns | 0G Persistent Memory KV | Queried per round |
| Agent's own past performance | ConsensusVault on-chain | Queried per round |

### Agent Outputs

| Output | Destination | Purpose |
|--------|-------------|---------|
| Action (BUY/SELL/HOLD) | ConsensusVault.submitVote() | Consensus input |
| Confidence (0-100) | ConsensusVault.submitVote() | Threshold gate |
| TEE Attestation | ConsensusVault.submitVote() | Verifiability proof |
| Reasoning trace (encrypted) | 0G Storage | Post-hoc audit, dispute resolution |
| Pattern match result | 0G Persistent Memory KV | Future recall |

### Agent Differentiation

Each agent in the swarm uses the SAME base model (0GM-1.0-35B-A3B) but differs in:

| Dimension | Agent Alpha | Agent Beta | Agent Gamma |
|-----------|-------------|------------|-------------|
| Strategy bias | Momentum / trend-following | Mean-reversion / contrarian | Volatility / options-like |
| Time horizon | Short (5min-1hr) | Medium (1hr-24hr) | Long (24hr-7d) |
| Risk tolerance | Aggressive (high confidence threshold lower) | Moderate | Conservative |
| Memory focus | Recent price action | Volume anomalies | Macro correlations |

This diversity ensures consensus is meaningful - agreement among diverse strategies is a stronger signal than agreement among identical ones.

---

## 9. Demo Script (3 Minutes)

### Setup (shown before demo starts)
- 3 agents registered on ConsensusVault (Alpha, Beta, Gamma)
- Each agent's iNFT visible on 0G Explorer
- Live ETH price feed running

### Minute 0:00-0:30 - "The Problem"

> "Every DeFi trading bot today is a single brain making million-dollar decisions alone. One bad inference, one adversarial prompt, one compromised model - and funds are gone. SealedTrade Swarm fixes this with Sealed Consensus Execution."

Show: Single-agent failure scenario (one agent says BUY on obvious dump).

### Minute 0:30-1:30 - "The Swarm Decides"

1. **Trigger round** - Click "New Round" in UI. Market data snapshot taken, hash submitted to ConsensusVault.
2. **Show 3 TEE enclaves** - Split screen showing 3 agents receiving the same market data. Each agent's Private Computer session visible (pc.0g.ai).
3. **Agents reason independently** - Show each agent's reasoning in real-time (streamed from TEE):
   - Alpha: "ETH broke 200-day MA, volume 3x average. BUY, confidence 87."
   - Beta: "Mean-reversion says overbought, but volume confirms breakout. BUY, confidence 72."
   - Gamma: "Volatility expanding, macro supportive. BUY, confidence 79."
4. **Votes submitted** - Show 3 transactions hitting ConsensusVault on 0G Explorer.

### Minute 1:30-2:15 - "Consensus Reached"

1. **Show ConsensusVault state** - All 3 votes: BUY with avg confidence 79.3% (> 70% threshold).
2. **Execute** - Call `executeIfConsensus()`. Show the transaction on explorer.
3. **Trade fires** - Show the swap execution (simulated DEX trade on testnet).
4. **Reasoning traces stored** - Show encrypted blobs on 0G Storage. "These can be decrypted for audit, but are private during trading."

### Minute 2:15-2:45 - "What If They Disagree?"

1. **New round** - Different market condition (sideways chop).
2. **Agents split** - Alpha: BUY (55%), Beta: HOLD (68%), Gamma: SELL (61%).
3. **No consensus** - `executeIfConsensus()` reverts. "ConsensusNotReached: No supermajority."
4. **Funds stay safe** - "When the swarm is uncertain, it does nothing. This IS the safety mechanism."

### Minute 2:45-3:00 - "The Primitive"

> "Sealed Consensus Execution. Multiple AI agents. Private reasoning. Verified decisions. No single point of failure. Built entirely on 0G's Private Computer, Storage, and Chain. This is how autonomous finance should work."

Show: Agent performance dashboard with cumulative P&L, win rates, and the breeding button ("Breed top performers into a new agent").

---

## 10. Build Plan (8 Hours)

### Hour 1: Smart Contracts (Foundation)

- [ ] Write `ConsensusVault.sol` with full interface
- [ ] Write `AgentINFT.sol` (ERC-7857 iNFT for trading agents)
- [ ] Unit tests for consensus logic (2/3 threshold, confidence gate)
- [ ] Deploy to 0G Galileo testnet

### Hour 2: Agent Runtime (Core)

- [ ] TypeScript agent runtime scaffold
- [ ] Market data ingestion module (mock + real price feeds)
- [ ] Agent prompt template with structured output (action/confidence/reasoning)
- [ ] 0G Private Computer integration - API calls to pc.0g.ai with 0GM-1.0-35B-A3B

### Hour 3: TEE Integration & Attestation

- [ ] Implement sealed inference calls to 0G Private Computer
- [ ] Parse TEE attestation from response
- [ ] Attestation verification logic in ConsensusVault.sol
- [ ] Test: valid attestation passes, forged attestation reverts

### Hour 4: Storage & Memory

- [ ] 0G Storage integration - encrypt and store reasoning traces
- [ ] Persistent Memory KV setup - store/retrieve trade patterns
- [ ] Agent memory query: "find similar past market conditions"
- [ ] Verify encrypted traces are retrievable and decryptable by owner

### Hour 5: Multi-Agent Orchestration

- [ ] Spawn 3 agent instances with different strategy prompts
- [ ] Round coordinator: create round, distribute market data, collect votes
- [ ] Vote submission pipeline: agent TEE output -> on-chain transaction
- [ ] Consensus execution: call `executeIfConsensus()` after all votes in

### Hour 6: Frontend & Visualization

- [ ] Next.js dashboard with wagmi/RainbowKit
- [ ] Live round view: show agents reasoning (streaming), votes appearing
- [ ] Agent performance cards: P&L, win rate, confidence history
- [ ] Consensus visualization: votes converging or diverging

### Hour 7: Demo Flow & Polish

- [ ] End-to-end demo script automation
- [ ] "Disagreement" scenario (agents split, no execution)
- [ ] "Agreement" scenario (consensus reached, trade fires)
- [ ] Agent breeding UI: select 2 top performers, trigger crossoverMerge
- [ ] Record outcome and show P&L update

### Hour 8: Documentation & Submission

- [ ] README with architecture diagram
- [ ] E2E proof document with all transaction hashes
- [ ] Record 3-minute demo video
- [ ] Write submission text (one-liner, components, proof)
- [ ] Deploy frontend to Vercel
- [ ] Final smoke test of full flow

---

## 11. Submission Content

### One-Liner (30 words)

> Multi-agent trading swarm where 3+ AI agents reason privately in 0G Private Computer TEE, reach sealed consensus via on-chain voting, and execute only when supermajority agrees.

### Components Built

| Component | Tech | Status |
|-----------|------|--------|
| ConsensusVault.sol | Solidity / Foundry / 0G Galileo | Deployed |
| AgentINFT.sol (ERC-7857) | Solidity / 0G Galileo | Deployed |
| Agent Runtime (x3) | TypeScript / 0G Private Computer | Running |
| Storage Layer | 0G Storage + Persistent Memory KV | Integrated |
| Frontend Dashboard | Next.js + wagmi + RainbowKit | Deployed (Vercel) |
| Strategy Breeding | 0G Compute crossoverMerge | Functional |

### Proof Text

> "3 AI agents independently analyzed ETH market data inside 0G Private Computer TEE enclaves. Agent Alpha voted BUY (87% confidence), Agent Beta voted BUY (72%), Agent Gamma voted BUY (79%). ConsensusVault verified 3/3 agreement with 79.3% average confidence (>70% threshold), validated all TEE attestations, and executed the trade. Reasoning traces encrypted and stored on 0G Storage. Outcome: +2.3% P&L recorded on-chain. All transactions verifiable on 0G Galileo Explorer."

### X Post (280 chars)

> Introducing SealedTrade Swarm - the first multi-agent trading system with Sealed Consensus Execution.
>
> 3 AI agents reason PRIVATELY in @0aboratory TEE. Vote on-chain. Execute ONLY when supermajority agrees.
>
> No single point of failure. No front-running. Fully verifiable.
>
> Built on 0G Private Computer + Chain + Storage.

---

## 12. Killer Question & Answer

### "How is this different from Chainlink multi-oracle?"

**Short answer:** Chainlink oracles agree on WHAT THE DATA IS. SealedTrade agents agree on WHAT TO DO ABOUT IT.

**Full answer:**

| Dimension | Chainlink Oracles | SealedTrade SCE |
|-----------|-------------------|-----------------|
| **Consensus on** | Data (price feeds) | Decisions (BUY/SELL/HOLD) |
| **Computation** | Simple median/aggregation | Full LLM reasoning in TEE |
| **Privacy** | None (all nodes see same data) | Full (each agent's strategy is sealed) |
| **Autonomy** | Passive (feeds data, doesn't act) | Active (reaches consensus AND executes) |
| **Intelligence** | None (deterministic aggregation) | AI-driven (each agent reasons differently) |
| **Diversity** | Homogeneous (same algorithm) | Heterogeneous (different strategies) |
| **Evolution** | Static | Breeding (crossoverMerge top performers) |
| **Ownership** | Nodes are infrastructure | Agents are tradeable iNFTs |

**The key insight:** Chainlink solves "what is the price?" - a question with one correct answer. SealedTrade solves "what should we do?" - a question where independent agreement among diverse strategies is the signal itself.

When 3 agents with different time horizons, different risk models, and different strategy biases ALL independently conclude "BUY with high confidence" - that's a fundamentally stronger signal than 3 oracles reporting the same price (which they should always do anyway).

---

## 13. Why This Wins Track 2

### Direct Mapping to Track Requirements

| Track 2 Requirement | SealedTrade Implementation |
|---------------------|---------------------------|
| "Transitioning from manual DeFi to fully autonomous" | Zero human intervention. Agents reason, vote, execute, record - all autonomous. |
| "Verifiable financial logic" | Every decision has a TEE attestation. Every vote is on-chain. Every reasoning trace is stored encrypted for audit. |
| "Intelligent yield optimizers" | Agents optimize entry/exit timing based on multi-factor analysis with persistent memory of past patterns. |
| "Risk-management bots" | The consensus gate IS risk management. No single agent can unilaterally risk funds. Disagreement = no action. |
| "AI-driven perpetual strategy agents" | Each agent is a perpetual strategy encoded as an iNFT. Strategies evolve via breeding. |
| **"Sealed Inference"** | **Every agent reasons inside 0G Private Computer TEE. Strategies never leave the enclave.** |
| **"TEE-based execution"** | **Votes are generated inside TEE with hardware attestation. Execution is gated by attestation verification.** |
| **"Execution privacy"** | **No agent, no observer, no MEV bot can see the strategy or decision before on-chain settlement.** |
| **"Mitigate front-running"** | **Decisions are sealed until consensus. By the time the trade is visible, it's already executing.** |
| **"Proprietary trading strategies"** | **Strategy weights live in encrypted iNFTs. Inference happens in TEE. Strategies are ownable, tradeable, and PRIVATE.** |

### Why Judges Will Remember This

1. **Named primitive (SCE)** - Gives judges a concept to reference. "The sealed consensus project."
2. **Visual demo** - 3 agents reasoning in parallel, votes converging, trade firing. It's visceral.
3. **Novel contribution** - Consensus on decisions (not data) is genuinely new. No existing project does this.
4. **Full 0G stack** - Private Computer, Storage, Chain, Agent ID, Compute. All load-bearing.
5. **Practical** - This isn't theoretical. It's a working trading system with real consensus logic and real TEE attestations.
6. **Evolutionary** - Agents breed. The system gets smarter over time. Judges love emergent behavior.

### The Pitch in One Sentence

> "We built the first trading system where AI agents can't cheat, can't collude, and can't act alone - because every decision requires sealed consensus from independent minds running in hardware-isolated enclaves."
