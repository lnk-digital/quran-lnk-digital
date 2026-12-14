import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireRole } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

const attendanceStatusSchema = z.enum(["present", "absent", "excused", "late"]);

const logAttendanceSchema = z.object({
  student_id: z.string().trim().min(1),
  group_id: z.string().trim().min(1),
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD."),
  status: attendanceStatusSchema,
  memorization_amount: z.string().trim().max(255).optional().nullable(),
  revision_amount: z.string().trim().max(255).optional().nullable(),
  rating: z.number().int().min(1).max(10).optional().nullable(),
  private_notes: z.string().trim().max(2000).optional().nullable(),
});

const updateProgressSchema = z.object({
  student_id: z.string().trim().min(1),
  group_id: z.string().trim().min(1),
  progress_percentage: z.number().min(0).max(100),
});

export const attendanceRoutes = new Hono<AppEnv>();

attendanceRoutes.use("*", requireAuth);

/**
 * Teacher/Admin logs (or updates) daily attendance, memorization/revision amounts,
 * rating, and private_notes (strictly hidden from students).
 */
attendanceRoutes.post("/", requireRole("admin", "teacher"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = logAttendanceSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid attendance payload.",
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

  if (user.role === "teacher" && group.teacherId !== user.id) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only log attendance for your assigned groups.",
      },
      403,
    );
  }

  const enrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, parsed.data.student_id),
      eq(schema.enrollments.groupId, parsed.data.group_id),
      eq(schema.enrollments.status, "active"),
    ),
    columns: { id: true },
  });

  if (!enrollment) {
    return c.json(
      {
        error: "NOT_FOUND",
        message: "Active enrollment not found for this student and group.",
      },
      404,
    );
  }

  const existing = await db.query.attendanceAndNotes.findFirst({
    where: and(
      eq(schema.attendanceAndNotes.studentId, parsed.data.student_id),
      eq(schema.attendanceAndNotes.groupId, parsed.data.group_id),
      eq(schema.attendanceAndNotes.date, parsed.data.date),
    ),
  });

  let recordId: string;
  if (existing) {
    recordId = existing.id;
    await db
      .update(schema.attendanceAndNotes)
      .set({
        status: parsed.data.status,
        memorizationAmount: parsed.data.memorization_amount ?? null,
        revisionAmount: parsed.data.revision_amount ?? null,
        rating: parsed.data.rating ?? null,
        privateNotes: parsed.data.private_notes ?? null,
      })
      .where(eq(schema.attendanceAndNotes.id, existing.id));
  } else {
    recordId = crypto.randomUUID();
    await db.insert(schema.attendanceAndNotes).values({
      id: recordId,
      studentId: parsed.data.student_id,
      groupId: parsed.data.group_id,
      date: parsed.data.date,
      status: parsed.data.status,
      memorizationAmount: parsed.data.memorization_amount ?? null,
      revisionAmount: parsed.data.revision_amount ?? null,
      rating: parsed.data.rating ?? null,
      privateNotes: parsed.data.private_notes ?? null,
    });
  }

  const saved = await db.query.attendanceAndNotes.findFirst({
    where: eq(schema.attendanceAndNotes.id, recordId),
  });

  return c.json(
    {
      attendance: saved
        ? {
            id: saved.id,
            student_id: saved.studentId,
            group_id: saved.groupId,
            date: saved.date,
            status: saved.status,
            memorization_amount: saved.memorizationAmount,
            revision_amount: saved.revisionAmount,
            rating: saved.rating,
            private_notes: saved.privateNotes,
          }
        : null,
    },
    existing ? 200 : 201,
  );
});

/**
 * List attendance records.
 * `private_notes` is strictly omitted for students and only visible to
 * Teacher, Supervisor, and Admin.
 */
attendanceRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const groupIdParam = c.req.query("group_id")?.trim();
  const studentIdParam = c.req.query("student_id")?.trim();
  const dateParam = c.req.query("date")?.trim();

  const conditions: SQL[] = [];

  if (user.role === "student") {
    conditions.push(eq(schema.attendanceAndNotes.studentId, user.id));
    if (groupIdParam) {
      conditions.push(eq(schema.attendanceAndNotes.groupId, groupIdParam));
    }
  } else {
    if (user.role === "teacher") {
      const teacherGroups = await db.query.groups.findMany({
        where: eq(schema.groups.teacherId, user.id),
        columns: { id: true },
      });
      const groupIds = teacherGroups.map((g) => g.id);
      if (groupIds.length === 0) {
        return c.json({ attendance: [] });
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
        conditions.push(eq(schema.attendanceAndNotes.groupId, groupIdParam));
      } else {
        conditions.push(inArray(schema.attendanceAndNotes.groupId, groupIds));
      }
    } else if (groupIdParam) {
      conditions.push(eq(schema.attendanceAndNotes.groupId, groupIdParam));
    }

    if (studentIdParam) {
      conditions.push(eq(schema.attendanceAndNotes.studentId, studentIdParam));
    }
  }

  if (dateParam) {
    conditions.push(eq(schema.attendanceAndNotes.date, dateParam));
  }

  const rows = await db
    .select({
      id: schema.attendanceAndNotes.id,
      studentId: schema.attendanceAndNotes.studentId,
      studentName: schema.users.name,
      groupId: schema.attendanceAndNotes.groupId,
      date: schema.attendanceAndNotes.date,
      status: schema.attendanceAndNotes.status,
      memorizationAmount: schema.attendanceAndNotes.memorizationAmount,
      revisionAmount: schema.attendanceAndNotes.revisionAmount,
      rating: schema.attendanceAndNotes.rating,
      privateNotes: schema.attendanceAndNotes.privateNotes,
    })
    .from(schema.attendanceAndNotes)
    .innerJoin(
      schema.users,
      eq(schema.attendanceAndNotes.studentId, schema.users.id),
    )
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.attendanceAndNotes.date));

  const canViewPrivateNotes = user.role !== "student";

  return c.json({
    attendance: rows.map((row) => ({
      id: row.id,
      student_id: row.studentId,
      student_name: row.studentName,
      group_id: row.groupId,
      date: row.date,
      status: row.status,
      memorization_amount: row.memorizationAmount,
      revision_amount: row.revisionAmount,
      rating: row.rating,
      ...(canViewPrivateNotes ? { private_notes: row.privateNotes } : {}),
    })),
  });
});

