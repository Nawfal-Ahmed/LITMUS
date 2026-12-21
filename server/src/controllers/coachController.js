import mongoose from 'mongoose';
import { INTERVIEW_TOPICS, Interview } from '../models/Interview.js';
import { Mismatch } from '../models/Mismatch.js';
import { Project } from '../models/Project.js';
import { TopicStat } from '../models/TopicStat.js';
import { Turn } from '../models/Turn.js';
import {
  detectReportMismatches,
  evaluateInterviewAnswer,
  generateInterviewQuestion,
  generateOverview,
} from '../services/ragClient.js';
import { AppError, asyncHandler } from '../utils/errors.js';

function assertObjectId(id, label = 'ID') {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, `Invalid ${label}`, 'INVALID_ID');
  }
}

async function getReadyOwnedProject(projectId, userId) {
  assertObjectId(projectId, 'project ID');
  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  if (project.status !== 'ready') {
    throw new AppError(409, 'Project must finish ingesting first', 'PROJECT_NOT_READY');
  }
  return project;
}

async function getOwnedProject(projectId, userId) {
  assertObjectId(projectId, 'project ID');
  const project = await Project.findOne({ _id: projectId, userId });
  if (!project) {
    throw new AppError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  return project;
}

async function updateTopicStats({ userId, projectId, topic, score }) {
  const existing = await TopicStat.findOne({ userId, projectId, topic });
  if (!existing) {
    await TopicStat.create({
      userId,
      projectId,
      topic,
      attempts: 1,
      avgScore: Number(score.toFixed(2)),
      lastScore: score,
      lastPracticedAt: new Date(),
    });
    return;
  }

  const nextAttempts = existing.attempts + 1;
  const nextAvg = (existing.avgScore * existing.attempts + score) / nextAttempts;
  existing.attempts = nextAttempts;
  existing.avgScore = Number(nextAvg.toFixed(2));
  existing.lastScore = score;
  existing.lastPracticedAt = new Date();
  await existing.save();
}

function serializeInterview(interview, turns = undefined) {
  const base = {
    id: interview._id.toString(),
    projectId: interview.projectId.toString(),
    topics: interview.topics,
    difficulty: interview.difficulty,
    mode: interview.mode,
    maxQuestions: interview.maxQuestions,
    maxFollowUps: interview.maxFollowUps,
    questionsAsked: interview.questionsAsked,
    status: interview.status,
    overallScore: interview.overallScore,
    completedAt: interview.completedAt,
    createdAt: interview.createdAt,
  };
  if (turns) {
    base.turns = turns.map((t) => ({
      id: t._id.toString(),
      turnNumber: t.turnNumber,
      parentTurnId: t.parentTurnId ? t.parentTurnId.toString() : null,
      followUpIndex: t.followUpIndex,
      topic: t.topic,
      question: t.question,
      answer: t.answer,
      score: t.score,
      feedback: t.feedback,
      missedPoints: t.missedPoints,
      modelAnswer: t.modelAnswer,
      citations: t.citations,
      status: t.status,
      answeredAt: t.answeredAt,
    }));
  }
  return base;
}

// --- Architecture Overview ---

export const getOverview = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  res.json({
    overview: project.overview?.markdown
      ? {
          markdown: project.overview.markdown,
          citations: project.overview.citations || [],
          generatedAt: project.overview.generatedAt,
        }
      : null,
  });
});

export const createOverview = asyncHandler(async (req, res) => {
  const project = await getReadyOwnedProject(req.params.id, req.user.id);
  const result = await generateOverview({
    projectId: project._id.toString(),
    userId: req.user.id,
  });

  project.overview = {
    markdown: result.markdown || '',
    citations: result.citations || [],
    generatedAt: new Date(),
  };
  await project.save();

  res.json({
    overview: project.overview,
    invalidCitations: result.invalid_citations || [],
  });
});

// --- Mock Interviews ---

export const listInterviews = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const interviews = await Interview.find({
    projectId: project._id,
    userId: req.user.id,
  }).sort({ createdAt: -1 });
  res.json({ interviews: interviews.map((i) => serializeInterview(i)) });
});

