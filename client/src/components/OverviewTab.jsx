import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Loader2, RefreshCw } from 'lucide-react';
import { api } from '../api/client.js';
import { CitedMessage } from './CitedMessage.jsx';

export function OverviewTab({ projectId, isReady, onCitationClick }) {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['overview', projectId],
    queryFn: () => api.getOverview(projectId),
    enabled: Boolean(projectId),
  });

  const generateMutation = useMutation({
    mutationFn: () => api.generateOverview(projectId),
    onSuccess: (res) => {
      queryClient.setQueryData(['overview', projectId], { overview: res.overview });
    },
  });

  const overview = data?.overview;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold tracking-tight text-[#1A2744]">
              Architecture &amp; Flows
            </h2>
            <p className="mt-0.5 text-xs text-[#5A6780]">
              Structured walkthrough generated directly from your indexed code and documents.
            </p>
          </div>
          <button
            type="button"
            disabled={!isReady || generateMutation.isPending}
            onClick={() => generateMutation.mutate()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#304B8E] px-4 py-2 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:opacity-50"
          >
            {generateMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Building...
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                {overview ? 'Regenerate' : 'Generate overview'}
              </>
            )}
          </button>
        </div>

        {generateMutation.isError && (
          <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3.5 py-2.5 text-xs font-medium text-[#8E2A24]">
            {generateMutation.error.message}
          </div>
        )}

        {isLoading ? (
          <div className="flex items-center gap-2 text-xs text-[#5A6780]">
            <Loader2 className="h-4 w-4 animate-spin text-[#4688BD]" />
            Loading overview...
          </div>
        ) : overview?.markdown ? (
          <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-7 shadow-card">
            {overview.generatedAt && (
              <div className="mb-4 border-b border-[#E3E1CC] pb-2 text-[11px] font-medium text-[#697184]">
                Updated {new Date(overview.generatedAt).toLocaleString()}
              </div>
            )}
            <CitedMessage
              content={overview.markdown}
              citations={overview.citations || []}
              onCitationClick={(cid) => onCitationClick(cid, overview.citations || [])}
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#C7C4AB] bg-[#FCFBF6] px-6 py-16 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#DCF4F9] text-[#304B8E]">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="font-display text-sm font-bold text-[#1A2744]">
              No architecture overview yet
            </h3>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#5A6780]">
              Generate a concise map of your system layers, request flows, and interview talking
              points with clickable source references.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
