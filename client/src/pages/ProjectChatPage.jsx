import React, { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  FileSearch,
  FileText,
  FolderGit2,
  Layers,
  Loader2,
  MessageSquare,
  Mic,
  RefreshCw,
  Send,
  ShieldAlert,
  Square,
  Upload,
} from 'lucide-react';
import { api, streamProjectChat } from '../api/client.js';
import { AppShell } from '../components/AppShell.jsx';
import { CitationPanel } from '../components/CitationPanel.jsx';
import { CitedMessage } from '../components/CitedMessage.jsx';
import { InterviewTab } from '../components/InterviewTab.jsx';
import { MismatchesTab } from '../components/MismatchesTab.jsx';
import { OverviewTab } from '../components/OverviewTab.jsx';
import { ProgressTab } from '../components/ProgressTab.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';

const TABS = [
  { id: 'chat', label: 'Ask & Explore', Icon: MessageSquare },
  { id: 'overview', label: 'Architecture', Icon: Layers },
  { id: 'interview', label: 'Interview', Icon: Mic },
  { id: 'progress', label: 'Progress', Icon: BarChart3 },
  { id: 'mismatches', label: 'Claim Check', Icon: FileSearch },
];

const STARTER_PROMPTS = [
  'Summarize the overall architecture and main entry points.',
  'How does authentication and authorization work in this project?',
  'Trace the main request flow from the API route to the database.',
  'What are the key modules I should review before an interview?',
];

