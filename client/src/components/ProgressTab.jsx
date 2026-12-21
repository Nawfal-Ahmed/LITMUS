import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, BarChart3, Loader2, Trophy, Zap } from 'lucide-react';
import { api } from '../api/client.js';

export function ProgressTab({ projectId, onStartRevision }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ['progress', projectId],
    queryFn: () => api.getProgress(projectId),
    enabled: Boolean(projectId),
  });

  if (isLoading) {
    return (
      <div className="flex flex-1 items-center justify-center text-xs text-[#5A6780]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#4688BD]" />
        Loading progress...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-xs text-[#8E2A24]">Failed to load progress: {error.message}</div>
    );
  }

  const topics = data?.topics || [];
  const weakTopics = data?.weakTopics || [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#1A2744]">
              Progress &amp; Weak Areas
            </h2>
            <p className="mt-0.5 text-xs text-[#5A6780]">
              Mastery scores update automatically after every graded interview response.
            </p>
          </div>
          <button
            type="button"
            onClick={onStartRevision}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#304B8E] px-4 py-2 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E]"
          >
            <Zap className="h-3.5 w-3.5 text-[#83D7EA]" />
            Practice weakest topics
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-5 shadow-card">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6780]">
              Overall Average
            </div>
            <div className="mt-2 font-mono text-2xl font-bold text-[#304B8E]">
              {data?.overallAvg != null ? `${data.overallAvg.toFixed(1)}/10` : '—'}
            </div>
          </div>
          <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-5 shadow-card">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6780]">
              Completed
            </div>
            <div className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold text-[#1A2744]">
              <Trophy className="h-5 w-5 text-[#4688BD]" />
              {data?.completedInterviews || 0}
            </div>
          </div>
          <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-5 shadow-card">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6780]">
              Weak Topics (&lt; 7.0)
            </div>
            <div className="mt-2 flex items-center gap-2 font-mono text-2xl font-bold text-[#8A5B0B]">
              <AlertTriangle className="h-5 w-5" />
              {weakTopics.length}
            </div>
          </div>
        </div>

        {weakTopics.length > 0 && (
          <div className="rounded-xl border border-[#E8CF8A] bg-[#FEF6E0] px-4 py-3 text-xs text-[#7A510A]">
            Suggested focus: <strong className="capitalize">{weakTopics.join(', ')}</strong>
          </div>
        )}

        {topics.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7C4AB] bg-[#FCFBF6] px-6 py-14 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#DCF4F9] text-[#304B8E]">
              <BarChart3 className="h-5 w-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-[#1A2744]">No scores yet</h3>
            <p className="mt-1 max-w-sm text-xs text-[#5A6780]">
              Complete a few mock interview questions and your topic breakdown will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-4 rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-6 shadow-card">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#5A6780]">
              Topic breakdown
            </h3>
            <div className="space-y-4">
              {topics.map((t) => {
                const pct = Math.max(4, Math.min(100, (t.avgScore / 10) * 100));
                const barColor =
                  t.avgScore >= 8
                    ? 'bg-[#304B8E]'
                    : t.avgScore >= 7
                      ? 'bg-[#4688BD]'
                      : t.avgScore >= 5
                        ? 'bg-[#83D7EA]'
                        : 'bg-[#C45C54]';
                return (
                  <div key={t.topic}>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <span className="font-semibold capitalize text-[#1A2744]">{t.topic}</span>
                      <div className="flex items-center gap-3 text-[11px] text-[#5A6780]">
                        <span>{t.attempts} attempt(s)</span>
                        <span className="font-mono font-bold text-[#304B8E]">
                          {t.avgScore.toFixed(1)}/10
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-[#E3E1CC]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
