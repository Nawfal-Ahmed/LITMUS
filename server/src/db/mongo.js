import dns from 'node:dns';
import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

export async function connectMongo() {
  const { MONGO_URI } = getEnv();
  mongoose.set('strictQuery', true);
  try {
    await mongoose.connect(MONGO_URI);
  } catch (err) {
    if (
      MONGO_URI.startsWith('mongodb+srv://') &&
      /querySrv (?:ECONNREFUSED|ETIMEOUT|ENOTFOUND)/i.test(err.message || '')
    ) {
      logger.warn('Default DNS failed SRV lookup for MongoDB Atlas; retrying with public DNS (8.8.8.8, 1.1.1.1)');
      dns.setServers(['8.8.8.8', '1.1.1.1']);
      await mongoose.connect(MONGO_URI);
    } else {
      throw err;
    }
  }
  logger.info('Connected to MongoDB');
}

export async function disconnectMongo() {
  await mongoose.disconnect();
}
