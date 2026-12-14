import { and, count, desc, eq, isNotNull, like, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireAccess, requireRole } from "@/middleware/rbac";
import { listPublishedDueLecturesForGroup } from "@/routes/lectures";
import { createFcmService } from "@/services/fcm";
import type { AppEnv } from "@/types/app";

const groupCategorySchema = z.enum(["men", "women", "children"]);
const groupStatusSchema = z.enum(["active", "archived", "full"]);

const createGroupSchema = z.object({
  name: z.string().trim().min(2).max(160),
  surah: z.string().trim().min(1).max(120),
  teacher_id: z.string().trim().min(1).optional().nullable(),
  category: groupCategorySchema,
  max_students: z.number().int().min(1).max(500).default(20),
  price: z.number().min(0).default(0),
  whatsapp_link: z.string().trim().url().max(500).optional().nullable(),
  status: groupStatusSchema.default("active"),
});

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    surah: z.string().trim().min(1).max(120).optional(),
    teacher_id: z.string().trim().min(1).optional().nullable(),
    category: groupCategorySchema.optional(),
    max_students: z.number().int().min(1).max(500).optional(),
    price: z.number().min(0).optional(),
    whatsapp_link: z.string().trim().url().max(500).optional().nullable(),
    status: groupStatusSchema.optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

const manageGroupAccess = requireAccess({
  roles: ["admin", "teacher"],
  supervisorPermissions: ["can_manage_students"],
});

export function resolveStudentCategory(
  gender: "male" | "female",
  ageGroup: "adult" | "child",
): "men" | "women" | "children" {
  if (ageGroup === "child") {
    return "children";
  }
  return gender === "male" ? "men" : "women";
}

export const groupRoutes = new Hono<AppEnv>();

groupRoutes.use("*", requireAuth);

/**
 * Surah index: returns distinct surahs available (auto-filtered for students).
 */
groupRoutes.get("/surahs", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const conditions: SQL[] = [];
  if (user.role === "student") {
    conditions.push(
      eq(
        schema.groups.category,
        resolveStudentCategory(user.gender, user.ageGroup),
      ),
    );
    conditions.push(eq(schema.groups.status, "active"));
  } else {
    const categoryParam = c.req.query("category");
    if (categoryParam) {
      const parsedCat = groupCategorySchema.safeParse(categoryParam);
      if (!parsedCat.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid category filter." },
          400,
        );
      }
      conditions.push(eq(schema.groups.category, parsedCat.data));
    }
  }

  const rows = await db
    .select({
      surah: schema.groups.surah,
      groupCount: count(schema.groups.id),
    })
    .from(schema.groups)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(schema.groups.surah)
    .orderBy(schema.groups.surah);

  return c.json({
    surahs: rows.map((row) => ({
      surah: row.surah,
      group_count: row.groupCount,
    })),
  });
});

/**
 * List available groups.
 * Students are automatically filtered by their gender + age_group (men/women/children).
 * Supports filtering by `surah`.
 */
groupRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const conditions: SQL[] = [];
  const surahQuery = c.req.query("surah")?.trim();
  if (surahQuery) {
    conditions.push(like(schema.groups.surah, `%${surahQuery}%`));
  }

  if (user.role === "student") {
    const studentCategory = resolveStudentCategory(user.gender, user.ageGroup);
    conditions.push(eq(schema.groups.category, studentCategory));
    conditions.push(eq(schema.groups.status, "active"));
  } else {
    const categoryParam = c.req.query("category");
    if (categoryParam) {
      const parsedCat = groupCategorySchema.safeParse(categoryParam);
      if (!parsedCat.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid category filter." },
          400,
        );
      }
      conditions.push(eq(schema.groups.category, parsedCat.data));
    }

    const statusParam = c.req.query("status");
    if (statusParam) {
      const parsedStatus = groupStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid status filter." },
          400,
        );
      }
      conditions.push(eq(schema.groups.status, parsedStatus.data));
    }

    const teacherId = c.req.query("teacher_id")?.trim();
    if (teacherId) {
      conditions.push(eq(schema.groups.teacherId, teacherId));
    }
  }

  const groupRows = await db
    .select({
      id: schema.groups.id,
      name: schema.groups.name,
      surah: schema.groups.surah,
      teacherId: schema.groups.teacherId,
      category: schema.groups.category,
      maxStudents: schema.groups.maxStudents,
      price: schema.groups.price,
      whatsappLink: schema.groups.whatsappLink,
      status: schema.groups.status,
      enrolledCount: sql<number>`coalesce((
        select count(*) from enrollments
        where enrollments.group_id = ${schema.groups.id}
          and enrollments.status = 'active'
      ), 0)`,
    })
    .from(schema.groups)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(schema.groups.surah, schema.groups.name);

  const isStaff = user.role !== "student";

  return c.json({
    groups: groupRows.map((g) => ({
      id: g.id,
      name: g.name,
      surah: g.surah,
      teacher_id: g.teacherId,
      category: g.category,
      max_students: g.maxStudents,
      enrolled_count: Number(g.enrolledCount),
      available_spots: Math.max(0, g.maxStudents - Number(g.enrolledCount)),
      price: g.price,
      status: g.status,
      ...(isStaff ? { whatsapp_link: g.whatsappLink } : {}),
    })),
  });
});

