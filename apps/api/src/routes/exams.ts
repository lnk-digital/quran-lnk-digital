import { and, desc, eq, inArray, isNull, lte, or, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import type { ExamQuestion } from "@/db/schema";
import { requireAuth } from "@/middleware/auth";
import { requireAccess } from "@/middleware/rbac";
import type { AppEnv, AuthUser } from "@/types/app";

const mcqQuestionSchema = z
  .object({
    id: z.string().trim().min(1),
    type: z.literal("mcq"),
    prompt: z.string().trim().min(1).max(2000),
    options: z.array(z.string().trim().min(1).max(500)).min(2).max(10),
    correctOptionIndex: z.number().int().min(0),
    points: z.number().min(0).max(1000),
  })
  .refine((q) => q.correctOptionIndex < q.options.length, {
    message: "correctOptionIndex must be within options bounds.",
  });

const essayQuestionSchema = z.object({
  id: z.string().trim().min(1),
  type: z.literal("essay"),
  prompt: z.string().trim().min(1).max(2000),
  maxWords: z.number().int().min(1).max(10000).optional(),
  points: z.number().min(0).max(1000),
});

const audioQuestionSchema = z.object({
  id: z.string().trim().min(1),
  type: z.literal("audio"),
  prompt: z.string().trim().min(1).max(2000),
  referenceAudioR2Key: z.string().trim().min(1).max(500).optional(),
  maxDurationSeconds: z.number().int().min(1).max(3600).optional(),
  points: z.number().min(0).max(1000),
});

const examQuestionSchema = z.union([
  mcqQuestionSchema,
  essayQuestionSchema,
  audioQuestionSchema,
]);

const createExamSchema = z.object({
  group_id: z.string().trim().min(1),
  title: z.string().trim().min(2).max(200),
  scheduled_at: z.string().trim().min(10).max(64).optional().nullable(),
  questions: z.array(examQuestionSchema).min(1).max(100),
});

const updateExamSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    scheduled_at: z.string().trim().min(10).max(64).optional().nullable(),
    questions: z.array(examQuestionSchema).min(1).max(100).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

const manageExamAccess = requireAccess({
  roles: ["admin", "teacher"],
  supervisorPermissions: ["can_manage_content"],
});

function canManageGroup(user: AuthUser, teacherId: string | null): boolean {
  if (user.role === "teacher") {
    return teacherId === user.id;
  }
  return true;
}

function sanitizeQuestionsForStudent(questions: ExamQuestion[]) {
  return questions.map((q) => {
    if (q.type === "mcq") {
      const { correctOptionIndex: _hidden, ...rest } = q;
      return rest;
    }
    return q;
  });
}

function calculateTotalPoints(questions: ExamQuestion[]): number {
  return questions.reduce((sum, q) => sum + q.points, 0);
}

export const examRoutes = new Hono<AppEnv>();

examRoutes.use("*", requireAuth);

/**
 * Create a scheduled exam supporting MCQ, essay, and audio questions.
 */
examRoutes.post("/", manageExamAccess, async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createExamSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid exam payload.",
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
        message: "You can only create exams for your assigned groups.",
      },
      403,
    );
  }

  const id = crypto.randomUUID();
  await db.insert(schema.exams).values({
    id,
    groupId: parsed.data.group_id,
    title: parsed.data.title,
    scheduledAt: parsed.data.scheduled_at ?? null,
    questionsJson: parsed.data.questions,
  });

  const created = await db.query.exams.findFirst({
    where: eq(schema.exams.id, id),
  });

  return c.json(
    {
      exam: created
        ? {
            id: created.id,
            group_id: created.groupId,
            title: created.title,
            scheduled_at: created.scheduledAt,
            total_points: calculateTotalPoints(created.questionsJson),
            questions: created.questionsJson,
          }
        : null,
    },
    201,
  );
});

/**
 * List exams:
 * - Students: returns due exams (scheduled_at is null or <= now) for their active enrollments,
 *   with MCQ correct answers stripped.
 * - Staff/Teachers: returns exams (filtered by optional `group_id`).
 */
examRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const groupIdParam = c.req.query("group_id")?.trim();

  if (user.role === "student") {
    const activeEnrollments = await db.query.enrollments.findMany({
      where: and(
        eq(schema.enrollments.studentId, user.id),
        eq(schema.enrollments.status, "active"),
      ),
      columns: { groupId: true },
    });

    const enrolledGroupIds = activeEnrollments.map((e) => e.groupId);
    if (enrolledGroupIds.length === 0) {
      return c.json({ exams: [] });
    }

    if (groupIdParam && !enrolledGroupIds.includes(groupIdParam)) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Active enrollment in this group is required.",
        },
        403,
      );
    }

    const nowIso = new Date().toISOString();
    const targetGroupIds = groupIdParam ? [groupIdParam] : enrolledGroupIds;

    const rows = await db
      .select()
      .from(schema.exams)
      .where(
        and(
          inArray(schema.exams.groupId, targetGroupIds),
          or(
            isNull(schema.exams.scheduledAt),
            lte(schema.exams.scheduledAt, nowIso),
          ),
        ),
      )
      .orderBy(desc(schema.exams.scheduledAt));

    const examIds = rows.map((r) => r.id);
    const submissions =
      examIds.length > 0
        ? await db.query.examSubmissions.findMany({
            where: and(
              eq(schema.examSubmissions.studentId, user.id),
              inArray(schema.examSubmissions.examId, examIds),
            ),
            columns: { id: true, examId: true },
          })
        : [];
    const submissionByExam = new Map(
      submissions.map((s) => [s.examId, s.id]),
    );

    return c.json({
      exams: rows.map((row) => ({
        id: row.id,
        group_id: row.groupId,
        title: row.title,
        scheduled_at: row.scheduledAt,
        total_points: calculateTotalPoints(row.questionsJson),
        has_submitted: submissionByExam.has(row.id),
        submission_id: submissionByExam.get(row.id) ?? null,
        questions: sanitizeQuestionsForStudent(row.questionsJson),
      })),
    });
  }

  // Staff/Teacher path
  const conditions: SQL[] = [];
  if (user.role === "teacher") {
    const teacherGroups = await db.query.groups.findMany({
      where: eq(schema.groups.teacherId, user.id),
      columns: { id: true },
    });
    const groupIds = teacherGroups.map((g) => g.id);
    if (groupIds.length === 0) {
      return c.json({ exams: [] });
    }
    if (groupIdParam) {
      if (!groupIds.includes(groupIdParam)) {
        return c.json(
          { error: "FORBIDDEN", message: "You are not assigned to this group." },
          403,
        );
      }
      conditions.push(eq(schema.exams.groupId, groupIdParam));
    } else {
      conditions.push(inArray(schema.exams.groupId, groupIds));
    }
  } else if (groupIdParam) {
    conditions.push(eq(schema.exams.groupId, groupIdParam));
  }

  const rows = await db
    .select()
    .from(schema.exams)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.exams.scheduledAt));

  return c.json({
    exams: rows.map((row) => ({
      id: row.id,
      group_id: row.groupId,
      title: row.title,
      scheduled_at: row.scheduledAt,
      total_points: calculateTotalPoints(row.questionsJson),
      questions: row.questionsJson,
    })),
  });
});

/**
 * Get a single exam by ID.
 */
examRoutes.get("/:id", async (c) => {
  const examId = c.req.param("id");
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const exam = await db.query.exams.findFirst({
    where: eq(schema.exams.id, examId),
  });

  if (!exam) {
    return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
  }

  if (user.role === "student") {
    const enrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, user.id),
        eq(schema.enrollments.groupId, exam.groupId),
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

    const isDue =
      !exam.scheduledAt || new Date(exam.scheduledAt).getTime() <= Date.now();
    if (!isDue) {
      return c.json(
        { error: "NOT_AVAILABLE", message: "This exam is not yet open." },
        403,
      );
    }

    return c.json({
      exam: {
        id: exam.id,
        group_id: exam.groupId,
        title: exam.title,
        scheduled_at: exam.scheduledAt,
        total_points: calculateTotalPoints(exam.questionsJson),
        questions: sanitizeQuestionsForStudent(exam.questionsJson),
      },
    });
  }

  if (user.role === "teacher") {
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, exam.groupId),
      columns: { teacherId: true },
    });
    if (!group || group.teacherId !== user.id) {
      return c.json(
        { error: "FORBIDDEN", message: "You are not assigned to this group." },
        403,
      );
    }
  }

  return c.json({
    exam: {
      id: exam.id,
      group_id: exam.groupId,
      title: exam.title,
      scheduled_at: exam.scheduledAt,
      total_points: calculateTotalPoints(exam.questionsJson),
      questions: exam.questionsJson,
    },
  });
});

/**
 * Update an exam.
 */
examRoutes.patch("/:id", manageExamAccess, async (c) => {
  const examId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = updateExamSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid exam update payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const existing = await db.query.exams.findFirst({
    where: eq(schema.exams.id, examId),
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
  }

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, existing.groupId),
    columns: { teacherId: true },
  });

  if (!group || !canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only update exams for your assigned groups.",
      },
      403,
    );
  }

  await db
    .update(schema.exams)
    .set({
      ...(parsed.data.title !== undefined ? { title: parsed.data.title } : {}),
      ...(parsed.data.scheduled_at !== undefined
        ? { scheduledAt: parsed.data.scheduled_at }
        : {}),
      ...(parsed.data.questions !== undefined
        ? { questionsJson: parsed.data.questions }
        : {}),
    })
    .where(eq(schema.exams.id, examId));

  const updated = await db.query.exams.findFirst({
    where: eq(schema.exams.id, examId),
  });

  return c.json({
    exam: updated
      ? {
          id: updated.id,
          group_id: updated.groupId,
          title: updated.title,
          scheduled_at: updated.scheduledAt,
          total_points: calculateTotalPoints(updated.questionsJson),
          questions: updated.questionsJson,
        }
      : null,
  });
});

/**
 * Delete an exam.
 */
examRoutes.delete("/:id", manageExamAccess, async (c) => {
  const examId = c.req.param("id");
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const existing = await db.query.exams.findFirst({
    where: eq(schema.exams.id, examId),
  });

  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
  }

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, existing.groupId),
    columns: { teacherId: true },
  });

  if (!group || !canManageGroup(user, group.teacherId)) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only delete exams for your assigned groups.",
      },
      403,
    );
  }

  await db.delete(schema.exams).where(eq(schema.exams.id, examId));

  return c.json({ deleted: true, id: examId });
});
