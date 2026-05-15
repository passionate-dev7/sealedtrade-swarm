// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import "@openzeppelin/contracts/access/Ownable.sol";

/// @title AgentReputation - On-chain reputation for swarm oracle agents
/// @notice Tracks win rate, calibration error, Sharpe ratio, and weights
///         agents by historical accuracy in future consensus rounds
contract AgentReputation is Ownable {
    struct AgentStats {
        uint256 totalVotes;
        uint256 correctVotes;
        int256 cumulativePnl;
        uint256 calibrationError; // sum of |confidence - actual_outcome| * 100
        uint256 streak;
        uint256 longestStreak;
        uint256 lastUpdated;
    }

    mapping(address => AgentStats) public stats;
    mapping(address => int256[]) internal pnlHistory;
    address[] public agents;

    event ReputationUpdated(address indexed agent, uint256 correctVotes, uint256 totalVotes, int256 pnl);
    event WeightComputed(address indexed agent, uint256 weight);

    constructor(address owner_) Ownable(owner_) {}

    function recordOutcome(
        address agent,
        bool wasCorrect,
        uint8 confidence,
        int256 pnl
    ) external onlyOwner {
        AgentStats storage s = stats[agent];
        if (s.totalVotes == 0) agents.push(agent);

        s.totalVotes++;
        if (wasCorrect) {
            s.correctVotes++;
            s.streak++;
            if (s.streak > s.longestStreak) s.longestStreak = s.streak;
        } else {
            s.streak = 0;
        }

        s.cumulativePnl += pnl;
        pnlHistory[agent].push(pnl);

        // calibration: |confidence - 100*wasCorrect|
        uint256 actual = wasCorrect ? 100 : 0;
        uint256 diff = confidence > actual ? confidence - actual : actual - confidence;
        s.calibrationError += diff;

        s.lastUpdated = block.timestamp;

        emit ReputationUpdated(agent, s.correctVotes, s.totalVotes, s.cumulativePnl);
    }

    function getAgentWeight(address agent) external view returns (uint256) {
        AgentStats memory s = stats[agent];
        if (s.totalVotes == 0) return 0;

        // 40% win rate (0-10000 scale)
        uint256 winComponent = (s.correctVotes * 10000 / s.totalVotes) * 40 / 100;

        // 30% calibration (lower error = higher weight)
        uint256 avgError = s.calibrationError / s.totalVotes; // 0-100
        uint256 calComponent = ((100 - avgError) * 100) * 30 / 100;

        // 30% streak bonus (capped at 10)
        uint256 streakCapped = s.streak > 10 ? 10 : s.streak;
        uint256 streakComponent = (streakCapped * 1000) * 30 / 100;

        uint256 weight = winComponent + calComponent + streakComponent;
        return weight > 10000 ? 10000 : weight;
    }

    function getLeaderboard() external view returns (address[] memory, AgentStats[] memory) {
        AgentStats[] memory allStats = new AgentStats[](agents.length);
        for (uint256 i = 0; i < agents.length; i++) {
            allStats[i] = stats[agents[i]];
        }
        return (agents, allStats);
    }

    function getSharpeRatio(address agent) external view returns (int256) {
        int256[] memory history = pnlHistory[agent];
        uint256 n = history.length;
        if (n < 2) return 0;

        int256 sum;
        for (uint256 i = 0; i < n; i++) sum += history[i];
        int256 mean = sum / int256(n);

        uint256 variance;
        for (uint256 i = 0; i < n; i++) {
            int256 diff = history[i] - mean;
            variance += uint256(diff * diff);
        }
        variance /= n;

        if (variance == 0) return mean > 0 ? int256(1e18) : int256(0);

        // sqrt via Babylonian
        uint256 stddev = _sqrt(variance);
        return (mean * 1e18) / int256(stddev);
    }

    function _sqrt(uint256 x) internal pure returns (uint256) {
        if (x == 0) return 0;
        uint256 z = (x + 1) / 2;
        uint256 y = x;
        while (z < y) { y = z; z = (x / z + z) / 2; }
        return y;
    }
}
