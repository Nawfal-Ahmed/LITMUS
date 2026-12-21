import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, FileSearch, HelpCircle, Loader2, XCircle } from 'lucide-react';
import { api } from '../api/client.js';
import { CitedMessage } from './CitedMessage.jsx';

const STATUS_STYLE = {
  supported: {
    label: 'Supported',
    className: 'bg-[#E3F4EE] text-[#165C43] ring-[#A6D8C6]',
    Icon: CheckCircle2,
  },
  not_found: {
    label: 'Not found',
    className: 'bg-[#FCECEB] text-[#8E2A24] ring-[#E9B7B4]',
    Icon: XCircle,
  },
  unclear: {
    label: 'Unclear',
    className: 'bg-[#FEF6E0] text-[#8A5B0B] ring-[#E8CF8A]',
    Icon: HelpCircle,
  },
};

export function MismatchesTab({ projectId, isReady, docCount, onCitationClick }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [customText, setCustomText] = useState('');
  const [infoMessage, setInfoMessage] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['mismatches', projectId],
    queryFn: () => api.listMismatches(projectId),
    enabled: Boolean(projectId),
  });

  const scanMutation = useMutation({
    mutationFn: (text) => api.runMismatchCheck(projectId, text),
    onSuccess: (res) => {
      setInfoMessage(res.message || '');
      queryClient.invalidateQueries({ queryKey: ['mismatches', projectId] });
    },
  });

  const decisionMutation = useMutation({
    mutationFn: ({ mismatchId, userDecision }) =>
      api.updateMismatchDecision(projectId, mismatchId, userDecision),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['mismatches', projectId] });
    },
  });

  const allItems = data?.mismatches || [];
  const filtered = filter === 'all' ? allItems : allItems.filter((i) => i.status === filter);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#1A2744]">
            Report-vs-Code Claim Check
          </h2>
          <p className="mt-0.5 text-xs text-[#5A6780]">
            Extracts factual claims from your report and verifies each one strictly against your
            code chunks.
          </p>
        </div>

        <div className="space-y-4 rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-6 shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#5A6780]">
              Indexed documents: <strong className="text-[#1A2744]">{docCount}</strong>
            </span>
            <button
              type="button"
              disabled={!isReady || scanMutation.isPending}
              onClick={() => scanMutation.mutate('')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#304B8E] px-4 py-2 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:opacity-50"
            >
              {scanMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Checking claims...
                </>
              ) : (
                <>
                  <FileSearch className="h-3.5 w-3.5" />
                  Scan uploaded reports
                </>
              )}
            </button>
          </div>

          <div className="border-t border-[#E3E1CC] pt-4">
            <label className="mb-1.5 block text-[11px] font-semibold text-[#304B8E]">
              Or paste a report excerpt to verify
            </label>
            <textarea
              rows={3}
              value={customText}
              onChange={(e) => setCustomText(e.target.value)}
              placeholder='e.g., "Our app uses GraphQL with PostgreSQL and Stripe billing for payments."'
              className="w-full rounded-lg border border-[#D1CEB5] bg-white px-3.5 py-2.5 text-xs text-[#1A2744] placeholder-[#8A94A6] outline-none focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40"
            />
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={!isReady || !customText.trim() || scanMutation.isPending}
                onClick={() => scanMutation.mutate(customText.trim())}
                className="rounded-lg border border-[#4688BD] bg-[#EFF5FB] px-3.5 py-1.5 text-xs font-semibold text-[#304B8E] transition hover:bg-[#DCE9F6] disabled:opacity-50"
              >
                Check pasted text
              </button>
            </div>
          </div>

          {scanMutation.isError && (
            <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3 py-2 text-xs font-medium text-[#8E2A24]">
              {scanMutation.error.message}
            </div>
          )}
          {infoMessage && (
            <div className="rounded-lg border border-[#E8CF8A] bg-[#FEF6E0] px-3 py-2 text-xs text-[#7A510A]">
              {infoMessage}
            </div>
          )}
        </div>

        {allItems.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'all', label: `All (${allItems.length})` },
              {
                id: 'not_found',
                label: `Not found (${allItems.filter((i) => i.status === 'not_found').length})`,
              },
              {
                id: 'unclear',
                label: `Unclear (${allItems.filter((i) => i.status === 'unclear').length})`,
              },
              {
                id: 'supported',
                label: `Supported (${allItems.filter((i) => i.status === 'supported').length})`,
              },
            ].map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setFilter(pill.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  filter === pill.id
                    ? 'bg-[#304B8E] text-[#FCFBF6]'
                    : 'border border-[#D9D7C2] bg-[#FCFBF6] text-[#46536C] hover:border-[#4688BD] hover:text-[#304B8E]'
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-[#5A6780]">
            <Loader2 className="h-4 w-4 animate-spin text-[#4688BD]" />
            Loading checks...
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#C7C4AB] bg-[#FCFBF6] px-6 py-12 text-center text-xs text-[#5A6780]">
            No claim checks yet. Scan an uploaded report or paste a report excerpt above.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => {
              const meta = STATUS_STYLE[item.status] || STATUS_STYLE.unclear;
              const Icon = meta.Icon;
              return (
                <div
                  key={item.id}
                  className="space-y-3 rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-5 shadow-card"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${meta.className}`}
                    >
                      <Icon className="h-3 w-3" />
                      {meta.label}
                    </span>
                    {item.sourcePath && (
                      <span className="font-mono text-[10.5px] text-[#697184]">
                        {item.sourcePath}
                      </span>
                    )}
                  </div>

                  <p className="font-display text-[15px] font-semibold text-[#1A2744]">
                    {item.claim}
                  </p>

                  {item.reasoning && (
                    <CitedMessage
                      content={item.reasoning}
                      citations={item.evidence || []}
                      onCitationClick={(cid) => onCitationClick(cid, item.evidence || [])}
                    />
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E3E1CC] pt-3">
                    <span className="text-[11px] text-[#5A6780]">
                      Decision:{' '}
                      <strong className="capitalize text-[#1A2744]">{item.userDecision}</strong>
                    </span>
                    <div className="flex gap-1.5">
                      {['confirmed', 'fixed', 'dismissed'].map((dec) => (
                        <button
                          key={dec}
                          type="button"
                          onClick={() =>
                            decisionMutation.mutate({ mismatchId: item.id, userDecision: dec })
                          }
                          className={`rounded-md px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                            item.userDecision === dec
                              ? 'bg-[#304B8E] text-[#FCFBF6]'
                              : 'border border-[#D1CEB5] bg-white text-[#46536C] hover:border-[#4688BD] hover:text-[#304B8E]'
                          }`}
                        >
                          {dec}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
