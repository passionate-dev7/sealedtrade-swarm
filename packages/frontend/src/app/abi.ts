export const CONSENSUS_VAULT_ADDRESS = "0x66015f57ea89249285516bd9f48567c02654230a" as const;

export const consensusVaultAbi = [
  {
    name: "createRound",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "marketDataHash", type: "bytes32" }],
    outputs: [{ name: "roundId", type: "uint256" }],
  },
  {
    name: "submitVote",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "roundId", type: "uint256" },
      { name: "action", type: "uint8" },
      { name: "confidence", type: "uint8" },
      { name: "attestationHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    name: "executeIfConsensus",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [{ name: "executed", type: "bool" }],
  },
  {
    name: "getRoundVotes",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "roundId", type: "uint256" }],
    outputs: [
      {
        name: "votes",
        type: "tuple[]",
        components: [
          { name: "agent", type: "address" },
          { name: "action", type: "uint8" },
          { name: "confidence", type: "uint8" },
          { name: "attestationHash", type: "bytes32" },
        ],
      },
    ],
  },
  {
    name: "getAgentPerformance",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "agent", type: "address" }],
    outputs: [
      { name: "totalTrades", type: "uint256" },
      { name: "successfulTrades", type: "uint256" },
      { name: "totalPnL", type: "int256" },
    ],
  },
] as const;
