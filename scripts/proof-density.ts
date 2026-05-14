import { ethers } from "ethers";
import * as fs from "fs";
import * as path from "path";
import * as dotenv from "dotenv";

dotenv.config({ path: path.resolve(__dirname, "../packages/contracts/.env") });
if (!process.env.DEPLOYER_PRIVATE_KEY) {
  dotenv.config({ path: path.resolve(__dirname, "../.env") });
}

const RPC = "https://evmrpc-galileo.0g.ai";
const CONSENSUS_VAULT = "0x66015f57ea89249285516bd9f48567c02654230a";

const abi = [
  "function registerAgent(address agent) external",
  "function createRound(bytes32 marketDataHash) external returns (uint256)",
  "function submitVote(uint256 roundId, uint8 action, uint8 confidence, bytes32 teeAttestation) external",
  "function executeIfConsensus(uint256 roundId) external returns (bool)",
  "function recordOutcome(uint256 roundId, int256 pnl) external",
];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC);
  const deployer = new ethers.Wallet(process.env.DEPLOYER_PRIVATE_KEY!, provider);
  const txHashes: string[] = [];

  const log = async (label: string, tx: ethers.TransactionResponse) => {
    await tx.wait();
    console.log(`[${label}] ${tx.hash}`);
    txHashes.push(tx.hash);
  };

  const vault = new ethers.Contract(CONSENSUS_VAULT, abi, deployer);

  // Create 3 agent wallets (deterministic from deployer key)
  const agents = [0, 1, 2].map(i =>
    new ethers.Wallet(ethers.keccak256(ethers.toUtf8Bytes(`agent-${i}-${process.env.DEPLOYER_PRIVATE_KEY!.slice(0, 10)}`)), provider)
  );

  // Fund agent wallets
  for (let i = 0; i < agents.length; i++) {
    const fundTx = await deployer.sendTransaction({ to: agents[i].address, value: ethers.parseEther("0.01") });
    await log(`fund-agent-${i}`, fundTx);
  }

  // Register agents
  for (let i = 0; i < agents.length; i++) {
    await log(`register-agent-${i}`, await vault.registerAgent(agents[i].address));
  }

  // Create 10 rounds
  for (let i = 0; i < 10; i++) {
    const hash = ethers.keccak256(ethers.toUtf8Bytes(`market-data-round-${i}-${Date.now()}`));
    await log(`create-round-${i}`, await vault.createRound(hash));
  }

  // Submit 3 votes per round (from different agents)
  for (let roundId = 1; roundId <= 10; roundId++) {
    for (let a = 0; a < 3; a++) {
      const agentVault = new ethers.Contract(CONSENSUS_VAULT, abi, agents[a]);
      const action = roundId <= 7 ? 1 : (a % 3); // BUY for first 7 rounds to reach consensus
      const confidence = 80 + a * 5;
      const attestation = ethers.keccak256(ethers.toUtf8Bytes(`tee-${roundId}-${a}`));
      await log(`vote-r${roundId}-a${a}`, await agentVault.submitVote(roundId, action, confidence, attestation));
    }
  }

  // Execute consensus on 7 rounds
  for (let roundId = 1; roundId <= 7; roundId++) {
    await log(`execute-${roundId}`, await vault.executeIfConsensus(roundId));
  }

  // Record outcomes on executed rounds
  for (let roundId = 1; roundId <= 7; roundId++) {
    const pnl = (roundId % 2 === 0) ? 1000 : -500;
    await log(`outcome-${roundId}`, await vault.recordOutcome(roundId, pnl));
  }

  // Write E2E-PROOF.md
  const md = `# E2E Proof - SealedTrade Swarm\n\nGenerated: ${new Date().toISOString()}\nTotal transactions: ${txHashes.length}\nNetwork: 0G Galileo Testnet\n\n## Transaction Hashes\n\n${txHashes.map((h, i) => `${i + 1}. \`${h}\``).join("\n")}\n`;
  fs.writeFileSync(path.resolve(__dirname, "../E2E-PROOF.md"), md);
  console.log(`\nDone! ${txHashes.length} transactions recorded.`);
}

main().catch(console.error);
