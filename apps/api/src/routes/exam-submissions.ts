import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import type { ExamAnswer } from "@/db/schema";
import { requireAuth } from "@/middleware/auth";
import { requireAccess, requireRole } from "@/middleware/rbac";
import { createFcmService } from "@/services/fcm";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const audioUploadUrlSchema = z.object({
  exam_id: z.string().trim().min(1),
  question_id: z.string().trim().min(1),
  file_extension: z.string().trim().min(1).max(10).optional(),
});

const examAnswerSchema = z.object({
  questionId: z.string().trim().min(1),
  selectedOptionIndex: z.number().int().min(0).optional(),
  essayText: z.string().trim().max(10000).optional(),
  audioR2Key: z.string().trim().min(1).max(500).optional(),
});

const submitExamSchema = z.object({
  exam_id: z.string().trim().min(1),
  answers: z.array(examAnswerSchema).max(100),
});

const gradeSubmissionSchema = z
  .object({
    manual_score: z.number().min(0).max(10000).optional(),
    teacher_notes: z.string().trim().max(2000).optional().nullable(),
  })
  .refine(
    (val) => val.manual_score !== undefined || val.teacher_notes !== undefined,
    { message: "At least one of manual_score or teacher_notes is required." },
  );

const staffGradeAccess = requireAccess({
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

export const examSubmissionRoutes = new Hono<AppEnv>();

examSubmissionRoutes.use("*", requireAuth);

/**
 * Student generates an R2 Presigned PUT URL for an audio exam answer.
 */
examSubmissionRoutes.post(
  "/audio-upload-url",
  requireRole("student"),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = audioUploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid audio upload URL request.",
          issues: parsed.error.flatten(),
        },
        400,
      );
    }

    const user = c.get("authUser");
    const db = createDb(c.env.DB);

    const exam = await db.query.exams.findFirst({
      where: eq(schema.exams.id, parsed.data.exam_id),
    });
    if (!exam) {
      return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
    }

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

    const ext = sanitizeAudioExt(parsed.data.file_extension);
    const key = `${platformConfig.storage.prefixes.examAudio}/${exam.id}/${user.id}/${parsed.data.question_id}/${crypto.randomUUID()}.${ext}`;

    const r2 = createR2Service(c.env);
    const upload = await r2.createPresignedPutUrl({ key });

    return c.json({ upload });
  },
);

/**
 * Student submits exam answers.
 * MCQ questions are auto-graded immediately into `auto_score`.
 */
examSubmissionRoutes.post("/", requireRole("student"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = submitExamSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid exam submission payload.",
        issues: parsed.error.flatten(),
      },
      400,
    );
  }

  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const exam = await db.query.exams.findFirst({
    where: eq(schema.exams.id, parsed.data.exam_id),
  });
  if (!exam) {
    return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
  }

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

  const existing = await db.query.examSubmissions.findFirst({
    where: and(
      eq(schema.examSubmissions.examId, exam.id),
      eq(schema.examSubmissions.studentId, user.id),
    ),
    columns: { id: true },
  });

  if (existing) {
    return c.json(
      {
        error: "ALREADY_SUBMITTED",
        message: "You have already submitted this exam.",
      },
      409,
    );
  }

  const answerMap = new Map<string, ExamAnswer>();
  for (const ans of parsed.data.answers) {
    answerMap.set(ans.questionId, ans);
  }

  let autoScore = 0;
  let maxAutoScore = 0;
  let maxTotalScore = 0;

  for (const question of exam.questionsJson) {
    maxTotalScore += question.points;
    if (question.type === "mcq") {
      maxAutoScore += question.points;
      const ans = answerMap.get(question.id);
      if (
        ans &&
        typeof ans.selectedOptionIndex === "number" &&
        ans.selectedOptionIndex === question.correctOptionIndex
      ) {
        autoScore += question.points;
      }
    }
  }

  const id = crypto.randomUUID();
  await db.insert(schema.examSubmissions).values({
    id,
    examId: exam.id,
    studentId: user.id,
    answersJson: parsed.data.answers,
    autoScore,
  });

  const created = await db.query.examSubmissions.findFirst({
    where: eq(schema.examSubmissions.id, id),
  });

  return c.json(
    {
      submission: created
        ? {
            id: created.id,
            exam_id: created.examId,
            student_id: created.studentId,
            auto_score: created.autoScore,
            max_auto_score: maxAutoScore,
            max_total_score: maxTotalScore,
            manual_score: created.manualScore,
            teacher_notes: created.teacherNotes,
            submitted_at: created.submittedAt,
          }
        : null,
    },
    201,
  );
});

