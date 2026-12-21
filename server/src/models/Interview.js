import mongoose from 'mongoose';

export const INTERVIEW_TOPICS = ['database', 'auth', 'API', 'frontend', 'design choices'];

const interviewSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Project',
      required: true,
      index: true,
    },
    topics: {
      type: [String],
      default: INTERVIEW_TOPICS,
    },
    difficulty: {
      type: String,
      enum: ['easy', 'medium', 'hard'],
      default: 'medium',
    },
    mode: {
      type: String,
      enum: ['standard', 'revision'],
      default: 'standard',
    },
    maxQuestions: {
      type: Number,
      default: 5,
      min: 1,
      max: 15,
    },
    maxFollowUps: {
      type: Number,
      default: 1,
      min: 0,
      max: 2,
    },
    questionsAsked: {
      type: Number,
      default: 0,
    },
    status: {
      type: String,
      enum: ['active', 'completed'],
      default: 'active',
      index: true,
    },
    overallScore: {
      type: Number,
      default: null,
    },
    completedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

interviewSchema.index({ userId: 1, projectId: 1, createdAt: -1 });

export const Interview = mongoose.model('Interview', interviewSchema);