export function ProjectChatPage() {
  const { id } = useParams();
  const queryClient = useQueryClient();
  const bottomRef = useRef(null);
  const abortRef = useRef(null);
  const fileInputRef = useRef(null);

  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [chatError, setChatError] = useState('');
  const [panelSources, setPanelSources] = useState([]);
  const [selectedSourceId, setSelectedSourceId] = useState(null);
  const [showCitations, setShowCitations] = useState(true);
  const [activeTab, setActiveTab] = useState('chat');
  const [pendingRevision, setPendingRevision] = useState(false);

  const {
    data: projectData,
    isLoading: projectLoading,
    error: projectError,
  } = useQuery({
    queryKey: ['project', id],
    queryFn: () => api.getProject(id),
    refetchInterval: (query) => {
      const status = query.state.data?.project?.status;
      return status === 'queued' || status === 'processing' ? 2000 : false;
    },
  });

  const { data: historyData } = useQuery({
    queryKey: ['chat', id],
    queryFn: () => api.getChatHistory(id),
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (historyData?.messages) {
      setMessages(historyData.messages);
      const lastWithCitations = [...historyData.messages]
        .reverse()
        .find((m) => m.role === 'assistant' && m.citations?.length > 0);
      if (lastWithCitations) {
        setPanelSources(lastWithCitations.citations);
        setSelectedSourceId(lastWithCitations.citations[0]?.id || null);
      }
    }
  }, [historyData]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streaming]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const ingestMutation = useMutation({
    mutationFn: () => api.startIngest(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const uploadMutation = useMutation({
    mutationFn: (files) => api.uploadDocuments(id, files),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['project', id] });
    },
  });

  const project = projectData?.project;
  const isBusy = project?.status === 'queued' || project?.status === 'processing';
  const isReady = project?.status === 'ready';

  const handleUpload = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length > 0) {
      uploadMutation.mutate(selected);
    }
    e.target.value = '';
  };

  const handleCitationClick = (sourceId, messageCitations = null) => {
    if (messageCitations && messageCitations.length > 0) {
      setPanelSources(messageCitations);
    }
    setSelectedSourceId(sourceId);
    setShowCitations(true);
  };

  const stopStreaming = () => {
    abortRef.current?.abort();
    setStreaming(false);
  };

  const submitQuestion = async (promptText) => {
    const trimmed = (promptText ?? question).trim();
    if (!trimmed || streaming || !isReady) return;

    setChatError('');
    setQuestion('');
    setStreaming(true);

    const userMsg = { role: 'user', content: trimmed, citations: [] };
    const assistantMsg = {
      role: 'assistant',
      content: '',
      citations: [],
      invalidCitations: [],
    };
    setMessages((prev) => [...prev, userMsg, assistantMsg]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamProjectChat({
        projectId: id,
        question: trimmed,
        signal: controller.signal,
        onSources: (sources) => {
          setPanelSources(sources);
          setSelectedSourceId(sources[0]?.id || null);
          setMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = { ...copy[copy.length - 1], citations: sources };
            return copy;
          });
        },
        onToken: (token) => {
          setMessages((prev) => {
            const copy = [...prev];
            const last = copy[copy.length - 1];
            copy[copy.length - 1] = { ...last, content: last.content + token };
            return copy;
          });
        },
        onDone: (payload) => {
          setMessages((prev) => {
            const copy = [...prev];
            copy[copy.length - 1] = {
              ...copy[copy.length - 1],
              content: payload.answer || copy[copy.length - 1].content,
              citations: payload.citations || copy[copy.length - 1].citations,
              invalidCitations: payload.invalidCitations || [],
            };
            return copy;
          });
        },
        onError: (err) => {
          setChatError(err.message);
        },
      });
    } catch (err) {
      if (err.name !== 'AbortError') {
        setChatError(err.message || 'Failed to get an answer');
        setMessages((prev) => {
          const copy = [...prev];
          if (copy[copy.length - 1]?.role === 'assistant' && !copy[copy.length - 1]?.content) {
            copy.pop();
          }
          return copy;
        });
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  };

  if (projectLoading) {
    return (
      <AppShell>
        <div className="flex items-center gap-2 text-sm text-[#5A6780]">
          <Loader2 className="h-4 w-4 animate-spin text-[#304B8E]" />
          Loading project...
        </div>
      </AppShell>
    );
  }

  if (projectError || !project) {
    return (
      <AppShell>
        <div className="rounded-xl border border-[#E9B7B4] bg-[#FCECEB] p-6 text-sm text-[#8E2A24]">
          {projectError?.message || 'Project not found.'}
          <div className="mt-3">
            <Link to="/" className="text-xs font-semibold text-[#304B8E] underline">
              Back to projects
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell fullHeight>
      <div className="flex h-full min-h-0 flex-col">
        {/* Top project bar */}
        <div className="shrink-0 border-b border-[#D9D7C2] bg-[#FCFBF6] px-4 pt-3.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                to="/"
                className="rounded-lg border border-[#D9D7C2] bg-white p-1.5 text-[#304B8E] transition hover:border-[#4688BD] hover:bg-[#EFF5FB]"
                title="Back to projects"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h1 className="truncate font-display text-base font-bold text-[#1A2744]">
                    {project.name}
                  </h1>
                  <StatusBadge status={project.status} />
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[#5A6780]">
                  {project.repoUrl && (
                    <span className="inline-flex items-center gap-1 font-mono text-[#4688BD]">
                      <FolderGit2 className="h-3 w-3" />
                      {project.repoUrl.replace('https://github.com/', '')}
                    </span>
                  )}
                  <span>{project.stats?.fileCount || 0} files</span>
                  <span>{project.stats?.docCount || 0} docs</span>
                  <span>{project.stats?.chunkCount || 0} chunks</span>
                  {project.stats?.redactedSecrets > 0 && (
                    <span className="inline-flex items-center gap-1 font-medium text-[#8A5B0B]">
                      <ShieldAlert className="h-3 w-3" />
                      {project.stats.redactedSecrets} secret(s) redacted
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.md,.markdown,.txt"
                onChange={handleUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadMutation.isPending || isBusy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1CEB5] bg-white px-3 py-1.5 text-xs font-semibold text-[#304B8E] transition hover:border-[#4688BD] hover:bg-[#EFF5FB] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                {uploadMutation.isPending ? 'Uploading...' : 'Add docs'}
              </button>

              <button
                type="button"
                onClick={() => ingestMutation.mutate()}
                disabled={ingestMutation.isPending || isBusy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#4688BD] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#3770A1] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                {project.status === 'ready' ? 'Re-index' : isBusy ? 'Indexing...' : 'Index now'}
              </button>

              <button
                type="button"
                onClick={() => setShowCitations((v) => !v)}
                className="hidden rounded-lg border border-[#D9D7C2] bg-[#F7F6EC] px-2.5 py-1.5 text-xs font-medium text-[#304B8E] transition hover:bg-[#EFF5FB] lg:inline-flex"
              >
                {showCitations ? 'Hide sources' : 'Show sources'}
              </button>
            </div>
          </div>

          {isBusy && (
            <div className="mt-3 rounded-lg border border-[#83D7EA] bg-[#DCF4F9]/55 p-3">
              <div className="flex items-center justify-between text-xs font-medium">
                <span className="text-[#1D5D73]">{project.progressMessage || 'Indexing...'}</span>
                <span className="font-mono text-[#304B8E]">{project.progress || 0}%</span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/80">
                <div
                  className="h-full rounded-full bg-[#304B8E] transition-all duration-300"
                  style={{ width: `${project.progress || 5}%` }}
                />
              </div>
            </div>
          )}

          {project.status === 'failed' && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#E9B7B4] bg-[#FCECEB] p-3 text-xs text-[#8E2A24]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{project.error || 'Indexing failed. Check service logs.'}</span>
            </div>
          )}

          {uploadMutation.isError && (
            <div className="mt-2 text-xs text-[#8E2A24]">
              Upload failed: {uploadMutation.error.message}
            </div>
          )}
          {ingestMutation.isError && (
            <div className="mt-2 text-xs text-[#8E2A24]">
              Could not start indexing: {ingestMutation.error.message}
            </div>
          )}

          {project.documents?.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {project.documents.map((doc) => (
                <span
                  key={doc.id}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D9D7C2] bg-[#F7F6EC] px-2 py-0.5 text-[11px] font-medium text-[#304B8E]"
                >
                  <FileText className="h-3 w-3 text-[#4688BD]" />
                  {doc.originalName}
                </span>
              ))}
            </div>
          )}

          {/* Crisp underline navigation tabs */}
          <nav className="mt-3 flex gap-1 overflow-x-auto">
            {TABS.map(({ id: tabId, label, Icon }) => {
              const active = activeTab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold transition ${
                    active ? 'text-[#304B8E]' : 'text-[#5A6780] hover:text-[#1A2744]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#4688BD]' : ''}`} />
                  {label}
                  {active && (
                    <span className="absolute inset-x-1 bottom-0 h-[2.5px] rounded-t-full bg-[#304B8E]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Main split: active tab + source panel */}
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {activeTab === 'overview' && (
            <OverviewTab projectId={id} isReady={isReady} onCitationClick={handleCitationClick} />
          )}
          {activeTab === 'interview' && (
            <InterviewTab
              projectId={id}
              isReady={isReady}
              onCitationClick={handleCitationClick}
              pendingRevision={pendingRevision}
              onRevisionConsumed={() => setPendingRevision(false)}
            />
          )}
          {activeTab === 'progress' && (
            <ProgressTab
              projectId={id}
              onStartRevision={() => {
                setPendingRevision(true);
                setActiveTab('interview');
              }}
            />
          )}
          {activeTab === 'mismatches' && (
            <MismatchesTab
              projectId={id}
              isReady={isReady}
              docCount={project.stats?.docCount || 0}
              onCitationClick={handleCitationClick}
            />
          )}

          {/* Chat column */}
          <div className={`min-h-0 flex-1 flex-col ${activeTab === 'chat' ? 'flex' : 'hidden'}`}>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
              <div className="mx-auto max-w-3xl space-y-5">
                {messages.length === 0 ? (
                  <div className="py-12 text-center">
                    <h2 className="font-display text-2xl font-bold tracking-tight text-[#1A2744]">
                      Explore {project.name}
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-[13.5px] leading-relaxed text-[#5A6780]">
                      Answers are drawn strictly from your indexed code and reports, with clickable
                      line and page citations.
                    </p>
                    <div className="mt-7 grid gap-2.5 sm:grid-cols-2">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          disabled={!isReady || streaming}
                          onClick={() => submitQuestion(prompt)}
                          className="rounded-xl border border-[#D9D7C2] bg-[#FCFBF6] p-3.5 text-left text-xs font-medium leading-relaxed text-[#304B8E] shadow-card transition hover:border-[#4688BD] hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg, idx) => (
                    <div
                      key={msg._id || idx}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      {msg.role === 'user' ? (
                        <div className="max-w-2xl rounded-2xl rounded-br-sm bg-[#304B8E] px-4 py-2.5 text-[14px] text-[#FCFBF6] shadow-card">
                          {msg.content}
                        </div>
                      ) : (
                        <div className="w-full max-w-3xl rounded-2xl rounded-bl-sm border border-[#D9D7C2] bg-[#FCFBF6] px-6 py-4 shadow-card">
                          <div className="mb-3 flex items-center justify-between border-b border-[#E9E7D7] pb-2 text-[11px]">
                            <span className="font-display font-bold tracking-tight text-[#304B8E]">
                              Litmus
                            </span>
                            {streaming && idx === messages.length - 1 && (
                              <span className="inline-flex items-center gap-1.5 font-medium text-[#4688BD]">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                Writing...
                              </span>
                            )}
                          </div>
                          {msg.content ? (
                            <CitedMessage
                              content={msg.content}
                              citations={msg.citations}
                              invalidCitations={msg.invalidCitations}
                              onCitationClick={(cid) => handleCitationClick(cid, msg.citations)}
                            />
                          ) : (
                            <div className="flex items-center gap-2 text-xs text-[#5A6780]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4688BD]" />
                              Searching indexed sources...
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}

                {chatError && (
                  <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3.5 py-2.5 text-xs font-medium text-[#8E2A24]">
                    {chatError}
                  </div>
                )}

                <div ref={bottomRef} />
              </div>
            </div>

            {/* Chat input */}
            <div className="shrink-0 border-t border-[#D9D7C2] bg-[#FCFBF6] px-4 py-3.5 sm:px-6">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitQuestion();
                }}
                className="mx-auto flex max-w-3xl items-end gap-2.5"
              >
                <textarea
                  rows={1}
                  value={question}
                  disabled={!isReady}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      submitQuestion();
                    }
                  }}
                  placeholder={
                    isReady
                      ? 'Ask how a feature works, trace a route, or inspect a file...'
                      : isBusy
                        ? 'Waiting for indexing to finish...'
                        : 'Click "Index now" above to prepare this project.'
                  }
                  className="max-h-32 min-h-[44px] flex-1 resize-none rounded-xl border border-[#D1CEB5] bg-white px-4 py-2.5 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none transition focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40 disabled:opacity-50"
                />
                {streaming ? (
                  <button
                    type="button"
                    onClick={stopStreaming}
                    className="inline-flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#8E2A24] px-4 text-xs font-semibold text-white hover:bg-[#73211C]"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!isReady || !question.trim()}
                    className="inline-flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#304B8E] px-5 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Ask
                  </button>
                )}
              </form>
            </div>
          </div>

          {/* Citation panel */}
          {showCitations && (
            <div className="hidden lg:flex">
              <CitationPanel
                sources={panelSources}
                selectedId={selectedSourceId}
                onSelect={setSelectedSourceId}
                onClose={() => setShowCitations(false)}
              />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
