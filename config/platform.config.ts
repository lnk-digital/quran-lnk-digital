import { z } from "zod";

export const envSchema = z.object({
  CF_ACCOUNT_ID: z.string().min(1),
  CF_R2_BUCKET_NAME: z.string().min(1),
  CF_R2_ACCESS_KEY_ID: z.string().min(1),
  CF_R2_SECRET_ACCESS_KEY: z.string().min(1),
  CF_R2_PUBLIC_URL: z.string().url(),
  EMAIL_API_KEY: z.string().min(1),
  EMAIL_FROM: z.string().email(),
  FCM_PROJECT_ID: z.string().min(1),
  FCM_CLIENT_EMAIL: z.string().email(),
  FCM_PRIVATE_KEY: z.string().min(1),
  JWT_SECRET: z.string().min(32),
});

export type PlatformEnvVars = z.infer<typeof envSchema>;

export interface PlatformBindings {
  DB: D1Database;
  MEDIA_BUCKET: R2Bucket;
}

export type WorkerEnv = PlatformBindings & PlatformEnvVars;

export const platformConfig = {
  appName: "منصة تحفيظ القرآن الكريم",
  defaultLocale: "ar",
  defaultDirection: "rtl" as const,
  pagination: {
    defaultPageSize: 20,
    maxPageSize: 100,
  },
  auth: {
    jwtAlgorithm: "HS256" as const,
    tokenExpiresInSeconds: 60 * 60 * 24 * 7, // 7 days
  },
  storage: {
    prefixes: {
      receipts: "receipts",
      lecturesVideo: "lectures/videos",
      lecturesPdf: "lectures/pdfs",
      recitationsStudent: "recitations/students",
      recitationsTeacher: "recitations/teachers",
      certificates: "certificates",
      examAudio: "exams/audio",
    },
    defaultAudioRetentionDays: 30,
  },
} as const;

export function parseEnv(rawEnv: Record<string, unknown>): PlatformEnvVars {
  return envSchema.parse(rawEnv);
}
