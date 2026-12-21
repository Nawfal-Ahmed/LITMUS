import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  CornerDownRight,
  Loader2,
  Play,
  RotateCcw,
  Send,
  Trophy,
  Zap,
} from 'lucide-react';
import { api } from '../api/client.js';
import { CitedMessage } from './CitedMessage.jsx';

const ALL_TOPICS = ['database', 'auth', 'API', 'frontend', 'design choices'];
const DIFFICULTIES = ['easy', 'medium', 'hard'];

function ScoreBar({ label, value }) {
  const pct = Math.max(0, Math.min(100, (value / 10) * 100));
  const color =
    value >= 8 ? 'bg-[#304B8E]' : value >= 6 ? 'bg-[#4688BD]' : 'bg-[#C45C54]';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px]">
        <span className="font-medium text-[#5A6780]">{label}</span>
        <span className="font-mono font-semibold text-[#1A2744]">{value.toFixed(1)}/10</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#E3E1CC]">
        <div className={`h-full rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function InterviewTab({
  projectId,
  isReady,
  onCitationClick,
  pendingRevision,
  onRevisionConsumed,
}) {
  const queryClient = useQueryClient();
  const [selectedTopics, setSelectedTopics] = useState([...ALL_TOPICS]);
  const [difficulty, setDifficulty] = useState('medium');
  const [maxQuestions, setMaxQuestions] = useState(5);
  const [activeInterviewId, setActiveInterviewId] = useState(null);
  const [answer, setAnswer] = useState('');

  const { data: listData } = useQuery({
    queryKey: ['interviews', projectId],
    queryFn: () => api.listInterviews(projectId),
    enabled: Boolean(projectId),
  });

  const { data: activeData, isLoading: loadingActive } = useQuery({
    queryKey: ['interview', activeInterviewId],
    queryFn: () => api.getInterview(activeInterviewId),
    enabled: Boolean(activeInterviewId),
  });

  const startMutation = useMutation({
    mutationFn: (payload) => api.startInterview(projectId, payload),
    onSuccess: (res) => {
      setActiveInterviewId(res.interview.id);
      queryClient.setQueryData(['interview', res.interview.id], { interview: res.interview });
      queryClient.invalidateQueries({ queryKey: ['interviews', projectId] });
      setAnswer('');
    },
  });

  const submitMutation = useMutation({
    mutationFn: ({ interviewId, text }) => api.submitAnswer(interviewId, text),
    onSuccess: (res) => {
      queryClient.setQueryData(['interview', res.interview.id], { interview: res.interview });
      queryClient.invalidateQueries({ queryKey: ['interviews', projectId] });
      queryClient.invalidateQueries({ queryKey: ['progress', projectId] });
      setAnswer('');
    },
  });

  useEffect(() => {
    if (pendingRevision && isReady && !startMutation.isPending) {
      startMutation.mutate({
        mode: 'revision',
        difficulty,
        maxQuestions: 4,
        maxFollowUps: 1,
      });
      onRevisionConsumed?.();
    }
  }, [pendingRevision, isReady, difficulty, onRevisionConsumed, startMutation]);

  const toggleTopic = (topic) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const interview = activeData?.interview;
  const turns = interview?.turns || [];
  const pendingTurn = turns.find((t) => t.status === 'pending') || null;
  const answeredTurns = turns.filter((t) => t.status === 'answered');
  const pastInterviews = listData?.interviews || [];

  if (activeInterviewId && (loadingActive || interview)) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D9D7C2] pb-3.5">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-bold text-[#1A2744]">
                  {interview?.mode === 'revision' ? 'Revision Session' : 'Mock Interview'}
                </h2>
                {interview && (
                  <span className="rounded-full bg-[#DCF4F9] px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[#1D5D73]">
                    {interview.difficulty}
                  </span>
                )}
                {interview?.status === 'completed' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#E3F4EE] px-2.5 py-0.5 text-[11px] font-semibold text-[#165C43] ring-1 ring-[#A6D8C6]">
                    <Trophy className="h-3 w-3" />
                    Final: {interview.overallScore?.toFixed(1)}/10
                  </span>
                )}
              </div>
              {interview && (
                <p className="mt-0.5 text-xs text-[#5A6780]">
                  Question {interview.questionsAsked} of {interview.maxQuestions} ·{' '}
                  {interview.topics.join(', ')}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActiveInterviewId(null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#D1CEB5] bg-white px-3 py-1.5 text-xs font-semibold text-[#304B8E] hover:bg-[#EFF5FB]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              All sessions
            </button>
          </div>

          {loadingActive && (
            <div className="flex items-center gap-2 text-xs text-[#5A6780]">
              <Loader2 className="h-4 w-4 animate-spin text-[#4688BD]" />
              Loading interview...
            </div>
          )}

          {answeredTurns.map((turn) => (
            <div
              key={turn.id}
              className="space-y-4 rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-6 shadow-card"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-[#EFF5FB] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#304B8E] ring-1 ring-[#DCE9F6]">
                    {turn.topic}
                  </span>
                  {turn.followUpIndex > 0 && (
                    <span className="inline-flex items-center gap-1 rounded bg-[#FEF6E0] px-2 py-0.5 text-[10px] font-semibold text-[#8A5B0B]">
                      <CornerDownRight className="h-3 w-3" />
                      Follow-up
                    </span>
                  )}
                </div>
                <span className="font-mono text-xs font-bold text-[#304B8E]">
                  {turn.score?.overall?.toFixed(1) ?? '-'}/10
                </span>
              </div>

              <p className="font-display text-[15px] font-semibold leading-relaxed text-[#1A2744]">
                {turn.question}
              </p>

              <div className="rounded-xl border border-[#E3E1CC] bg-white p-3.5">
                <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.06em] text-[#697184]">
                  Your answer
                </div>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[#2B3750]">
                  {turn.answer}
                </p>
              </div>

              {turn.score && (
                <div className="grid gap-4 rounded-xl border border-[#E3E1CC] bg-[#F7F6EC] p-4 sm:grid-cols-3">
                  <ScoreBar label="Correctness" value={turn.score.correctness} />
                  <ScoreBar label="Depth" value={turn.score.depth} />
                  <ScoreBar label="Clarity" value={turn.score.clarity} />
                </div>
              )}

              {turn.feedback && (
                <div>
                  <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#4688BD]">
                    Evaluation
                  </div>
                  <CitedMessage
                    content={turn.feedback}
                    citations={turn.citations || []}
                    onCitationClick={(cid) => onCitationClick(cid, turn.citations || [])}
                  />
                </div>
              )}

              {turn.missedPoints?.length > 0 && (
                <div className="rounded-xl border border-[#E8CF8A] bg-[#FEF6E0] p-3.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold text-[#7A510A]">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Missed points
                  </div>
                  <ul className="ml-4 list-disc space-y-1 text-xs text-[#6B470A]">
                    {turn.missedPoints.map((pt, i) => (
                      <li key={i}>{pt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {turn.modelAnswer && (
                <div className="rounded-xl border border-[#B8D4EC] bg-[#EFF5FB] p-4">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-[#304B8E]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#4688BD]" />
                    Model answer
                  </div>
                  <CitedMessage
                    content={turn.modelAnswer}
                    citations={turn.citations || []}
                    onCitationClick={(cid) => onCitationClick(cid, turn.citations || [])}
                  />
                </div>
              )}
            </div>
          ))}

          {pendingTurn && (
            <div className="space-y-4 rounded-2xl border-2 border-[#4688BD] bg-white p-6 shadow-lift">
              <div className="flex items-center gap-2">
                <span className="rounded bg-[#304B8E] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#FCFBF6]">
                  {pendingTurn.topic}
                </span>
                {pendingTurn.followUpIndex > 0 && (
                  <span className="inline-flex items-center gap-1 rounded bg-[#DCF4F9] px-2 py-0.5 text-[10px] font-semibold text-[#1D5D73]">
                    <CornerDownRight className="h-3 w-3" />
                    Follow-up
                  </span>
                )}
              </div>

              <p className="font-display text-base font-semibold leading-relaxed text-[#1A2744]">
                {pendingTurn.question}
              </p>

              <textarea
                rows={5}
                value={answer}
                disabled={submitMutation.isPending}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Explain how your project implements this — cite files, flows, and trade-offs..."
                className="w-full rounded-xl border border-[#D1CEB5] bg-[#FCFBF6] px-4 py-3 text-sm text-[#1A2744] placeholder-[#8A94A6] outline-none focus:border-[#4688BD] focus:ring-2 focus:ring-[#83D7EA]/40 disabled:opacity-60"
              />

              {submitMutation.isError && (
                <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3 py-2 text-xs font-medium text-[#8E2A24]">
                  {submitMutation.error.message}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!answer.trim() || submitMutation.isPending}
                  onClick={() =>
                    submitMutation.mutate({ interviewId: interview.id, text: answer.trim() })
                  }
                  className="inline-flex items-center gap-2 rounded-lg bg-[#304B8E] px-5 py-2.5 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:opacity-50"
                >
                  {submitMutation.isPending ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Evaluating answer...
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5" />
                      Submit answer
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {interview?.status === 'completed' && (
            <div className="rounded-2xl border border-[#A6D8C6] bg-[#E3F4EE] p-6 text-center">
              <Trophy className="mx-auto mb-2 h-8 w-8 text-[#165C43]" />
              <h3 className="font-display text-lg font-bold text-[#144734]">
                Session complete — {interview.overallScore?.toFixed(1)} / 10
              </h3>
              <p className="mt-1 text-xs text-[#28664E]">
                Topic averages updated. Open the Progress tab to inspect weak areas or start a
                revision quiz.
              </p>
              <button
                type="button"
                onClick={() => setActiveInterviewId(null)}
                className="mt-4 rounded-lg bg-[#304B8E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#24396E]"
              >
                Start another session
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="rounded-2xl border border-[#D9D7C2] bg-[#FCFBF6] p-7 shadow-card">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#1A2744]">
            Mock interview
          </h2>
          <p className="mt-1 text-xs text-[#5A6780]">
            Questions are tailored to your real codebase, graded against source evidence, and
            followed up when a key detail is missed.
          </p>

          <div className="mt-6 space-y-5">
            <div>
              <label className="mb-2 block text-xs font-semibold text-[#304B8E]">Topics</label>
              <div className="flex flex-wrap gap-2">
                {ALL_TOPICS.map((topic) => {
                  const active = selectedTopics.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleTopic(topic)}
                      className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                        active
                          ? 'border-[#304B8E] bg-[#304B8E] text-[#FCFBF6]'
                          : 'border-[#D1CEB5] bg-white text-[#46536C] hover:border-[#4688BD] hover:text-[#304B8E]'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-xs font-semibold text-[#304B8E]">
                  Difficulty
                </label>
                <div className="grid grid-cols-3 gap-1 rounded-lg border border-[#D9D7C2] bg-[#F0EFE0] p-1">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`rounded-md py-1.5 text-xs font-semibold capitalize transition ${
                        difficulty === d
                          ? 'bg-white text-[#304B8E] shadow-card'
                          : 'text-[#5A6780] hover:text-[#1A2744]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-[#304B8E]">
                  Questions ({maxQuestions})
                </label>
                <input
                  type="range"
                  min={2}
                  max={8}
                  value={maxQuestions}
                  onChange={(e) => setMaxQuestions(Number(e.target.value))}
                  className="mt-2.5 w-full accent-[#304B8E]"
                />
              </div>
            </div>

            {startMutation.isError && (
              <div className="rounded-lg border border-[#E9B7B4] bg-[#FCECEB] px-3 py-2 text-xs font-medium text-[#8E2A24]">
                {startMutation.error.message}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 border-t border-[#E3E1CC] pt-4">
              <button
                type="button"
                disabled={!isReady || selectedTopics.length === 0 || startMutation.isPending}
                onClick={() =>
                  startMutation.mutate({
                    topics: selectedTopics,
                    difficulty,
                    mode: 'standard',
                    maxQuestions,
                    maxFollowUps: 1,
                  })
                }
                className="inline-flex items-center gap-2 rounded-lg bg-[#304B8E] px-5 py-2.5 text-xs font-semibold text-[#FCFBF6] shadow-card transition hover:bg-[#24396E] disabled:opacity-50"
              >
                {startMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Preparing question...
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Start interview
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!isReady || startMutation.isPending}
                onClick={() =>
                  startMutation.mutate({
                    difficulty,
                    mode: 'revision',
                    maxQuestions: 4,
                    maxFollowUps: 1,
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#83D7EA] bg-[#DCF4F9] px-4 py-2.5 text-xs font-semibold text-[#1D5D73] transition hover:bg-[#B8EAF5] disabled:opacity-50"
              >
                <Zap className="h-3.5 w-3.5" />
                Practice weak topics
              </button>
            </div>
          </div>
        </div>

        {pastInterviews.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#5A6780]">
              Recent sessions
            </h3>
            <div className="space-y-2">
              {pastInterviews.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveInterviewId(item.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-[#D9D7C2] bg-[#FCFBF6] px-4 py-3.5 text-left shadow-card transition hover:border-[#4688BD] hover:bg-white"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-[#1A2744]">
                        {item.mode === 'revision' ? 'Revision Quiz' : 'Mock Interview'}
                      </span>
                      <span className="rounded bg-[#EFF5FB] px-1.5 py-0.5 text-[10px] font-semibold capitalize text-[#4688BD]">
                        {item.difficulty}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.status === 'completed'
                            ? 'bg-[#E3F4EE] text-[#165C43]'
                            : 'bg-[#DCF4F9] text-[#1D5D73]'
                        }`}
                      >
                        {item.status === 'completed' ? 'Completed' : 'In progress'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[#5A6780]">
                      {item.topics.join(', ')} · {new Date(item.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="font-mono text-sm font-bold text-[#304B8E]">
                    {item.overallScore != null ? `${item.overallScore.toFixed(1)}/10` : 'Resume →'}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
