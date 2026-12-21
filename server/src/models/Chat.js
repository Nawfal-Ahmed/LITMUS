import mongoose from 'mongoose';

const citationSchema = new mongoose.Schema(
  {
    id: { type: String, required: true }, // e.g. S1, S2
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

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    citations: {
      type: [citationSchema],
      default: [],
    },
    invalidCitations: {
      type: [String],
      default: [],
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const chatSchema = new mongoose.Schema(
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
    messages: {
      type: [messageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

chatSchema.index({ userId: 1, projectId: 1 }, { unique: true });

export const Chat = mongoose.model('Chat', chatSchema);
