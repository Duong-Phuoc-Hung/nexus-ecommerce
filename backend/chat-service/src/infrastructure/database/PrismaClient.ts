import { PrismaClient } from './generated/client';

export class PrismaClientWrapper {
  private static instance: PrismaClient | null = null;

  public static getInstance(): PrismaClient {
    if (!PrismaClientWrapper.instance) {
      const dbUrl = process.env.CHAT_DB_URL || process.env.DATABASE_URL;
      PrismaClientWrapper.instance = new PrismaClient({
        ...(dbUrl ? { datasources: { db: { url: dbUrl } } } : {}),
        log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
      });
    }
    return PrismaClientWrapper.instance;
  }
}