/**
 * Get a single group by ID.
 * Students can only view active groups matching their category.
 */
groupRoutes.get("/:id", async (c) => {
  const user = c.get("authUser");
  const groupId = c.req.param("id");
  const db = createDb(c.env.DB);

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, groupId),
  });

  if (!group) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (user.role === "student") {
    const studentCategory = resolveStudentCategory(user.gender, user.ageGroup);
    if (group.category !== studentCategory) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "This group is not available for your category.",
        },
        403,
      );
    }
  }

  const [{ activeCount }] = await db
    .select({ activeCount: count(schema.enrollments.id) })
    .from(schema.enrollments)
    .where(
      and(
        eq(schema.enrollments.groupId, group.id),
        eq(schema.enrollments.status, "active"),
      ),
    );

  const isStaff = user.role !== "student";

  return c.json({
    group: {
      id: group.id,
      name: group.name,
      surah: group.surah,
      teacher_id: group.teacherId,
      category: group.category,
      max_students: group.maxStudents,
      enrolled_count: activeCount,
      available_spots: Math.max(0, group.maxStudents - activeCount),
      price: group.price,
      status: group.status,
      ...(isStaff ? { whatsapp_link: group.whatsappLink } : {}),
    },
  });
});

/**
 * Create a new group.
 * Accessible to Admin, Teacher, or Supervisor with `can_manage_students`.
 */
groupRoutes.post("/", manageGroupAccess, async (c) => {
  const actor = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = createGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const db = createDb(c.env.DB);

  const resolvedTeacherId =
    actor.role === "teacher" ? actor.id : (data.teacher_id ?? null);

  if (resolvedTeacherId) {
    const teacher = await db.query.users.findFirst({
      where: and(
        eq(schema.users.id, resolvedTeacherId),
        eq(schema.users.role, "teacher"),
      ),
      columns: { id: true },
    });
    if (!teacher) {
      return c.json(
        { error: "INVALID_TEACHER", message: "Assigned teacher not found." },
        400,
      );
    }
  }

  const groupId = crypto.randomUUID();
  await db.insert(schema.groups).values({
    id: groupId,
    name: data.name,
    surah: data.surah,
    teacherId: resolvedTeacherId,
    category: data.category,
    maxStudents: data.max_students,
    price: data.price,
    whatsappLink: data.whatsapp_link ?? null,
    status: data.status,
  });

  return c.json(
    {
      ok: true,
      group: {
        id: groupId,
        name: data.name,
        surah: data.surah,
        teacher_id: resolvedTeacherId,
        category: data.category,
        max_students: data.max_students,
        price: data.price,
        whatsapp_link: data.whatsapp_link ?? null,
        status: data.status,
      },
    },
    201,
  );
});

/**
 * Update an existing group.
 * Accessible to Admin, Teacher (own groups), or Supervisor with `can_manage_students`.
 */
groupRoutes.patch("/:id", manageGroupAccess, async (c) => {
  const actor = c.get("authUser");
  const groupId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = updateGroupSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const existing = await db.query.groups.findFirst({
    where: eq(schema.groups.id, groupId),
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (actor.role === "teacher" && existing.teacherId !== actor.id) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "Teachers can only update their own groups.",
      },
      403,
    );
  }

  const data = parsed.data;
  if (data.teacher_id !== undefined && data.teacher_id !== null) {
    if (actor.role === "teacher" && data.teacher_id !== actor.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Teachers cannot reassign a group to another teacher.",
        },
        403,
      );
    }
    const teacher = await db.query.users.findFirst({
      where: and(
        eq(schema.users.id, data.teacher_id),
        eq(schema.users.role, "teacher"),
      ),
      columns: { id: true },
    });
    if (!teacher) {
      return c.json(
        { error: "INVALID_TEACHER", message: "Assigned teacher not found." },
        400,
      );
    }
  }

  await db
    .update(schema.groups)
    .set({
      ...(data.name !== undefined ? { name: data.name } : {}),
      ...(data.surah !== undefined ? { surah: data.surah } : {}),
      ...(data.teacher_id !== undefined ? { teacherId: data.teacher_id } : {}),
      ...(data.category !== undefined ? { category: data.category } : {}),
      ...(data.max_students !== undefined
        ? { maxStudents: data.max_students }
        : {}),
      ...(data.price !== undefined ? { price: data.price } : {}),
      ...(data.whatsapp_link !== undefined
        ? { whatsappLink: data.whatsapp_link }
        : {}),
      ...(data.status !== undefined ? { status: data.status } : {}),
    })
    .where(eq(schema.groups.id, groupId));

  const updated = await db.query.groups.findFirst({
    where: eq(schema.groups.id, groupId),
  });

  return c.json({
    ok: true,
    group: updated
      ? {
          id: updated.id,
          name: updated.name,
          surah: updated.surah,
          teacher_id: updated.teacherId,
          category: updated.category,
          max_students: updated.maxStudents,
          price: updated.price,
          whatsapp_link: updated.whatsappLink,
          status: updated.status,
        }
      : null,
  });
});