export const startInterview = asyncHandler(async (req, res) => {
  const project = await getReadyOwnedProject(req.params.id, req.user.id);
  const { difficulty, mode, maxQuestions, maxFollowUps } = req.body;
  let { topics } = req.body;

  if (mode === 'revision') {
    const weakest = await TopicStat.find({
      projectId: project._id,
      userId: req.user.id,
    })
      .sort({ avgScore: 1, attempts: 1 })
      .limit(3);

    if (weakest.length > 0) {
      topics = weakest.map((w) => w.topic);
    } else {
      topics = INTERVIEW_TOPICS.slice(0, 3);
    }
  } else if (!topics || topics.length === 0) {
    topics = [...INTERVIEW_TOPICS];
  }

  const firstTopic = topics[0];
  const qRes = await generateInterviewQuestion({
    projectId: project._id.toString(),
    userId: req.user.id,
    topic: firstTopic,
    difficulty,
    previousQuestions: [],
  });

  const interview = await Interview.create({
    userId: req.user.id,
    projectId: project._id,
    topics,
    difficulty,
    mode,
    maxQuestions,
    maxFollowUps,
    questionsAsked: 1,
    status: 'active',
  });

  const firstTurn = await Turn.create({
    interviewId: interview._id,
    userId: req.user.id,
    projectId: project._id,
    turnNumber: 1,
    followUpIndex: 0,
    topic: firstTopic,
    question: qRes.question,
    citations: qRes.citations || [],
    status: 'pending',
  });

  res.status(201).json({
    interview: serializeInterview(interview, [firstTurn]),
  });
});

export const getInterview = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'interview ID');
  const interview = await Interview.findOne({ _id: req.params.id, userId: req.user.id });
  if (!interview) {
    throw new AppError(404, 'Interview not found', 'INTERVIEW_NOT_FOUND');
  }
  const turns = await Turn.find({ interviewId: interview._id, userId: req.user.id }).sort({
    turnNumber: 1,
  });
  res.json({ interview: serializeInterview(interview, turns) });
});

export const submitAnswer = asyncHandler(async (req, res) => {
  assertObjectId(req.params.id, 'interview ID');
  const { answer } = req.body;

  const interview = await Interview.findOne({ _id: req.params.id, userId: req.user.id });
  if (!interview) {
    throw new AppError(404, 'Interview not found', 'INTERVIEW_NOT_FOUND');
  }
  if (interview.status === 'completed') {
    throw new AppError(409, 'This interview is already completed', 'INTERVIEW_COMPLETED');
  }

  const pendingTurn = await Turn.findOne({
    interviewId: interview._id,
    userId: req.user.id,
    status: 'pending',
  }).sort({ turnNumber: -1 });

  if (!pendingTurn) {
    throw new AppError(409, 'No pending question found for this interview', 'NO_PENDING_TURN');
  }

  const canFollowUp = pendingTurn.followUpIndex < interview.maxFollowUps;
  const evalRes = await evaluateInterviewAnswer({
    projectId: interview.projectId.toString(),
    userId: req.user.id,
    topic: pendingTurn.topic,
    difficulty: interview.difficulty,
    question: pendingTurn.question,
    answer,
    canFollowUp,
  });

  const ev = evalRes.evaluation;
  pendingTurn.answer = answer;
  pendingTurn.score = {
    correctness: ev.correctness,
    depth: ev.depth,
    clarity: ev.clarity,
    overall: ev.overall,
  };
  pendingTurn.feedback = ev.feedback;
  pendingTurn.missedPoints = ev.missed_points || [];
  pendingTurn.modelAnswer = ev.model_answer || '';
  pendingTurn.citations = evalRes.citations || pendingTurn.citations;
  pendingTurn.status = 'answered';
  pendingTurn.answeredAt = new Date();
  await pendingTurn.save();

  await updateTopicStats({
    userId: req.user.id,
    projectId: interview.projectId,
    topic: pendingTurn.topic,
    score: ev.overall,
  });

  const allTurns = await Turn.find({ interviewId: interview._id, userId: req.user.id }).sort({
    turnNumber: 1,
  });

  let nextTurn = null;
  if (canFollowUp && ev.follow_up_question) {
    nextTurn = await Turn.create({
      interviewId: interview._id,
      userId: req.user.id,
      projectId: interview.projectId,
      turnNumber: allTurns.length + 1,
      parentTurnId: pendingTurn._id,
      followUpIndex: pendingTurn.followUpIndex + 1,
      topic: pendingTurn.topic,
      question: ev.follow_up_question,
      citations: evalRes.citations || [],
      status: 'pending',
    });
  } else if (interview.questionsAsked < interview.maxQuestions) {
    const nextTopic = interview.topics[interview.questionsAsked % interview.topics.length];
    const previousQuestions = allTurns.map((t) => t.question);
    const qRes = await generateInterviewQuestion({
      projectId: interview.projectId.toString(),
      userId: req.user.id,
      topic: nextTopic,
      difficulty: interview.difficulty,
      previousQuestions,
    });

    interview.questionsAsked += 1;
    await interview.save();

    nextTurn = await Turn.create({
      interviewId: interview._id,
      userId: req.user.id,
      projectId: interview.projectId,
      turnNumber: allTurns.length + 1,
      followUpIndex: 0,
      topic: nextTopic,
      question: qRes.question,
      citations: qRes.citations || [],
      status: 'pending',
    });
  } else {
    const scored = allTurns.filter((t) => t.score?.overall != null);
    const avg =
      scored.length > 0
        ? scored.reduce((sum, t) => sum + t.score.overall, 0) / scored.length
        : ev.overall;
    interview.status = 'completed';
    interview.overallScore = Number(avg.toFixed(1));
    interview.completedAt = new Date();
    await interview.save();
  }

  const finalTurns = await Turn.find({ interviewId: interview._id, userId: req.user.id }).sort({
    turnNumber: 1,
  });

  res.json({
    interview: serializeInterview(interview, finalTurns),
    invalidCitations: evalRes.invalid_citations || [],
    hasNextTurn: Boolean(nextTurn),
  });
});

