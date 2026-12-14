import { and, desc, eq, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireAccess } from "@/middleware/rbac";
import { createR2Service } from "@/services/r2";
import type { AppEnv, AuthUser } from "@/types/app";

const lectureStatusSchema = z.enum(["draft", "published", "archived"]);

const uploadUrlSchema = z.object({
  group_id: z.string().trim().min(1),
  media_type: z.enum(["video", "pdf"]),
  file_extension: z.string().trim().min(1).max(10).optional(),
});

const createLectureSchema = z.object({
  group_id: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  video_r2_key: z.string().trim().min(1).max(500).optional().nullable(),
  pdf_r2_key: z.string().trim().min(1).max(500).optional().nullable(),
  scheduled_at: z
    .string()
    .trim()
    .datetime({ offset: true })
    .or(z.string().trim().min(10).max(64))
    .optional()
    .nullable(),
  status: lectureStatusSchema.default("draft"),
});

const updateLectureSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    video_r2_key: z.string().trim().min(1).max(500).optional().nullable(),
    pdf_r2_key: z.string().trim().min(1).max(500).optional().nullable(),
    scheduled_at: z.string().trim().min(10).max(64).optional().nullable(),
    status: lectureStatusSchema.optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

const manageContentAccess = requireAccess({
  roles: ["admin", "teacher"],
  supervisorPermissions: ["can_manage_content"],
});

function sanitizeExtension(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\.+/, "")
    .replace(/[^a-z0-9]/g, "");
  return cleaned || fallback;
}

function canManageGroup(user: AuthUser, teacherId: string | null): boolean {
  if (user.role === "teacher") {
    return teacherId === user.id;
  }
  return true;
}

function serializeLecture(row: typeof schema.lectures.$inferSelect) {
  return {
    id: row.id,
    group_id: row.groupId,
    title: row.title,
    video_r2_key: row.videoR2Key,
    pdf_r2_key: row.pdfR2Key,
    has_video: Boolean(row.videoR2Key),
    has_pdf: Boolean(row.pdfR2Key),
    scheduled_at: row.scheduledAt,
    status: row.status,
  };
}

export const lectureRoutes = new Hono<AppEnv>();

lectureRoutes.use("*", requireAuth);

/**
 * Generate a Presigned R2 PUT URL for uploading a lecture MP4 video or PDF file.
 * Allowed for teachers (their own groups), admins, and supervisors with `can_manage_content`.
 */
lectureRoutes.post("/upload-url", manageContentAccess, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = uploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid upload URL request.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, parsed.data.group_id),
    columns: { id: true, teacherId: true },
  });

  if (!group) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (!canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only upload lectures for your assigned groups.",
      },
      403,
    );
  }

  const isVideo = parsed.data.media_type === "video";
  const prefix = isVideo
    ? platformConfig.storage.prefixes.lecturesVideo
    : platformConfig.storage.prefixes.lecturesPdf;
  const ext = sanitizeExtension(
    parsed.data.file_extension,
    isVideo ? "mp4" : "pdf",
  );
  const key = `${prefix}/${group.id}/${crypto.randomUUID()}.${ext}`;

  const r2 = createR2Service(c.env);
  const presigned = await r2.createPresignedPutUrl({
    key,
    ...(isVideo ? { contentType: "video/mp4" } : {}),
  });

  return c.json({ upload: presigned });
});

/**
 * List lectures for staff/teachers (supports filtering by `group_id` and `status`).
 */
lectureRoutes.get("/", manageContentAccess, async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const conditions: SQL[] = [];
  const groupIdParam = c.req.query("group_id")?.trim();
  if (groupIdParam) {
    conditions.push(eq(schema.lectures.groupId, groupIdParam));
  }

  const statusParam = c.req.query("status");
  if (statusParam) {
    const parsedStatus = lectureStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return c.json(
        { error: "VALIDATION_ERROR", message: "Invalid status filter." },
        400,
      );
    }
    conditions.push(eq(schema.lectures.status, parsedStatus.data));
  }

  if (user.role === "teacher") {
    const teacherGroups = await db.query.groups.findMany({
      where: eq(schema.groups.teacherId, user.id),
      columns: { id: true },
    });
    const groupIds = teacherGroups.map((g) => g.id);
    if (groupIds.length === 0) {
      return c.json({ lectures: [] });
    }
    conditions.push(inArray(schema.lectures.groupId, groupIds));
  }

  const rows = await db
    .select()
    .from(schema.lectures)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.lectures.scheduledAt));

  return c.json({
    lectures: rows.map(serializeLecture),
  });
});

/**
 * Create a new lecture record with optional `scheduled_at` and `status`.
 */
