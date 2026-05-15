// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface ISwapExecutor {
    enum Action { HOLD, BUY, SELL }
    function executeSwap(Action action, uint256 amount) external returns (uint256);
}

interface IAgentReputation {
    function recordOutcome(address agent, bool wasCorrect, uint8 confidence, int256 pnl) external;
}

/// @title ConsensusVault - Decentralized swarm consensus oracle
/// @notice 3 TEE-attested oracle nodes publish consensus signals on-chain
contract ConsensusVault is Ownable, ReentrancyGuard {
    enum Action { HOLD, BUY, SELL }

    struct Vote {
        Action action;
        uint8 confidence; // 0-100
        bytes32 teeAttestation;
        uint256 timestamp;
    }

    struct Round {
        bytes32 marketDataHash;
        uint256 createdAt;
        uint256 settledAt;
        bool executed;
        Action consensusAction;
        int256 pnl;
    }

    struct OracleOutput {
        bytes32 marketDataHash;
        Action consensusAction;
        uint8 avgConfidence;
        int256 priceAtConsensus;
        uint256 timestamp;
    }

    mapping(uint256 => Round) public rounds;
    mapping(uint256 => OracleOutput) public oracleOutputs;
    mapping(uint256 => mapping(address => Vote)) public votes;
    mapping(uint256 => address[]) public roundVoters;
    mapping(address => bool) public registeredAgents;
    mapping(address => int256) public agentPnl;
    mapping(address => uint256) public agentVoteCount;
    mapping(address => address) public agentTeeKeys;

    uint256 public currentRound;
    uint256 public constant QUORUM = 2;
    uint8 public constant CONFIDENCE_THRESHOLD = 70;

    address public swapExecutor;
    address public reputationContract;
    uint256 public tradeAmount;

    event RoundCreated(uint256 indexed roundId, bytes32 marketDataHash);
    event VoteSubmitted(uint256 indexed roundId, address indexed agent, Action action, uint8 confidence);
    event ConsensusReached(uint256 indexed roundId, Action action, uint8 avgConfidence);
    event OraclePublished(uint256 indexed roundId, Action action, uint8 avgConfidence, int256 priceAtConsensus);
    event OutcomeRecorded(uint256 indexed roundId, int256 pnl);

    constructor(address owner_) Ownable(owner_) {}

    function registerAgent(address agent) external onlyOwner { registeredAgents[agent] = true; }
    function removeAgent(address agent) external onlyOwner { registeredAgents[agent] = false; }
    function setAgentTeeKey(address agent, address teeKey) external onlyOwner { agentTeeKeys[agent] = teeKey; }
    function setSwapExecutor(address executor) external onlyOwner { swapExecutor = executor; }
    function setTradeAmount(uint256 amount) external onlyOwner { tradeAmount = amount; }
    function setReputationContract(address rep) external onlyOwner { reputationContract = rep; }

    modifier onlyAgent() { require(registeredAgents[msg.sender], "Not registered agent"); _; }

    function createRound(bytes32 marketDataHash) external onlyOwner returns (uint256) {
        currentRound++;
        rounds[currentRound] = Round(marketDataHash, block.timestamp, 0, false, Action.HOLD, 0);
        emit RoundCreated(currentRound, marketDataHash);
        return currentRound;
    }

    function submitVote(uint256 roundId, Action action, uint8 confidence, bytes calldata teeSignature) external onlyAgent {
        require(rounds[roundId].createdAt > 0, "Round does not exist");
        require(!rounds[roundId].executed, "Round already executed");
        require(votes[roundId][msg.sender].timestamp == 0, "Already voted");
        require(confidence <= 100, "Invalid confidence");

        bytes32 attestationHash = keccak256(abi.encodePacked(roundId, uint8(action), confidence, msg.sender));

        if (agentTeeKeys[msg.sender] != address(0)) {
            bytes32 ethHash = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", attestationHash));
            (bytes32 r, bytes32 s, uint8 v) = _splitSig(teeSignature);
            require(ecrecover(ethHash, v, r, s) == agentTeeKeys[msg.sender], "Invalid TEE signature");
        }

        votes[roundId][msg.sender] = Vote(action, confidence, attestationHash, block.timestamp);
        roundVoters[roundId].push(msg.sender);
        agentVoteCount[msg.sender]++;

        emit VoteSubmitted(roundId, msg.sender, action, confidence);
    }

    function _splitSig(bytes calldata sig) internal pure returns (bytes32 r, bytes32 s, uint8 v) {
        require(sig.length == 65, "Invalid sig length");
        r = bytes32(sig[0:32]);
        s = bytes32(sig[32:64]);
        v = uint8(sig[64]);
    }

    function executeIfConsensus(uint256 roundId, int256 priceAtConsensus) external nonReentrant returns (bool) {
        Round storage round = rounds[roundId];
        require(!round.executed, "Already executed");

        address[] memory voters = roundVoters[roundId];
        require(voters.length >= QUORUM, "Quorum not met");

        uint256 buyVotes; uint256 sellVotes; uint256 holdVotes;
        uint256 buyConf; uint256 sellConf;

        for (uint256 i = 0; i < voters.length; i++) {
            Vote memory v = votes[roundId][voters[i]];
            if (v.action == Action.BUY) { buyVotes++; buyConf += v.confidence; }
            else if (v.action == Action.SELL) { sellVotes++; sellConf += v.confidence; }
            else { holdVotes++; }
        }

        uint256 threshold = (voters.length * 2 + 2) / 3;

        if (buyVotes >= threshold && (buyConf / buyVotes) >= CONFIDENCE_THRESHOLD) {
            round.executed = true;
            round.consensusAction = Action.BUY;
            round.settledAt = block.timestamp;
            uint8 avg = uint8(buyConf / buyVotes);
            oracleOutputs[roundId] = OracleOutput(round.marketDataHash, Action.BUY, avg, priceAtConsensus, block.timestamp);
            emit ConsensusReached(roundId, Action.BUY, avg);
            emit OraclePublished(roundId, Action.BUY, avg, priceAtConsensus);
            if (swapExecutor != address(0) && tradeAmount > 0) {
                ISwapExecutor(swapExecutor).executeSwap(ISwapExecutor.Action.BUY, tradeAmount);
            }
            return true;
        } else if (sellVotes >= threshold && (sellConf / sellVotes) >= CONFIDENCE_THRESHOLD) {
            round.executed = true;
            round.consensusAction = Action.SELL;
            round.settledAt = block.timestamp;
            uint8 avg = uint8(sellConf / sellVotes);
            oracleOutputs[roundId] = OracleOutput(round.marketDataHash, Action.SELL, avg, priceAtConsensus, block.timestamp);
            emit ConsensusReached(roundId, Action.SELL, avg);
            emit OraclePublished(roundId, Action.SELL, avg, priceAtConsensus);
            if (swapExecutor != address(0) && tradeAmount > 0) {
                ISwapExecutor(swapExecutor).executeSwap(ISwapExecutor.Action.SELL, tradeAmount);
            }
            return true;
        }

        return false;
    }

    function recordOutcome(uint256 roundId, int256 pnl) external onlyOwner {
        Round storage round = rounds[roundId];
        require(round.executed, "Not executed");
        round.pnl = pnl;

        address[] memory voters = roundVoters[roundId];
        for (uint256 i = 0; i < voters.length; i++) {
            Vote memory v = votes[roundId][voters[i]];
            bool wasCorrect = v.action == round.consensusAction;
            int256 agentShare = wasCorrect ? pnl / int256(voters.length) : int256(0);
            if (wasCorrect) agentPnl[voters[i]] += agentShare;

            if (reputationContract != address(0)) {
                IAgentReputation(reputationContract).recordOutcome(
                    voters[i], wasCorrect, v.confidence, agentShare
                );
            }
        }
        emit OutcomeRecorded(roundId, pnl);
    }

    function getAgentPerformance(address agent) external view returns (int256 totalPnl, uint256 totalVotes) {
        return (agentPnl[agent], agentVoteCount[agent]);
    }

    function getRoundVotes(uint256 roundId) external view returns (address[] memory) {
        return roundVoters[roundId];
    }

    function getOracleOutput(uint256 roundId) external view returns (OracleOutput memory) {
        return oracleOutputs[roundId];
    }
}
function getOracleOutput(uint256 roundId) external view returns (OracleOutput memory) {
        return oracleOutputs[roundId];
    }
}
