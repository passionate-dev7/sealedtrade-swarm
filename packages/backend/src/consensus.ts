import { ethers } from "ethers";
import type { AgentDecision, TeeProof } from "./agents.js";

const ABI = [
  "function createRound(bytes32 marketDataHash) external returns (uint256)",
  "function submitVote(uint256 roundId, uint8 action, uint8 confidence, bytes32 teeAttestation) external",
  "function executeIfConsensus(uint256 roundId) external returns (bool)",
  "function recordOutcome(uint256 roundId, int256 pnl) external",
  "function getAgentPerformance(address agent) external view returns (int256 totalPnl, uint256 totalVotes)",
  "function getRoundVotes(uint256 roundId) external view returns (address[])",
  "function rounds(uint256) external view returns (bytes32 marketDataHash, uint256 createdAt, uint256 settledAt, bool executed, uint8 consensusAction, int256 pnl)",
  "function currentRound() external view returns (uint256)",
];

const ACTION_MAP: Record<string, number> = { HOLD: 0, BUY: 1, SELL: 2 };

function getProvider() {
  return new ethers.JsonRpcProvider(process.env.RPC_URL);
}

function getContract(signer: ethers.Signer) {
  return new ethers.Contract(process.env.VAULT_ADDRESS!, ABI, signer);
}

function getAgentWallets() {
  const keys = [process.env.AGENT_A_KEY!, process.env.AGENT_B_KEY!, process.env.AGENT_C_KEY!];
  const provider = getProvider();
  return keys.map((k) => new ethers.Wallet(k, provider));
}

export async function createRound(marketData: string): Promise<number> {
  const provider = getProvider();
  const owner = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!, provider);
  const contract = getContract(owner);
  const hash = ethers.keccak256(ethers.toUtf8Bytes(marketData));
  const tx = await contract.createRound(hash);
  await tx.wait();
  return Number(await contract.currentRound());
}

function computeTeeAttestation(proof: TeeProof): string {
  return ethers.keccak256(ethers.solidityPacked(["string", "string"], [proof.provider, proof.requestId]));
}

export async function submitVotes(roundId: number, decisions: { name: string; decision: AgentDecision }[]) {
  const wallets = getAgentWallets();
  const txs = decisions.map(async (d, i) => {
    const contract = getContract(wallets[i]);
    const attestation = computeTeeAttestation(d.decision.teeProof);
    const tx = await contract.submitVote(roundId, ACTION_MAP[d.decision.action], d.decision.confidence, attestation);
    return tx.wait();
  });
  await Promise.all(txs);
}

export async function submitVote(roundId: number, agentIndex: number, name: string, decision: AgentDecision) {
  const wallets = getAgentWallets();
  const contract = getContract(wallets[agentIndex]);
  const attestation = computeTeeAttestation(decision.teeProof);
  const tx = await contract.submitVote(roundId, ACTION_MAP[decision.action], decision.confidence, attestation);
  await tx.wait();
  return tx.hash;
}

export async function tryExecute(roundId: number): Promise<boolean> {
  const provider = getProvider();
  const owner = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!, provider);
  const contract = getContract(owner);
  const tx = await contract.executeIfConsensus(roundId);
  const receipt = await tx.wait();
  return receipt.status === 1;
}

export async function getRoundStatus(roundId: number) {
  const provider = getProvider();
  const contract = new ethers.Contract(process.env.VAULT_ADDRESS!, ABI, provider);
  const round = await contract.rounds(roundId);
  const voters = await contract.getRoundVotes(roundId);
  return {
    marketDataHash: round[0],
    createdAt: Number(round[1]),
    settledAt: Number(round[2]),
    executed: round[3],
    consensusAction: ["HOLD", "BUY", "SELL"][Number(round[4])],
    pnl: Number(round[5]),
    voters,
  };
}

export async function getPerformance() {
  const provider = getProvider();
  const contract = new ethers.Contract(process.env.VAULT_ADDRESS!, ABI, provider);
  const wallets = getAgentWallets();
  const names = ["Momentum", "MeanReversion", "Sentiment"];
  const results = await Promise.all(
    wallets.map(async (w, i) => {
      const [pnl, votes] = await contract.getAgentPerformance(w.address);
      return { name: names[i], address: w.address, pnl: Number(pnl), votes: Number(votes) };
    })
  );
  return results;
}