// --- Progress & Weak-Topic Dashboard ---

export const getProgress = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);

  const [stats, interviews] = await Promise.all([
    TopicStat.find({ projectId: project._id, userId: req.user.id }).sort({ avgScore: 1 }),
    Interview.find({
      projectId: project._id,
      userId: req.user.id,
      status: 'completed',
    }).sort({ completedAt: -1 }),
  ]);

  const weakTopics = stats.filter((s) => s.avgScore < 7.0).map((s) => s.topic);
  const overallAvg =
    stats.length > 0
      ? Number(
          (
            stats.reduce((sum, s) => sum + s.avgScore * s.attempts, 0) /
            Math.max(1, stats.reduce((sum, s) => sum + s.attempts, 0))
          ).toFixed(1)
        )
      : null;

  res.json({
    topics: stats.map((s) => ({
      topic: s.topic,
      attempts: s.attempts,
      avgScore: s.avgScore,
      lastScore: s.lastScore,
      lastPracticedAt: s.lastPracticedAt,
    })),
    weakTopics,
    overallAvg,
    completedInterviews: interviews.length,
    recentInterviews: interviews.slice(0, 8).map((i) => serializeInterview(i)),
  });
});

// --- Report-vs-Code Mismatch Detector ---

function serializeMismatch(m) {
  return {
    id: m._id.toString(),
    claim: m.claim,
    sourcePath: m.sourcePath,
    status: m.status,
    reasoning: m.reasoning,
    evidence: m.evidence || [],
    userDecision: m.userDecision,
    createdAt: m.createdAt,
  };
}

export const listMismatches = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  const items = await Mismatch.find({
    projectId: project._id,
    userId: req.user.id,
  }).sort({ createdAt: -1 });
  res.json({ mismatches: items.map(serializeMismatch) });
});

export const runMismatchCheck = asyncHandler(async (req, res) => {
  const project = await getReadyOwnedProject(req.params.id, req.user.id);
  const { customClaimsText } = req.body;

  const result = await detectReportMismatches({
    projectId: project._id.toString(),
    userId: req.user.id,
    customClaimsText: customClaimsText || '',
  });

  if (!result.claims || result.claims.length === 0) {
    res.json({
      mismatches: [],
      message: result.message || 'No verifiable technical claims were found.',
    });
    return;
  }

  // Replace previous scan results when running a fresh full scan
  if (!customClaimsText?.trim()) {
    await Mismatch.deleteMany({ projectId: project._id, userId: req.user.id });
  }

  const saved = await Mismatch.insertMany(
    result.claims.map((c) => ({
      userId: req.user.id,
      projectId: project._id,
      claim: c.claim,
      sourcePath: c.source_path || '',
      status: c.status,
      reasoning: c.reasoning || '',
      evidence: c.evidence || [],
      userDecision: 'pending',
    }))
  );

  res.status(201).json({
    mismatches: saved.map(serializeMismatch),
    message: '',
  });
});

export const updateMismatchDecision = asyncHandler(async (req, res) => {
  const project = await getOwnedProject(req.params.id, req.user.id);
  assertObjectId(req.params.mismatchId, 'mismatch ID');
  const { userDecision } = req.body;

  const item = await Mismatch.findOneAndUpdate(
    { _id: req.params.mismatchId, projectId: project._id, userId: req.user.id },
    { $set: { userDecision } },
    { new: true }
  );

  if (!item) {
    throw new AppError(404, 'Mismatch claim not found', 'MISMATCH_NOT_FOUND');
  }

  res.json({ mismatch: serializeMismatch(item) });
});
