import { ethers } from "ethers";
import type { AgentDecision } from "./agents.js";

const ABI = [
  "function createRound(bytes32 marketDataHash) external returns (uint256)",
  "function submitVote(uint256 roundId, uint8 action, uint8 confidence, bytes teeSignature) external",
  "function executeIfConsensus(uint256 roundId, int256 priceAtConsensus) external returns (bool)",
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

function getAgentTeeKeys() {
  return [process.env.AGENT_A_TEE_KEY!, process.env.AGENT_B_TEE_KEY!, process.env.AGENT_C_TEE_KEY!];
}

async function signTeeAttestation(roundId: number, actionNum: number, confidence: number, agentAddress: string, teePrivateKey: string): Promise<string> {
  const hash = ethers.solidityPackedKeccak256(
    ["uint256", "uint8", "uint8", "address"],
    [roundId, actionNum, confidence, agentAddress]
  );
  const teeSigner = new ethers.Wallet(teePrivateKey);
  return teeSigner.signMessage(ethers.getBytes(hash));
}

export async function submitVotes(roundId: number, decisions: { name: string; decision: AgentDecision }[]) {
  const wallets = getAgentWallets();
  const teeKeys = getAgentTeeKeys();
  const txs = decisions.map(async (d, i) => {
    const contract = getContract(wallets[i]);
    const actionNum = ACTION_MAP[d.decision.action];
    const sig = await signTeeAttestation(roundId, actionNum, d.decision.confidence, wallets[i].address, teeKeys[i]);
    const tx = await contract.submitVote(roundId, actionNum, d.decision.confidence, sig);
    return tx.wait();
  });
  await Promise.all(txs);
}

export async function submitVote(roundId: number, agentIndex: number, name: string, decision: AgentDecision) {
  const wallets = getAgentWallets();
  const teeKeys = getAgentTeeKeys();
  const contract = getContract(wallets[agentIndex]);
  const actionNum = ACTION_MAP[decision.action];
  const sig = await signTeeAttestation(roundId, actionNum, decision.confidence, wallets[agentIndex].address, teeKeys[agentIndex]);
  const tx = await contract.submitVote(roundId, actionNum, decision.confidence, sig);
  await tx.wait();
  return tx.hash;
}

export async function tryExecute(roundId: number, priceAtConsensus: number): Promise<{ executed: boolean; swapData?: any }> {
  const provider = getProvider();
  const owner = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!, provider);
  const contract = getContract(owner);
  const priceScaled = BigInt(Math.round(priceAtConsensus * 100));
  const tx = await contract.executeIfConsensus(roundId, priceScaled);
  const receipt = await tx.wait();
  const executed = receipt.status === 1;
  let swapData: any;
  if (executed && process.env.SWAP_EXECUTOR_ADDRESS) {
    try {
      const pos = await getVaultPosition();
      swapData = { position: pos, roundId };
    } catch {}
  }
  return { executed, swapData };
}

const SWAP_EXECUTOR_ABI = [
  "function swapHistory(uint256) view returns (uint256 roundId, uint8 action, uint256 amountIn, uint256 amountOut, uint256 timestamp)",
  "function swapCount() view returns (uint256)",
  "function getPosition() view returns (int256 net, uint256 wethBalance, uint256 usdcBalance)",
];

function getSwapExecutorContract() {
  const provider = getProvider();
  return new ethers.Contract(process.env.SWAP_EXECUTOR_ADDRESS!, SWAP_EXECUTOR_ABI, provider);
}

export async function getSwapHistory() {
  const contract = getSwapExecutorContract();
  const count = Number(await contract.swapCount());
  const swaps = [];
  for (let i = 0; i < count; i++) {
    const [roundId, action, amountIn, amountOut, timestamp] = await contract.swapHistory(i);
    swaps.push({ roundId: Number(roundId), action: Number(action), amountIn: amountIn.toString(), amountOut: amountOut.toString(), timestamp: Number(timestamp) });
  }
  return swaps;
}

export async function getVaultPosition() {
  const contract = getSwapExecutorContract();
  const [net, wethBalance, usdcBalance] = await contract.getPosition();
  return { net: net.toString(), wethBalance: wethBalance.toString(), usdcBalance: usdcBalance.toString() };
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
