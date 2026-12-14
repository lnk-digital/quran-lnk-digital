import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireAccess, requireRole } from "@/middleware/rbac";
import { createFcmService } from "@/services/fcm";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const studentUploadUrlSchema = z.object({
  group_id: z.string().trim().min(1),
  file_extension: z.string().trim().min(1).max(10).optional(),
});

const createRecitationSchema = z.object({
  group_id: z.string().trim().min(1),
  student_audio_r2_key: z.string().trim().min(1).max(500),
});

const replyUploadUrlSchema = z.object({
  file_extension: z.string().trim().min(1).max(10).optional(),
});

const replyRecitationSchema = z
  .object({
    teacher_reply_audio_r2_key: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .optional()
      .nullable(),
    teacher_reply_text: z.string().trim().min(1).max(2000).optional().nullable(),
    rating: z.number().int().min(1).max(10).optional().nullable(),
  })
  .refine(
    (val) =>
      val.teacher_reply_audio_r2_key !== undefined ||
      val.teacher_reply_text !== undefined ||
      val.rating !== undefined,
    { message: "At least one reply field must be provided." },
  );

const staffRecitationAccess = requireAccess({
  roles: ["admin", "teacher"],
  supervisorPermissions: ["can_manage_content"],
});

function sanitizeAudioExt(raw: string | undefined): string {
  if (!raw) return "m4a";
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^\.+/, "")
    .replace(/[^a-z0-9]/g, "");
  return cleaned || "m4a";
}

export const recitationRoutes = new Hono<AppEnv>();

recitationRoutes.use("*", requireAuth);

/**
 * Student generates an R2 Presigned PUT URL to upload their audio recitation.
 */
recitationRoutes.post(
  "/upload-url",
  requireRole("student"),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = studentUploadUrlSchema.safeParse(body);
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

    const enrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, user.id),
        eq(schema.enrollments.groupId, parsed.data.group_id),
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

    const ext = sanitizeAudioExt(parsed.data.file_extension);
    const key = `${platformConfig.storage.prefixes.recitationsStudent}/${parsed.data.group_id}/${user.id}/${crypto.randomUUID()}.${ext}`;

    const r2 = createR2Service(c.env);
    const upload = await r2.createPresignedPutUrl({ key });

    return c.json({ upload });
  },
);

/**
 * Student submits an audio recitation record after uploading to R2.
 */
recitationRoutes.post("/", requireRole("student"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createRecitationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid recitation payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const enrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, user.id),
      eq(schema.enrollments.groupId, parsed.data.group_id),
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

  const expectedPrefix = `${platformConfig.storage.prefixes.recitationsStudent}/${parsed.data.group_id}/${user.id}/`;
  if (!parsed.data.student_audio_r2_key.startsWith(expectedPrefix)) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid student_audio_r2_key for this student and group.",
      },
      400,
    );
  }

  const id = crypto.randomUUID();
  await db.insert(schema.recitations).values({
    id,
    studentId: user.id,
    groupId: parsed.data.group_id,
    studentAudioR2Key: parsed.data.student_audio_r2_key,
  });

  const created = await db.query.recitations.findFirst({
    where: eq(schema.recitations.id, id),
  });

  return c.json(
    {
      recitation: created
        ? {
            id: created.id,
            student_id: created.studentId,
            group_id: created.groupId,
            student_audio_r2_key: created.studentAudioR2Key,
            teacher_reply_audio_r2_key: created.teacherReplyAudioR2Key,
            teacher_reply_text: created.teacherReplyText,
            rating: created.rating,
            created_at: created.createdAt,
          }
        : null,
    },
    201,
  );
});

/**
 * List recitations with Signed R2 GET URLs.
 * - Students see their own recitations.
 * - Teachers see recitations for their assigned groups.
 * - Admins/Supervisors (`can_manage_content`) see recitations across groups.
 */
recitationRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const groupIdParam = c.req.query("group_id")?.trim();
  const studentIdParam = c.req.query("student_id")?.trim();

  const conditions: SQL[] = [];

  if (user.role === "student") {
    conditions.push(eq(schema.recitations.studentId, user.id));
    if (groupIdParam) {
      conditions.push(eq(schema.recitations.groupId, groupIdParam));
    }
  } else {
    if (user.role === "supervisor") {
      const perms = await db.query.supervisorPermissions.findFirst({
        where: eq(schema.supervisorPermissions.supervisorId, user.id),
      });
      if (!perms?.canManageContent) {
        return c.json(
          {
            error: "FORBIDDEN",
            message: "You do not have permission to view recitations.",
          },
          403,
        );
      }
    }

    if (user.role === "teacher") {
      const teacherGroups = await db.query.groups.findMany({
        where: eq(schema.groups.teacherId, user.id),
        columns: { id: true },
      });
      const groupIds = teacherGroups.map((g) => g.id);
      if (groupIds.length === 0) {
        return c.json({ recitations: [] });
      }
      if (groupIdParam) {
        if (!groupIds.includes(groupIdParam)) {
          return c.json(
            {
              error: "FORBIDDEN",
              message: "You are not assigned to this group.",
            },
            403,
          );
        }
        conditions.push(eq(schema.recitations.groupId, groupIdParam));
      } else {
        conditions.push(inArray(schema.recitations.groupId, groupIds));
      }
    } else if (groupIdParam) {
      conditions.push(eq(schema.recitations.groupId, groupIdParam));
    }

    if (studentIdParam) {
      conditions.push(eq(schema.recitations.studentId, studentIdParam));
    }
  }

  const rows = await db
    .select({
      id: schema.recitations.id,
      studentId: schema.recitations.studentId,
      studentName: schema.users.name,
      groupId: schema.recitations.groupId,
      studentAudioR2Key: schema.recitations.studentAudioR2Key,
      teacherReplyAudioR2Key: schema.recitations.teacherReplyAudioR2Key,
      teacherReplyText: schema.recitations.teacherReplyText,
      rating: schema.recitations.rating,
      createdAt: schema.recitations.createdAt,
    })
    .from(schema.recitations)
    .innerJoin(schema.users, eq(schema.recitations.studentId, schema.users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.recitations.createdAt));

  const r2 = createR2Service(c.env);
  const recitations = await Promise.all(
    rows.map(async (row) => {
      const [studentAudio, teacherReplyAudio] = await Promise.all([
        r2.createPresignedGetUrl({ key: row.studentAudioR2Key }),
        row.teacherReplyAudioR2Key
          ? r2.createPresignedGetUrl({ key: row.teacherReplyAudioR2Key })
          : Promise.resolve(null),
      ]);

      return {
        id: row.id,
        student_id: row.studentId,
        student_name: row.studentName,
        group_id: row.groupId,
        student_audio: studentAudio,
        teacher_reply_audio: teacherReplyAudio,
        teacher_reply_text: row.teacherReplyText,
        rating: row.rating,
        created_at: row.createdAt,
      };
    }),
  );

  return c.json({ recitations });
});