/**
 * Delete a group.
 * Accessible to Admin, Teacher (own groups), or Supervisor with `can_manage_students`.
 */
groupRoutes.delete("/:id", manageGroupAccess, async (c) => {
  const actor = c.get("authUser");
  const groupId = c.req.param("id");
  const db = createDb(c.env.DB);

  const existing = await db.query.groups.findFirst({
    where: eq(schema.groups.id, groupId),
    columns: { id: true, teacherId: true },
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (actor.role === "teacher" && existing.teacherId !== actor.id) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "Teachers can only delete their own groups.",
      },
      403,
    );
  }

  await db.delete(schema.groups).where(eq(schema.groups.id, groupId));

  return c.json({
    ok: true,
    message: "Group deleted successfully.",
    group_id: groupId,
  });
});

/**
 * List lectures for a group.
 * Students: enforces active enrollment + single-device lock (via requireAuth),
 * returning only published lectures where scheduled_at is null or <= now.
 */
groupRoutes.get("/:id/lectures", async (c) => {
  const user = c.get("authUser");
  const groupId = c.req.param("id");
  const db = createDb(c.env.DB);

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, groupId),
    columns: { id: true, teacherId: true },
  });

  if (!group) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (user.role === "student") {
    const enrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, user.id),
        eq(schema.enrollments.groupId, groupId),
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

    const lectures = await listPublishedDueLecturesForGroup(db, groupId);
    return c.json({ lectures });
  }

  if (user.role === "teacher" && group.teacherId !== user.id) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You are not assigned to this group.",
      },
      403,
    );
  }

  const rows = await db
    .select()
    .from(schema.lectures)
    .where(eq(schema.lectures.groupId, groupId))
    .orderBy(desc(schema.lectures.scheduledAt));

  return c.json({
    lectures: rows.map((row) => ({
      id: row.id,
      group_id: row.groupId,
      title: row.title,
      has_video: Boolean(row.videoR2Key),
      has_pdf: Boolean(row.pdfR2Key),
      scheduled_at: row.scheduledAt,
      status: row.status,
    })),
  });
});

const announcementSchema = z.object({
  title: z.string().trim().min(1).max(150),
  body: z.string().trim().min(1).max(1000),
});

/**
 * Send a quick announcement to all active students in a group via FCM push notification.
 * Accessible to Admin and the assigned Teacher.
 */
groupRoutes.post(
  "/:id/announcements",
  requireRole("admin", "teacher"),
  async (c) => {
    const actor = c.get("authUser");
    const groupId = c.req.param("id");
    const rawBody = await c.req.json().catch(() => null);
    const parsed = announcementSchema.safeParse(rawBody);

    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid announcement payload.",
          issues: parsed.error.flatten(),
        },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, groupId),
      columns: { id: true, name: true, teacherId: true },
    });

    if (!group) {
      return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
    }

    if (actor.role === "teacher" && group.teacherId !== actor.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Teachers can only send announcements to their own groups.",
        },
        403,
      );
    }

    const recipients = await db
      .select({
        studentId: schema.users.id,
        fcmToken: schema.users.fcmToken,
      })
      .from(schema.enrollments)
      .innerJoin(schema.users, eq(schema.enrollments.studentId, schema.users.id))
      .where(
        and(
          eq(schema.enrollments.groupId, groupId),
          eq(schema.enrollments.status, "active"),
          eq(schema.users.status, "active"),
          isNotNull(schema.users.fcmToken),
        ),
      );

    const tokens = recipients
      .map((r) => r.fcmToken)
      .filter((t): t is string => Boolean(t && t.trim()));

    const fcm = createFcmService(c.env);
    const fcmResult = await fcm.sendToTokens({
      tokens,
      title: parsed.data.title,
      body: parsed.data.body,
      data: {
        type: "group_announcement",
        group_id: groupId,
        group_name: group.name,
      },
    });

    await db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "group_announcement",
      detailsJson: {
        group_id: groupId,
        title: parsed.data.title,
        recipients_with_token: tokens.length,
        sent: fcmResult.sent,
        failed: fcmResult.failed,
      },
    });

    return c.json({
      ok: true,
      group_id: groupId,
      recipients_count: tokens.length,
      fcm: {
        total: fcmResult.total,
        sent: fcmResult.sent,
        failed: fcmResult.failed,
      },
    });
  },
);
