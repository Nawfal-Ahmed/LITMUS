import mongoose from 'mongoose';

const projectSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    repoUrl: {
      type: String,
      default: '',
      trim: true,
    },
    commitSha: {
      type: String,
      default: '',
    },
    status: {
      type: String,
      enum: ['idle', 'queued', 'processing', 'ready', 'failed'],
      default: 'idle',
      index: true,
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    progressMessage: {
      type: String,
      default: '',
    },
    error: {
      type: String,
      default: '',
    },
    lastJobId: {
      type: String,
      default: '',
    },
    lastIngestedAt: {
      type: Date,
      default: null,
    },
    stats: {
      fileCount: { type: Number, default: 0 },
      docCount: { type: Number, default: 0 },
      chunkCount: { type: Number, default: 0 },
      redactedSecrets: { type: Number, default: 0 },
    },
    overview: {
      markdown: { type: String, default: '' },
      citations: { type: [mongoose.Schema.Types.Mixed], default: [] },
      generatedAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

projectSchema.index({ userId: 1, createdAt: -1 });

export const Project = mongoose.model('Project', projectSchema);
