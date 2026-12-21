import mongoose from 'mongoose';

const citationSnapshotSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    path: { type: String, required: true },
    type: { type: String, default: 'code' },
    symbol: { type: String, default: '' },
    startLine: { type: Number, default: null },
    endLine: { type: Number, default: null },
    page: { type: Number, default: null },
    score: { type: Number, default: null },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const scoreSchema = new mongoose.Schema(
  {
    correctness: { type: Number, min: 0, max: 10 },
    depth: { type: Number, min: 0, max: 10 },
    clarity: { type: Number, min: 0, max: 10 },
    overall: { type: Number, min: 0, max: 10 },
  },
  { _id: false }
);

const turnSchema = new mongoose.Schema(
  {
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Interview',
      required: true,
      index: true,
    },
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
    turnNumber: {
      type: Number,
      required: true,
    },
    parentTurnId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Turn',
      default: null,
    },
    followUpIndex: {
      type: Number,
      default: 0,
    },
    topic: {
      type: String,
      required: true,
    },
    question: {
      type: String,
      required: true,
    },
    answer: {
      type: String,
      default: '',
    },
    score: {
      type: scoreSchema,
      default: null,
    },
    feedback: {
      type: String,
      default: '',
    },
    missedPoints: {
      type: [String],
      default: [],
    },
    modelAnswer: {
      type: String,
      default: '',
    },
    citations: {
      type: [citationSnapshotSchema],
      default: [],
    },
    status: {
      type: String,
      enum: ['pending', 'answered'],
      default: 'pending',
    },
    answeredAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

turnSchema.index({ interviewId: 1, turnNumber: 1 });

export const Turn = mongoose.model('Turn', turnSchema);