/**
 * Update a student's `enrollments.progress_percentage` ("مصحف الإنجاز").
 */
attendanceRoutes.patch(
  "/progress",
  requireRole("admin", "teacher"),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = updateProgressSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid progress payload.",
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

    if (user.role === "teacher" && group.teacherId !== user.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You can only update progress for your assigned groups.",
        },
        403,
      );
    }

    const enrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, parsed.data.student_id),
        eq(schema.enrollments.groupId, parsed.data.group_id),
        eq(schema.enrollments.status, "active"),
      ),
    });

    if (!enrollment) {
      return c.json(
        {
          error: "NOT_FOUND",
          message: "Active enrollment not found for this student and group.",
        },
        404,
      );
    }

    await db
      .update(schema.enrollments)
      .set({ progressPercentage: parsed.data.progress_percentage })
      .where(eq(schema.enrollments.id, enrollment.id));

    return c.json({
      ok: true,
      enrollment_id: enrollment.id,
      student_id: parsed.data.student_id,
      group_id: parsed.data.group_id,
      progress_percentage: parsed.data.progress_percentage,
    });
  },
);

/**
 * Fetch student progress summary ("مصحف الإنجاز" + attendance stats).
 */
attendanceRoutes.get("/progress", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const studentIdQuery = c.req.query("student_id")?.trim();
  const groupIdQuery = c.req.query("group_id")?.trim();

  const targetStudentId =
    user.role === "student" ? user.id : studentIdQuery;

  if (!targetStudentId) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "student_id query parameter is required.",
      },
      400,
    );
  }

  const enrollmentConditions: SQL[] = [
    eq(schema.enrollments.studentId, targetStudentId),
  ];
  if (groupIdQuery) {
    enrollmentConditions.push(eq(schema.enrollments.groupId, groupIdQuery));
  }

  if (user.role === "teacher") {
    const teacherGroups = await db.query.groups.findMany({
      where: eq(schema.groups.teacherId, user.id),
      columns: { id: true },
    });
    const groupIds = teacherGroups.map((g) => g.id);
    if (groupIds.length === 0) {
      return c.json({ student_id: targetStudentId, progress: [] });
    }
    if (groupIdQuery && !groupIds.includes(groupIdQuery)) {
      return c.json(
        { error: "FORBIDDEN", message: "You are not assigned to this group." },
        403,
      );
    }
    enrollmentConditions.push(inArray(schema.enrollments.groupId, groupIds));
  }

  const enrollmentRows = await db
    .select({
      enrollmentId: schema.enrollments.id,
      groupId: schema.enrollments.groupId,
      groupName: schema.groups.name,
      surah: schema.groups.surah,
      status: schema.enrollments.status,
      progressPercentage: schema.enrollments.progressPercentage,
      startDate: schema.enrollments.startDate,
      endDate: schema.enrollments.endDate,
    })
    .from(schema.enrollments)
    .innerJoin(schema.groups, eq(schema.enrollments.groupId, schema.groups.id))
    .where(and(...enrollmentConditions));

  const attendanceConditions: SQL[] = [
    eq(schema.attendanceAndNotes.studentId, targetStudentId),
  ];
  if (groupIdQuery) {
    attendanceConditions.push(
      eq(schema.attendanceAndNotes.groupId, groupIdQuery),
    );
  }

  const attendanceRows = await db
    .select({
      groupId: schema.attendanceAndNotes.groupId,
      status: schema.attendanceAndNotes.status,
      rating: schema.attendanceAndNotes.rating,
    })
    .from(schema.attendanceAndNotes)
    .where(and(...attendanceConditions));

  const statsByGroup = new Map<
    string,
    {
      present: number;
      absent: number;
      excused: number;
      late: number;
      ratingSum: number;
      ratingCount: number;
    }
  >();

  for (const row of attendanceRows) {
    const stat = statsByGroup.get(row.groupId) ?? {
      present: 0,
      absent: 0,
      excused: 0,
      late: 0,
      ratingSum: 0,
      ratingCount: 0,
    };
    stat[row.status]++;
    if (typeof row.rating === "number") {
      stat.ratingSum += row.rating;
      stat.ratingCount++;
    }
    statsByGroup.set(row.groupId, stat);
  }

  return c.json({
    student_id: targetStudentId,
    progress: enrollmentRows.map((e) => {
      const stat = statsByGroup.get(e.groupId);
      const totalSessions = stat
        ? stat.present + stat.absent + stat.excused + stat.late
        : 0;
      return {
        enrollment_id: e.enrollmentId,
        group_id: e.groupId,
        group_name: e.groupName,
        surah: e.surah,
        enrollment_status: e.status,
        progress_percentage: e.progressPercentage,
        start_date: e.startDate,
        end_date: e.endDate,
        attendance_summary: {
          total_sessions: totalSessions,
          present: stat?.present ?? 0,
          absent: stat?.absent ?? 0,
          excused: stat?.excused ?? 0,
          late: stat?.late ?? 0,
          average_rating:
            stat && stat.ratingCount > 0
              ? Number((stat.ratingSum / stat.ratingCount).toFixed(2))
              : null,
        },
      };
    }),
  });
});