/**
 * Student gradebook endpoint: returns all of the student's exam submissions and scores.
 */
examSubmissionRoutes.get("/gradebook", requireRole("student"), async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const groupIdParam = c.req.query("group_id")?.trim();

  const conditions: SQL[] = [eq(schema.examSubmissions.studentId, user.id)];
  if (groupIdParam) {
    conditions.push(eq(schema.exams.groupId, groupIdParam));
  }

  const rows = await db
    .select({
      submissionId: schema.examSubmissions.id,
      examId: schema.examSubmissions.examId,
      examTitle: schema.exams.title,
      groupId: schema.exams.groupId,
      scheduledAt: schema.exams.scheduledAt,
      questionsJson: schema.exams.questionsJson,
      autoScore: schema.examSubmissions.autoScore,
      manualScore: schema.examSubmissions.manualScore,
      teacherNotes: schema.examSubmissions.teacherNotes,
      submittedAt: schema.examSubmissions.submittedAt,
    })
    .from(schema.examSubmissions)
    .innerJoin(schema.exams, eq(schema.examSubmissions.examId, schema.exams.id))
    .where(and(...conditions))
    .orderBy(desc(schema.examSubmissions.submittedAt));

  return c.json({
    gradebook: rows.map((row) => {
      const maxScore = row.questionsJson.reduce((sum, q) => sum + q.points, 0);
      const totalScore = (row.autoScore ?? 0) + (row.manualScore ?? 0);
      return {
        submission_id: row.submissionId,
        exam_id: row.examId,
        exam_title: row.examTitle,
        group_id: row.groupId,
        scheduled_at: row.scheduledAt,
        auto_score: row.autoScore,
        manual_score: row.manualScore,
        total_score: totalScore,
        max_score: maxScore,
        teacher_notes: row.teacherNotes,
        submitted_at: row.submittedAt,
      };
    }),
  });
});

/**
 * Staff/Teacher lists exam submissions (with Signed R2 GET URLs for audio answers).
 */
examSubmissionRoutes.get("/", staffGradeAccess, async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const examIdParam = c.req.query("exam_id")?.trim();
  const groupIdParam = c.req.query("group_id")?.trim();

  const conditions: SQL[] = [];
  if (examIdParam) {
    conditions.push(eq(schema.examSubmissions.examId, examIdParam));
  }
  if (groupIdParam) {
    conditions.push(eq(schema.exams.groupId, groupIdParam));
  }

  if (user.role === "teacher") {
    const teacherGroups = await db.query.groups.findMany({
      where: eq(schema.groups.teacherId, user.id),
      columns: { id: true },
    });
    const groupIds = teacherGroups.map((g) => g.id);
    if (groupIds.length === 0) {
      return c.json({ submissions: [] });
    }
    conditions.push(inArray(schema.exams.groupId, groupIds));
  }

  const rows = await db
    .select({
      id: schema.examSubmissions.id,
      examId: schema.examSubmissions.examId,
      examTitle: schema.exams.title,
      groupId: schema.exams.groupId,
      studentId: schema.examSubmissions.studentId,
      studentName: schema.users.name,
      answersJson: schema.examSubmissions.answersJson,
      autoScore: schema.examSubmissions.autoScore,
      manualScore: schema.examSubmissions.manualScore,
      teacherNotes: schema.examSubmissions.teacherNotes,
      submittedAt: schema.examSubmissions.submittedAt,
    })
    .from(schema.examSubmissions)
    .innerJoin(schema.exams, eq(schema.examSubmissions.examId, schema.exams.id))
    .innerJoin(schema.users, eq(schema.examSubmissions.studentId, schema.users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.examSubmissions.submittedAt));

  const r2 = createR2Service(c.env);
  const submissions = await Promise.all(
    rows.map(async (row) => {
      const answersWithUrls = await Promise.all(
        row.answersJson.map(async (ans) => ({
          ...ans,
          audio_url: ans.audioR2Key
            ? await r2.createPresignedGetUrl({ key: ans.audioR2Key })
            : null,
        })),
      );

      return {
        id: row.id,
        exam_id: row.examId,
        exam_title: row.examTitle,
        group_id: row.groupId,
        student_id: row.studentId,
        student_name: row.studentName,
        answers: answersWithUrls,
        auto_score: row.autoScore,
        manual_score: row.manualScore,
        total_score: (row.autoScore ?? 0) + (row.manualScore ?? 0),
        teacher_notes: row.teacherNotes,
        submitted_at: row.submittedAt,
      };
    }),
  );

  return c.json({ submissions });
});

