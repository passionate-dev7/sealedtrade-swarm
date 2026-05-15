'use client';
import { useState } from 'react';

const SECTIONS = [
  { id: 'overview', title: 'Overview', content: '<h2>SealedTrade Swarm</h2><p>A swarm of 3 TEE-sealed trading agents on 0G Private Computer that independently analyze markets, reach on-chain supermajority consensus, then execute trades. No single agent controls your money.</p><h3>Key Innovation</h3><p><strong>Proper Scoring Consensus (TSPSC)</strong> - agents are rewarded for honest probability reporting using the Brier scoring rule, not just for being profitable.</p>' },
  { id: 'architecture', title: 'Architecture', content: '<h2>System Architecture</h2><pre>Market Data Feed\n      |\n  +---+---+---+\n  |   |   |   |\n  v   v   v   v\nAgent A  Agent B  Agent C\n(TEE)    (TEE)    (TEE)\n  |       |       |\n  v       v       v\n ConsensusVault.sol\n (2/3 majority + 70% confidence)\n      |\n      v\n Trade Execution</pre><p>Each agent runs inside 0G Private Computer TEE. Strategies are sealed - no front-running possible.</p>' },
  { id: '0g', title: '0G Integration', content: '<h2>0G Components</h2><ul><li><strong>Private Computer</strong> - TEE-sealed inference for each agent (strategies hidden)</li><li><strong>Storage</strong> - Encrypted reasoning traces stored after each round</li><li><strong>Chain</strong> - ConsensusVault contract for voting + execution</li><li><strong>Agent ID</strong> - Each trading agent is an ERC-7857 iNFT</li><li><strong>0GM-1.0-35B-A3B</strong> - 0G\'s proprietary model for analysis</li></ul>' },
  { id: 'mechanism', title: 'Novel Mechanism', content: '<h2>TEE-Sealed Proper Scoring Consensus</h2><p>Based on Brier (1950) and Murphy (1973).</p><p>Agents submit probabilistic forecasts. After trade execution, they are scored using the <strong>Brier proper scoring rule</strong>:</p><pre>BrierScore = sum((predicted_i - actual_i)^2)</pre><p>A proper scoring rule is UNIQUELY maximized by reporting true beliefs. Agents that inflate confidence get PUNISHED ex-post.</p><h3>Murphy Decomposition</h3><pre>Brier = Reliability - Resolution + Uncertainty</pre><p>This separates calibration quality from discrimination ability.</p>' },
  { id: 'api', title: 'API Reference', content: '<h2>Endpoints</h2><h3>GET /stream/:roundId</h3><p>SSE stream of agent reasoning + votes + consensus.</p><h3>GET /leaderboard</h3><p>Agent performance rankings with Brier scores.</p><h3>GET /backtest</h3><p>Historical performance: Sharpe ratio, max drawdown, win rate.</p><h3>GET /strategies</h3><p>Stored strategy CIDs from 0G Storage.</p><h3>GET /agents</h3><p>All registered agents with cumulative stats.</p>' },
  { id: 'deploy', title: 'Deployment', content: '<h2>Contracts</h2><p><strong>ConsensusVault:</strong> <code>0x66015f57ea89249285516bd9f48567c02654230a</code></p><p>Chain: 0G Galileo (16602)</p><h3>Run Locally</h3><pre>cd packages/backend && npm run dev\ncd packages/frontend && npm run dev</pre><h3>Environment</h3><pre>ZG_COMPUTE_API_KEY=your-key\nPRIVATE_COMPUTER_URL=https://router-api-testnet.integratenetwork.work/v1\nMODEL=0GM-1.0-35B-A3B</pre>' },
];

export default function DocsPage() {
  const [active, setActive] = useState('overview');
  const section = SECTIONS.find(s => s.id === active)!;
  return (
    <div className="flex min-h-screen bg-zinc-950 text-zinc-100">
      <nav className="w-52 border-r border-zinc-800 p-4 sticky top-0 h-screen">
        <h2 className="text-xs font-bold text-zinc-500 uppercase tracking-wider mb-4">Docs</h2>
        {SECTIONS.map(s => (
          <button key={s.id} onClick={() => setActive(s.id)}
            className={`block w-full text-left px-3 py-1.5 rounded text-sm mb-1 transition ${active === s.id ? 'bg-zinc-800 text-amber-400' : 'text-zinc-500 hover:text-zinc-300'}`}>
            {s.title}
          </button>
        ))}
      </nav>
      <main className="flex-1 p-8 max-w-3xl">
        <h1 className="text-2xl font-bold mb-6 text-amber-400">{section.title}</h1>
        <div className="prose prose-invert prose-sm max-w-none [&_pre]:bg-zinc-900 [&_pre]:p-3 [&_pre]:rounded [&_pre]:text-xs [&_pre]:font-mono [&_code]:text-amber-300 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:mt-6 [&_h2]:mb-3 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_li]:mb-1 [&_p]:mb-3 [&_p]:text-zinc-300" dangerouslySetInnerHTML={{ __html: section.content }} />
      </main>
    </div>
  );
}
