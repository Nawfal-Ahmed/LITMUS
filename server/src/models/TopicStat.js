import mongoose from 'mongoose';

const topicStatSchema = new mongoose.Schema(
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
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    avgScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 10,
    },
    lastScore: {
      type: Number,
      default: 0,
      min: 0,
      max: 10,
    },
    lastPracticedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

topicStatSchema.index({ userId: 1, projectId: 1, topic: 1 }, { unique: true });

export const TopicStat = mongoose.model('TopicStat', topicStatSchema);