/**
 * Teacher/Admin generates an R2 Presigned PUT URL for a teacher audio reply.
 */
recitationRoutes.post(
  "/:id/reply-upload-url",
  staffRecitationAccess,
  async (c) => {
    const recitationId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const parsed = replyUploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid reply upload URL request.",
          issues: parsed.error.flatten(),
        },
        400,
      );
    }

    const user = c.get("authUser");
    const db = createDb(c.env.DB);

    const recitation = await db.query.recitations.findFirst({
      where: eq(schema.recitations.id, recitationId),
    });
    if (!recitation) {
      return c.json(
        { error: "NOT_FOUND", message: "Recitation not found." },
        404,
      );
    }

    if (user.role === "teacher") {
      const group = await db.query.groups.findFirst({
        where: eq(schema.groups.id, recitation.groupId),
        columns: { teacherId: true },
      });
      if (!group || group.teacherId !== user.id) {
        return c.json(
          {
            error: "FORBIDDEN",
            message: "You can only reply to recitations in your assigned groups.",
          },
          403,
        );
      }
    }

    const ext = sanitizeAudioExt(parsed.data.file_extension);
    const key = `${platformConfig.storage.prefixes.recitationsTeacher}/${recitation.groupId}/${recitation.id}/${crypto.randomUUID()}.${ext}`;

    const r2 = createR2Service(c.env);
    const upload = await r2.createPresignedPutUrl({ key });

    return c.json({ upload });
  },
);

/**
 * Teacher/Admin replies to a student recitation with audio, text feedback, and rating.
 */
recitationRoutes.patch("/:id/reply", staffRecitationAccess, async (c) => {
  const recitationId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = replyRecitationSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid recitation reply payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const recitation = await db.query.recitations.findFirst({
    where: eq(schema.recitations.id, recitationId),
  });
  if (!recitation) {
    return c.json(
      { error: "NOT_FOUND", message: "Recitation not found." },
      404,
    );
  }

  if (user.role === "teacher") {
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, recitation.groupId),
      columns: { teacherId: true },
    });
    if (!group || group.teacherId !== user.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You can only reply to recitations in your assigned groups.",
        },
        403,
      );
    }
  }

  await db
    .update(schema.recitations)
    .set({
      ...(parsed.data.teacher_reply_audio_r2_key !== undefined
        ? { teacherReplyAudioR2Key: parsed.data.teacher_reply_audio_r2_key }
        : {}),
      ...(parsed.data.teacher_reply_text !== undefined
        ? { teacherReplyText: parsed.data.teacher_reply_text }
        : {}),
      ...(parsed.data.rating !== undefined
        ? { rating: parsed.data.rating }
        : {}),
    })
    .where(eq(schema.recitations.id, recitationId));

  const updated = await db.query.recitations.findFirst({
    where: eq(schema.recitations.id, recitationId),
  });

  // Notify student via FCM if they have a registered token
  const student = await db.query.users.findFirst({
    where: eq(schema.users.id, recitation.studentId),
    columns: { fcmToken: true },
  });
  if (student?.fcmToken) {
    const fcm = createFcmService(c.env);
    await fcm.sendToToken({
      token: student.fcmToken,
      title: "تم الرد على التلاوة",
      body: "قام المعلم بمراجعة تلاوتك وإضافة التقييم والملاحظات.",
      data: {
        type: "recitation_reply",
        recitation_id: recitationId,
        group_id: recitation.groupId,
      },
    });
  }

  return c.json({
    recitation: updated
      ? {
          id: updated.id,
          student_id: updated.studentId,
          group_id: updated.groupId,
          student_audio_r2_key: updated.studentAudioR2Key,
          teacher_reply_audio_r2_key: updated.teacherReplyAudioR2Key,
          teacher_reply_text: updated.teacherReplyText,
          rating: updated.rating,
          created_at: updated.createdAt,
        }
      : null,
  });
});