/**
 * Teacher/Admin grades an exam submission (`manual_score` and `teacher_notes`).
 */
examSubmissionRoutes.patch(
  "/:id/grade",
  requireRole("admin", "teacher"),
  async (c) => {
    const submissionId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = gradeSubmissionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid grading payload.",
          issues: parsed.error.flatten(),
        },
        400,
      );
    }

    const user = c.get("authUser");
    const db = createDb(c.env.DB);

    const submission = await db.query.examSubmissions.findFirst({
      where: eq(schema.examSubmissions.id, submissionId),
    });
    if (!submission) {
      return c.json(
        { error: "NOT_FOUND", message: "Exam submission not found." },
        404,
      );
    }

    const exam = await db.query.exams.findFirst({
      where: eq(schema.exams.id, submission.examId),
      columns: { id: true, title: true, groupId: true },
    });
    if (!exam) {
      return c.json({ error: "NOT_FOUND", message: "Exam not found." }, 404);
    }

    if (user.role === "teacher") {
      const group = await db.query.groups.findFirst({
        where: eq(schema.groups.id, exam.groupId),
        columns: { teacherId: true },
      });
      if (!group || group.teacherId !== user.id) {
        return c.json(
          {
            error: "FORBIDDEN",
            message: "You can only grade submissions in your assigned groups.",
          },
          403,
        );
      }
    }

    await db
      .update(schema.examSubmissions)
      .set({
        ...(parsed.data.manual_score !== undefined
          ? { manualScore: parsed.data.manual_score }
          : {}),
        ...(parsed.data.teacher_notes !== undefined
          ? { teacherNotes: parsed.data.teacher_notes }
          : {}),
      })
      .where(eq(schema.examSubmissions.id, submissionId));

    const updated = await db.query.examSubmissions.findFirst({
      where: eq(schema.examSubmissions.id, submissionId),
    });

    const student = await db.query.users.findFirst({
      where: eq(schema.users.id, submission.studentId),
      columns: { fcmToken: true },
    });
    if (student?.fcmToken) {
      const fcm = createFcmService(c.env);
      await fcm.sendToToken({
        token: student.fcmToken,
        title: "تم تصحيح الاختبار",
        body: `تم رصد درجة اختبار: ${exam.title}`,
        data: {
          type: "exam_graded",
          exam_id: exam.id,
          submission_id: submissionId,
        },
      });
    }

    return c.json({
      submission: updated
        ? {
            id: updated.id,
            exam_id: updated.examId,
            student_id: updated.studentId,
            auto_score: updated.autoScore,
            manual_score: updated.manualScore,
            total_score: (updated.autoScore ?? 0) + (updated.manualScore ?? 0),
            teacher_notes: updated.teacherNotes,
            submitted_at: updated.submittedAt,
          }
        : null,
    });
  },
);
