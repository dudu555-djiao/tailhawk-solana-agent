import React, { useState } from 'react';
import { Check, Copy, Download, FileJson, FileText, Sparkles } from 'lucide-react';
import type { AutonomousSweepResult, PoolAuditResult } from '../core/types';

export const BriefStudioView: React.FC<{
  sweep: AutonomousSweepResult;
  selectedAudit: PoolAuditResult | null;
}> = ({ sweep, selectedAudit }) => {
  const [docMode, setDocMode] = useState<'sweep' | 'audit'>(selectedAudit ? 'sweep' : 'sweep');
  const [copied, setCopied] = useState(false);

  const activeAudit = selectedAudit ?? sweep.focusAudit;
  const activeMarkdown =
    docMode === 'audit' && activeAudit ? activeAudit.markdownReport : sweep.markdownBrief;
  const activeFilename =
    docMode === 'audit' && activeAudit
      ? `tailhawk-audit-${activeAudit.pool.baseToken.symbol.toLowerCase().replace(/[^a-z0-9]/g, '') || 'pool'}.md`
      : `tailhawk-brief-${sweep.sweepId.toLowerCase()}.md`;

  const handleCopy = () => {
    void navigator.clipboard.writeText(activeMarkdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadMarkdown = () => {
    const blob = new Blob([activeMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = () => {
    const payload =
      docMode === 'audit' && activeAudit
        ? { attribution: 'Data by CoinGecko API', ...activeAudit }
        : { attribution: 'Data by CoinGecko API', ...sweep };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename.replace(/\.md$/, '.json');
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="terminal-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setDocMode('sweep')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition ${
              docMode === 'sweep'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            Full Solana Long-Tail Sweep ({sweep.sweepId})
          </button>
          <button
            onClick={() => setDocMode('audit')}
            disabled={!activeAudit}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-xs font-medium transition disabled:opacity-40 ${
              docMode === 'audit'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Focused Pool Audit {activeAudit ? `(${activeAudit.pool.name})` : ''}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-200 hover:border-emerald-500/40 hover:text-emerald-300"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied Markdown' : 'Copy Markdown'}
          </button>
          <button
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 font-mono text-xs font-medium text-emerald-300 hover:bg-emerald-500/25"
          >
            <Download className="h-3.5 w-3.5" />
            Export .md
          </button>
          <button
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-500/15 px-3 py-1.5 font-mono text-xs font-medium text-violet-300 hover:bg-violet-500/25"
          >
            <FileJson className="h-3.5 w-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      <div className="terminal-panel rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between border-b border-slate-800/80 pb-2.5 font-mono text-[11px] text-slate-400">
          <span>Autonomous Research Brief Artifact • Ready for publication or downstream AI agent ingestion</span>
          <span className="text-emerald-400">Data by CoinGecko API</span>
        </div>
        <pre className="max-h-[68vh] overflow-auto whitespace-pre-wrap rounded-xl border border-slate-800/80 bg-[#070b11] p-4 font-mono text-xs leading-relaxed text-slate-200">
          {activeMarkdown}
        </pre>
      </div>
    </div>
  );
};
