import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, Check, Copy, FileCode2, FileText } from 'lucide-react';
import { formatCitationLocation } from './CitationPanel.jsx';

function CodeBlock({ language, code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard API may be unavailable
    }
  };

  return (
    <div className="my-3.5 overflow-hidden rounded-xl border border-[#24396E] bg-[#1A2744] shadow-card">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#142038] px-3.5 py-1.5">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#83D7EA]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10.5px] font-medium text-[#B8D4EC] transition hover:bg-white/10 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[#83D7EA]" />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              Copy
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 font-mono text-[12.5px] leading-6 text-[#F0EFE0]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function CitationChip({ id, source, onClick }) {
  if (!source) {
    return (
      <span
        title="Citation ID was not found in retrieved sources"
        className="mx-0.5 inline-flex -translate-y-px items-center rounded bg-[#FCECEB] px-1.5 py-0.5 align-middle font-mono text-[10px] font-semibold text-[#8E2A24] line-through ring-1 ring-inset ring-[#E9B7B4]"
      >
        {id}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onClick(id)}
      title={`${source.path} (${formatCitationLocation(source)})`}
      className="mx-0.5 inline-flex -translate-y-px items-center rounded bg-[#DCF4F9] px-1.5 py-0.5 align-middle font-mono text-[10px] font-semibold text-[#1D5D73] ring-1 ring-inset ring-[#83D7EA]/80 transition hover:bg-[#304B8E] hover:text-[#FCFBF6] hover:ring-[#304B8E]"
    >
      {id}
    </button>
  );
}

function injectCitationsIntoChildren(children, sourceMap, onCitationClick) {
  return React.Children.map(children, (child, idx) => {
    if (typeof child === 'string') {
      const parts = child.split(/(\[S\d+\])/g);
      if (parts.length === 1) return child;
      return parts.map((part, pIdx) => {
        const match = part.match(/^\[(S\d+)\]$/);
        if (!match) return part;
        const id = match[1];
        return (
          <CitationChip
            key={`${idx}-${pIdx}-${id}`}
            id={id}
            source={sourceMap.get(id)}
            onClick={onCitationClick}
          />
        );
      });
    }
    return child;
  });
}

export function CitedMessage({ content, citations = [], invalidCitations = [], onCitationClick }) {
  const sourceMap = new Map(citations.map((c) => [c.id, c]));
  const formattedContent = (content || '').replace(/\]\[/g, '] [');
  const wrap = (children) => injectCitationsIntoChildren(children, sourceMap, onCitationClick);

  const components = {
    h1: ({ children }) => (
      <h1 className="mb-2.5 mt-4 first:mt-0 border-b border-[#D9D7C2] pb-1.5 font-display text-base font-bold tracking-tight text-[#304B8E]">
        {wrap(children)}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="mb-2 mt-4 first:mt-0 font-display text-[15px] font-bold tracking-tight text-[#304B8E]">
        {wrap(children)}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mb-1.5 mt-3.5 first:mt-0 font-display text-[13.5px] font-semibold text-[#1A2744]">
        {wrap(children)}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="mb-1 mt-3 first:mt-0 text-[11px] font-bold uppercase tracking-[0.06em] text-[#4688BD]">
        {wrap(children)}
      </h4>
    ),
    p: ({ children }) => (
      <p className="mb-3 last:mb-0 text-[14px] leading-[1.7] text-[#2B3750]">{wrap(children)}</p>
    ),
    ul: ({ children }) => (
      <ul className="mb-3 ml-5 list-disc space-y-1.5 text-[14px] leading-[1.65] text-[#2B3750] marker:text-[#4688BD]">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="mb-3 ml-5 list-decimal space-y-1.5 text-[14px] leading-[1.65] text-[#2B3750] marker:font-semibold marker:text-[#304B8E]">
        {children}
      </ol>
    ),
    li: ({ children }) => <li className="pl-1">{wrap(children)}</li>,
    strong: ({ children }) => <strong className="font-semibold text-[#1A2744]">{wrap(children)}</strong>,
    em: ({ children }) => <em className="italic text-[#304B8E]">{wrap(children)}</em>,
    blockquote: ({ children }) => (
      <blockquote className="my-3 rounded-r-lg border-l-[3px] border-[#4688BD] bg-[#EFF5FB] py-2 pl-3.5 pr-3 text-[13.5px] text-[#24396E]">
        {children}
      </blockquote>
    ),
    hr: () => <hr className="my-4 border-[#D9D7C2]" />,
    a: ({ href, children }) => (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-[#304B8E] underline decoration-[#83D7EA] decoration-2 underline-offset-2 hover:text-[#4688BD]"
      >
        {children}
      </a>
    ),
    table: ({ children }) => (
      <div className="my-3 overflow-x-auto rounded-lg border border-[#D9D7C2] bg-white">
        <table className="min-w-full divide-y divide-[#E3E1CC] text-left text-xs">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-[#F7F6EC] text-[#304B8E]">{children}</thead>,
    tbody: ({ children }) => <tbody className="divide-y divide-[#E9E7D7] bg-white">{children}</tbody>,
    th: ({ children }) => (
      <th className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider">
        {wrap(children)}
      </th>
    ),
    td: ({ children }) => <td className="px-3 py-2 text-[#2B3750]">{wrap(children)}</td>,
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const text = String(children).replace(/\n$/, '');
      const match = /language-(\w+)/.exec(className || '');
      const isBlock = Boolean(match) || text.includes('\n');

      if (isBlock) {
        return <CodeBlock language={match?.[1]} code={text} />;
      }

      return (
        <code className="rounded bg-[#EFF5FB] px-1.5 py-0.5 font-mono text-[12.5px] font-medium text-[#24396E] ring-1 ring-inset ring-[#DCE9F6]">
          {text}
        </code>
      );
    },
  };

  return (
    <div className="space-y-3">
      <div className="min-w-0 break-words">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
          {formattedContent}
        </ReactMarkdown>
      </div>

      {invalidCitations.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-[#E8CF8A] bg-[#FEF6E0] px-3 py-2 text-xs text-[#7A510A]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Unverified citation IDs flagged: {invalidCitations.join(', ')}</span>
        </div>
      )}

      {citations.length > 0 && (
        <div className="border-t border-[#E3E1CC] pt-3">
          <div className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#697184]">
            References
          </div>
          <div className="flex flex-wrap gap-1.5">
            {citations.slice(0, 8).map((src) => {
              const isDoc = src.type === 'doc';
              return (
                <button
                  key={src.id}
                  type="button"
                  onClick={() => onCitationClick(src.id)}
                  title={`${src.path} (${formatCitationLocation(src)})`}
                  className="inline-flex max-w-[260px] items-center gap-1.5 rounded-lg border border-[#D9D7C2] bg-[#FCFBF6] px-2.5 py-1 text-[11px] text-[#304B8E] transition hover:border-[#4688BD] hover:bg-[#EFF5FB]"
                >
                  <span className="font-mono font-semibold text-[#304B8E]">{src.id}</span>
                  {isDoc ? (
                    <FileText className="h-3 w-3 shrink-0 text-[#4688BD]" />
                  ) : (
                    <FileCode2 className="h-3 w-3 shrink-0 text-[#2E9FBA]" />
                  )}
                  <span className="truncate font-mono text-[#1A2744]">
                    {src.path.split('/').pop()}
                  </span>
                  <span className="shrink-0 rounded bg-[#E9E7D7] px-1 py-0.5 font-mono text-[10px] text-[#46536C]">
                    {formatCitationLocation(src)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