lectureRoutes.post("/", manageContentAccess, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createLectureSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid lecture payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, parsed.data.group_id),
    columns: { id: true, teacherId: true },
  });

  if (!group) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (!canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only create lectures for your assigned groups.",
      },
      403,
    );
  }

  const id = crypto.randomUUID();
  await db.insert(schema.lectures).values({
    id,
    groupId: parsed.data.group_id,
    title: parsed.data.title,
    videoR2Key: parsed.data.video_r2_key ?? null,
    pdfR2Key: parsed.data.pdf_r2_key ?? null,
    scheduledAt: parsed.data.scheduled_at ?? null,
    status: parsed.data.status,
  });

  const created = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, id),
  });

  return c.json(
    { lecture: created ? serializeLecture(created) : null },
    201,
  );
});

/**
 * Update a lecture's title, media keys, scheduled_at, or status.
 */
lectureRoutes.patch("/:id", manageContentAccess, async (c) => {
  const lectureId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = updateLectureSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid lecture update payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const existing = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, lectureId),
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Lecture not found." }, 404);
  }

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, existing.groupId),
    columns: { id: true, teacherId: true },
  });

  if (!group || !canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only update lectures for your assigned groups.",
      },
      403,
    );
  }

  await db
    .update(schema.lectures)
    .set({
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.video_r2_key !== undefined
        ? { videoR2Key: parsed.data.video_r2_key }
        : {}),
      ...(parsed.data.pdf_r2_key !== undefined
        ? { pdfR2Key: parsed.data.pdf_r2_key }
        : {}),
      ...(parsed.data.scheduled_at !== undefined
        ? { scheduledAt: parsed.data.scheduled_at }
        : {}),
      ...(parsed.data.status !== undefined
        ? { status: parsed.data.status }
        : {}),
    })
    .where(eq(schema.lectures.id, lectureId));

  const updated = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, lectureId),
  });

  return c.json({
    lecture: updated ? serializeLecture(updated) : null,
  });
});

/**
 * Delete a lecture (and best-effort delete its R2 media objects).
 */
lectureRoutes.delete("/:id", manageContentAccess, async (c) => {
  const lectureId = c.req.param("id");
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const existing = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, lectureId),
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Lecture not found." }, 404);
  }

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, existing.groupId),
    columns: { id: true, teacherId: true },
  });

  if (!group || !canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only delete lectures for your assigned groups.",
      },
      403,
    );
  }

  await db.delete(schema.lectures).where(eq(schema.lectures.id, lectureId));

  const keysToDelete = [existing.videoR2Key, existing.pdfR2Key].filter(
    (k): k is string => Boolean(k),
  );
  if (keysToDelete.length > 0) {
    await Promise.allSettled(
      keysToDelete.map((key) => c.env.MEDIA_BUCKET.delete(key)),
    );
  }

  return c.json({ deleted: true, id: lectureId });
});

/**
 * Get time-limited Signed R2 GET URLs for MP4 streaming and PDF download.
 * Students must have an active enrollment in the lecture's group, single-device lock
 * (enforced by `requireAuth`), and the lecture must be published and due (`scheduled_at` <= now).
 */
lectureRoutes.get("/:id/media-url", async (c) => {
  const lectureId = c.req.param("id");
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const lecture = await db.query.lectures.findFirst({
    where: eq(schema.lectures.id, lectureId),
  });

  if (!lecture) {
    return c.json({ error: "NOT_FOUND", message: "Lecture not found." }, 404);
  }

  if (user.role === "student") {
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
  } else if (user.role === "teacher") {
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, lecture.groupId),
      columns: { teacherId: true },
    });
    if (!group || group.teacherId !== user.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You are not assigned to this group.",
        },
        403,
      );
    }
  }

  const r2 = createR2Service(c.env);
  const [video, pdf] = await Promise.all([
    lecture.videoR2Key
      ? r2.createPresignedGetUrl({ key: lecture.videoR2Key })
      : Promise.resolve(null),
    lecture.pdfR2Key
      ? r2.createPresignedGetUrl({ key: lecture.pdfR2Key })
      : Promise.resolve(null),
  ]);

  return c.json({
    lecture: {
      id: lecture.id,
      group_id: lecture.groupId,
      title: lecture.title,
      scheduled_at: lecture.scheduledAt,
      status: lecture.status,
    },
    video,
    pdf,
  });
});

/**
 * Helper used by `GET /api/groups/:groupId/lectures` to list published & due
 * lectures for enrolled students.
 */
export async function listPublishedDueLecturesForGroup(
  db: ReturnType<typeof createDb>,
  groupId: string,
) {
  const nowIso = new Date().toISOString();
  const rows = await db
    .select()
    .from(schema.lectures)
    .where(
      and(
        eq(schema.lectures.groupId, groupId),
        eq(schema.lectures.status, "published"),
        or(
          isNull(schema.lectures.scheduledAt),
          lte(schema.lectures.scheduledAt, nowIso),
        ),
      ),
    )
    .orderBy(desc(schema.lectures.scheduledAt));

  return rows.map((row) => ({
    id: row.id,
    group_id: row.groupId,
    title: row.title,
    has_video: Boolean(row.videoR2Key),
    has_pdf: Boolean(row.pdfR2Key),
    scheduled_at: row.scheduledAt,
    status: row.status,
  }));
}
