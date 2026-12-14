import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { signPlayerLaunchToken, verifyPlayerLaunchToken } from "@/lib/jwt";
import { requireAuth } from "@/middleware/auth";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const launchTokenSchema = z.object({
  lecture_id: z.string().trim().min(1),
});

const handshakeSchema = z.object({
  token: z.string().trim().min(1),
  device_id: z.string().trim().min(3).max(255),
});

const initializedDbs = new WeakSet<D1Database>();

/**
 * Ensures `player_launch_tokens` exists even if a local D1 database has not yet
 * applied a newly generated migration.
 */
async function ensureLaunchTokensTable(d1: D1Database): Promise<void> {
  if (initializedDbs.has(d1)) return;
  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS player_launch_tokens (
        jti TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        lecture_id TEXT NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL,
        used_at TEXT,
        created_at TEXT NOT NULL DEFAULT (CURRENT_TIMESTAMP)
      )`,
    )
    .run();
  initializedDbs.add(d1);
}

export const playerRoutes = new Hono<AppEnv>();

/**
 * POST /api/player/launch-token
 * Authenticated student endpoint (with active enrollment + lecture availability check)
 * that issues a short-lived (60s), single-use Launch Token and returns `secureplayer://play?token=...`.
 */
playerRoutes.post("/launch-token", requireAuth, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = launchTokenSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid launch token request.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  if (user.role !== "student") {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "Only students can launch the secure video player.",
      },
      403,
    );
  }

  const db = createDb(c.env.DB);
  const lecture = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, parsed.data.lecture_id),
  });

  if (!lecture) {
    return c.json({ error: "NOT_FOUND", message: "Lecture not found." }, 404);
  }

  if (!lecture.videoR2Key) {
    return c.json(
      {
        error: "VIDEO_NOT_FOUND",
        message: "This lecture does not have an associated video.",
      },
      404,
    );
  }

  const enrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, user.id),
      eq(schema.enrollments.groupId, lecture.groupId),
      eq(schema.enrollments.status, "active"),
    ),
    columns: { id: true },
  });

  if (!enrollment) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "Active enrollment in this group is required.",
      },
      403,
    );
  }

  const nowMs = Date.now();
  const isScheduledReady =
    !lecture.scheduledAt || new Date(lecture.scheduledAt).getTime() <= nowMs;

  if (lecture.status !== "published" || !isScheduledReady) {
    return c.json(
      {
        error: "NOT_AVAILABLE",
        message: "This lecture is not yet available.",
      },
      403,
    );
  }

  const identifier = user.phone?.trim() || user.id.slice(0, 8);
  const watermarkText = `${user.name} • ${identifier}`;
  const jti = crypto.randomUUID();

  const signed = await signPlayerLaunchToken(
    {
      userId: user.id,
      lectureId: lecture.id,
      watermarkText,
      jti,
    },
    c.env.JWT_SECRET,
  );

  await ensureLaunchTokensTable(c.env.DB);
  await db.insert(schema.playerLaunchTokens).values({
    jti,
    userId: user.id,
    lectureId: lecture.id,
    expiresAt: signed.expiresAt,
    usedAt: null,
  });

  return c.json({
    launch_url: `secureplayer://play?token=${signed.token}`,
  });
});

/**
 * POST /api/player/handshake
 * Zero-login endpoint called by the native secure player app with `{ token, device_id }`.
 * Verifies the single-use Launch Token, checks/binds `users.deviceId`, invalidates `jti`,
 * and returns the time-limited R2 signed video URL + watermark metadata.
 */
playerRoutes.post("/handshake", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = handshakeSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "token and device_id are required.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const payload = await verifyPlayerLaunchToken(
    parsed.data.token,
    c.env.JWT_SECRET,
  );
  if (!payload) {
    return c.json(
      {
        error: "INVALID_LAUNCH_TOKEN",
        message: "Launch token is invalid or expired.",
      },
      401,
    );
  }

  await ensureLaunchTokensTable(c.env.DB);
  const db = createDb(c.env.DB);

  const tokenRecord = await db.query.playerLaunchTokens.findFirst({
    where: eq(schema.playerLaunchTokens.jti, payload.jti),
  });

  if (!tokenRecord) {
    return c.json(
      {
        error: "INVALID_LAUNCH_TOKEN",
        message: "Launch token not recognized.",
      },
      401,
    );
  }

  if (tokenRecord.usedAt !== null) {
    return c.json(
      {
        error: "LAUNCH_TOKEN_USED",
        message: "Launch token has already been used.",
      },
      401,
    );
  }

  if (new Date(tokenRecord.expiresAt).getTime() <= Date.now()) {
    return c.json(
      {
        error: "LAUNCH_TOKEN_EXPIRED",
        message: "Launch token has expired.",
      },
      401,
    );
  }

  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.userId),
    columns: {
      id: true,
      status: true,
      deviceId: true,
    },
  });

  if (!user || user.status !== "active") {
    return c.json(
      {
        error: "ACCOUNT_INACTIVE",
        message: "Student account is not active.",
      },
      403,
    );
  }

  if (!user.deviceId) {
    await db
      .update(schema.users)
      .set({ deviceId: parsed.data.device_id })
      .where(eq(schema.users.id, user.id));
  } else if (user.deviceId !== parsed.data.device_id) {
    return c.json(
      {
        error: "DEVICE_LOCK_MISMATCH",
        message:
          "Device verification failed. This account is locked to another device or has been reset.",
      },
      403,
    );
  }

  const lecture = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, payload.lectureId),
    columns: {
      id: true,
      title: true,
      videoR2Key: true,
    },
  });

  if (!lecture || !lecture.videoR2Key) {
    return c.json(
      {
        error: "NOT_FOUND",
        message: "Lecture video not found.",
      },
      404,
    );
  }

  const nowIso = new Date().toISOString();
  const consumed = await db
    .update(schema.playerLaunchTokens)
    .set({ usedAt: nowIso })
    .where(
      and(
        eq(schema.playerLaunchTokens.jti, payload.jti),
        isNull(schema.playerLaunchTokens.usedAt),
      ),
    )
    .returning({ jti: schema.playerLaunchTokens.jti });

  if (consumed.length === 0) {
    return c.json(
      {
        error: "LAUNCH_TOKEN_USED",
        message: "Launch token has already been used.",
      },
      401,
    );
  }

  const r2 = createR2Service(c.env);
  const video = await r2.createPresignedGetUrl({ key: lecture.videoR2Key });

  return c.json({
    signed_video_url: video.url,
    expires_in: video.expiresInSeconds,
    lecture_title: lecture.title,
    watermark_text: payload.watermarkText,
    allow_offline: true,
  });
});
