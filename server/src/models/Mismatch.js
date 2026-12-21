import mongoose from 'mongoose';

const evidenceSchema = new mongoose.Schema(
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

const mismatchSchema = new mongoose.Schema(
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
    claim: {
      type: String,
      required: true,
      trim: true,
    },
    sourcePath: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['supported', 'not_found', 'unclear'],
      required: true,
    },
    reasoning: {
      type: String,
      default: '',
    },
    evidence: {
      type: [evidenceSchema],
      default: [],
    },
    userDecision: {
      type: String,
      enum: ['pending', 'confirmed', 'dismissed', 'fixed'],
      default: 'pending',
    },
  },
  { timestamps: true }
);

mismatchSchema.index({ userId: 1, projectId: 1, createdAt: -1 });

export const Mismatch = mongoose.model('Mismatch', mismatchSchema);
