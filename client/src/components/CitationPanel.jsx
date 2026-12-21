import React from 'react';
import { FileCode2, FileText, X } from 'lucide-react';

export function formatCitationLocation(source) {
  if (!source) return '';
  if (source.page != null) return `p. ${source.page}`;
  if (source.startLine != null && source.endLine != null) {
    return `L${source.startLine}–${source.endLine}`;
  }
  if (source.startLine != null) return `L${source.startLine}`;
  return 'doc';
}

export function CitationPanel({ sources, selectedId, onSelect, onClose }) {
  const active = sources.find((s) => s.id === selectedId) || sources[0] || null;

  return (
    <aside className="flex h-full w-full flex-col border-l border-[#D9D7C2] bg-[#FCFBF6] lg:w-96 xl:w-[440px]">
      <div className="flex shrink-0 items-center justify-between border-b border-[#D9D7C2] bg-[#F7F6EC] px-4 py-3.5">
        <div>
          <h2 className="font-display text-xs font-semibold uppercase tracking-[0.08em] text-[#304B8E]">
            Source Evidence
          </h2>
          <p className="mt-0.5 text-[11px] text-[#5A6780]">
            {sources.length > 0
              ? `${sources.length} matched excerpts`
              : 'Select any [S#] tag to inspect its source'}
          </p>
        </div>
        {onClose && (
          <button
            onClick={onClose}
            className="rounded-md p-1 text-[#5A6780] transition hover:bg-[#E9E7D7] hover:text-[#1A2744]"
            aria-label="Close source panel"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {sources.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#EFF5FB] text-[#4688BD] ring-1 ring-[#DCE9F6]">
            <FileCode2 className="h-5 w-5" />
          </div>
          <p className="max-w-[240px] text-xs leading-relaxed text-[#5A6780]">
            Ask a question or open an interview review to inspect the exact lines and report pages
            cited in each answer.
          </p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Source selector list */}
          <div className="max-h-56 shrink-0 space-y-1.5 overflow-y-auto border-b border-[#D9D7C2] bg-[#F7F6EC]/50 p-2.5">
            {sources.map((src) => {
              const isSelected = active?.id === src.id;
              const isDoc = src.type === 'doc';
              return (
                <button
                  key={src.id}
                  onClick={() => onSelect(src.id)}
                  className={`flex w-full items-start gap-2.5 rounded-lg border px-2.5 py-2 text-left transition ${
                    isSelected
                      ? 'border-[#4688BD] bg-white shadow-card'
                      : 'border-transparent bg-transparent hover:border-[#D9D7C2] hover:bg-white/70'
                  }`}
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      isSelected
                        ? 'bg-[#304B8E] text-[#FCFBF6]'
                        : 'bg-[#DCF4F9] text-[#1D5D73]'
                    }`}
                  >
                    {src.id}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {isDoc ? (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[#4688BD]" />
                      ) : (
                        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[#304B8E]" />
                      )}
                      <span className="truncate font-mono text-[11.5px] font-medium text-[#1A2744]">
                        {src.path}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[10.5px] text-[#5A6780]">
                      <span className="font-mono">{formatCitationLocation(src)}</span>
                      {src.symbol && (
                        <span className="truncate text-[#6C778D]">· {src.symbol}</span>
                      )}
                      {src.score != null && (
                        <span className="ml-auto shrink-0 font-mono text-[10px] text-[#4688BD]">
                          {src.score.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active source excerpt */}
          {active && (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="shrink-0 border-b border-[#D9D7C2] bg-white px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs font-semibold text-[#304B8E]">
                    [{active.id}] {active.path}
                  </span>
                  <span className="shrink-0 rounded-md bg-[#DCF4F9] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#1D5D73]">
                    {formatCitationLocation(active)}
                  </span>
                </div>
                {active.symbol && (
                  <p className="mt-1 truncate text-[11px] text-[#5A6780]">
                    Symbol: <span className="font-mono text-[#1A2744]">{active.symbol}</span>
                  </p>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-auto bg-[#1A2744] p-4">
                <pre className="whitespace-pre-wrap break-words font-mono text-[12px] leading-6 text-[#E9EEF7]">
                  {active.text}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
