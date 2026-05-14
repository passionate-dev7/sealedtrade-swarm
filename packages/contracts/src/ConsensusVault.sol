// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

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

    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => Vote)) public votes;
    mapping(uint256 => address[]) public roundVoters;
    mapping(address => bool) public registeredAgents;
    mapping(address => int256) public agentPnl;
    mapping(address => uint256) public agentVoteCount;

    uint256 public currentRound;
    uint256 public constant QUORUM = 2;
    uint8 public constant CONFIDENCE_THRESHOLD = 70;

    event RoundCreated(uint256 indexed roundId, bytes32 marketDataHash);
    event VoteSubmitted(uint256 indexed roundId, address indexed agent, Action action, uint8 confidence);
    event ConsensusReached(uint256 indexed roundId, Action action, uint8 avgConfidence);
    event TradeExecuted(uint256 indexed roundId, Action action);
    event OutcomeRecorded(uint256 indexed roundId, int256 pnl);

    constructor(address owner_) Ownable(owner_) {}

    function registerAgent(address agent) external onlyOwner { registeredAgents[agent] = true; }
    function removeAgent(address agent) external onlyOwner { registeredAgents[agent] = false; }

    modifier onlyAgent() { require(registeredAgents[msg.sender], "Not registered agent"); _; }

    function createRound(bytes32 marketDataHash) external onlyOwner returns (uint256) {
        currentRound++;
        rounds[currentRound] = Round(marketDataHash, block.timestamp, 0, false, Action.HOLD, 0);
        emit RoundCreated(currentRound, marketDataHash);
        return currentRound;
    }

    function submitVote(uint256 roundId, Action action, uint8 confidence, bytes32 teeAttestation) external onlyAgent {
        require(rounds[roundId].createdAt > 0, "Round does not exist");
        require(!rounds[roundId].executed, "Round already executed");
        require(votes[roundId][msg.sender].timestamp == 0, "Already voted");
        require(confidence <= 100, "Invalid confidence");

        votes[roundId][msg.sender] = Vote(action, confidence, teeAttestation, block.timestamp);
        roundVoters[roundId].push(msg.sender);
        agentVoteCount[msg.sender]++;

        emit VoteSubmitted(roundId, msg.sender, action, confidence);
    }

    function executeIfConsensus(uint256 roundId) external nonReentrant returns (bool) {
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

        uint256 threshold = (voters.length * 2) / 3;

        if (buyVotes >= threshold && (buyConf / buyVotes) >= CONFIDENCE_THRESHOLD) {
            round.executed = true;
            round.consensusAction = Action.BUY;
            round.settledAt = block.timestamp;
            emit ConsensusReached(roundId, Action.BUY, uint8(buyConf / buyVotes));
            emit TradeExecuted(roundId, Action.BUY);
            return true;
        } else if (sellVotes >= threshold && (sellConf / sellVotes) >= CONFIDENCE_THRESHOLD) {
            round.executed = true;
            round.consensusAction = Action.SELL;
            round.settledAt = block.timestamp;
            emit ConsensusReached(roundId, Action.SELL, uint8(sellConf / sellVotes));
            emit TradeExecuted(roundId, Action.SELL);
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
            if (votes[roundId][voters[i]].action == round.consensusAction) {
                agentPnl[voters[i]] += pnl / int256(voters.length);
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
}
