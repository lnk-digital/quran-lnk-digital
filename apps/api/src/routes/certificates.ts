import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireRole } from "@/middleware/rbac";
import { createFcmService } from "@/services/fcm";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const uploadUrlSchema = z.object({
  student_id: z.string().trim().min(1),
  group_id: z.string().trim().min(1),
});

const createCertificateSchema = z.object({
  student_id: z.string().trim().min(1),
  group_id: z.string().trim().min(1),
  surah_or_juz: z.string().trim().min(1).max(160),
  pdf_r2_key: z.string().trim().min(1).max(500),
});

export const certificateRoutes = new Hono<AppEnv>();

certificateRoutes.use("*", requireAuth);

/**
 * Teacher/Admin generates an R2 Presigned PUT URL to upload a PDF certificate.
 */
certificateRoutes.post(
  "/upload-url",
  requireRole("admin", "teacher"),
  async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = uploadUrlSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          error: "VALIDATION_ERROR",
          message: "Invalid certificate upload URL request.",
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
          message: "You can only issue certificates for your assigned groups.",
        },
        403,
      );
    }

    const student = await db.query.users.findFirst({
      where: eq(schema.users.id, parsed.data.student_id),
      columns: { id: true },
    });

    if (!student) {
      return c.json({ error: "NOT_FOUND", message: "Student not found." }, 404);
    }

    const key = `${platformConfig.storage.prefixes.certificates}/${group.id}/${student.id}/${crypto.randomUUID()}.pdf`;
    const r2 = createR2Service(c.env);
    const upload = await r2.createPresignedPutUrl({ key });

    return c.json({ upload });
  },
);

/**
 * Teacher/Admin issues a certificate record for a student.
 */
certificateRoutes.post("/", requireRole("admin", "teacher"), async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = createCertificateSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      {
        error: "VALIDATION_ERROR",
        message: "Invalid certificate payload.",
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
        message: "You can only issue certificates for your assigned groups.",
      },
      403,
    );
  }

  const student = await db.query.users.findFirst({
    where: eq(schema.users.id, parsed.data.student_id),
    columns: { id: true, fcmToken: true },
  });

  if (!student) {
    return c.json({ error: "NOT_FOUND", message: "Student not found." }, 404);
  }

  const id = crypto.randomUUID();
  await db.insert(schema.certificates).values({
    id,
    studentId: parsed.data.student_id,
    groupId: parsed.data.group_id,
    surahOrJuz: parsed.data.surah_or_juz,
    pdfR2Key: parsed.data.pdf_r2_key,
  });

  const created = await db.query.certificates.findFirst({
    where: eq(schema.certificates.id, id),
  });

  if (student.fcmToken) {
    const fcm = createFcmService(c.env);
    await fcm.sendToToken({
      token: student.fcmToken,
      title: "تهانينا! شهادة إتمام جديدة",
      body: `تم إصدار شهادة إتمام (${parsed.data.surah_or_juz}).`,
      data: {
        type: "certificate_issued",
        certificate_id: id,
        group_id: parsed.data.group_id,
      },
    });
  }

  return c.json(
    {
      certificate: created
        ? {
            id: created.id,
            student_id: created.studentId,
            group_id: created.groupId,
            surah_or_juz: created.surahOrJuz,
            pdf_r2_key: created.pdfR2Key,
            issued_at: created.issuedAt,
          }
        : null,
    },
    201,
  );
});

/**
 * List certificates with Signed R2 GET URLs for download.
 * - Students see their own certificates.
 * - Teachers see certificates for their assigned groups.
 * - Admins/Supervisors see certificates across groups.
 */
certificateRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const groupIdParam = c.req.query("group_id")?.trim();
  const studentIdParam = c.req.query("student_id")?.trim();

  const conditions: SQL[] = [];

  if (user.role === "student") {
    conditions.push(eq(schema.certificates.studentId, user.id));
    if (groupIdParam) {
      conditions.push(eq(schema.certificates.groupId, groupIdParam));
    }
  } else {
    if (user.role === "teacher") {
      const teacherGroups = await db.query.groups.findMany({
        where: eq(schema.groups.teacherId, user.id),
        columns: { id: true },
      });
      const groupIds = teacherGroups.map((g) => g.id);
      if (groupIds.length === 0) {
        return c.json({ certificates: [] });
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
        conditions.push(eq(schema.certificates.groupId, groupIdParam));
      } else {
        conditions.push(inArray(schema.certificates.groupId, groupIds));
      }
    } else if (groupIdParam) {
      conditions.push(eq(schema.certificates.groupId, groupIdParam));
    }

    if (studentIdParam) {
      conditions.push(eq(schema.certificates.studentId, studentIdParam));
    }
  }

  const rows = await db
    .select({
      id: schema.certificates.id,
      studentId: schema.certificates.studentId,
      studentName: schema.users.name,
      groupId: schema.certificates.groupId,
      groupName: schema.groups.name,
      surahOrJuz: schema.certificates.surahOrJuz,
      pdfR2Key: schema.certificates.pdfR2Key,
      issuedAt: schema.certificates.issuedAt,
    })
    .from(schema.certificates)
    .innerJoin(schema.users, eq(schema.certificates.studentId, schema.users.id))
    .innerJoin(schema.groups, eq(schema.certificates.groupId, schema.groups.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.certificates.issuedAt));

  const r2 = createR2Service(c.env);
  const certificates = await Promise.all(
    rows.map(async (row) => {
      const download = await r2.createPresignedGetUrl({ key: row.pdfR2Key });
      return {
        id: row.id,
        student_id: row.studentId,
        student_name: row.studentName,
        group_id: row.groupId,
        group_name: row.groupName,
        surah_or_juz: row.surahOrJuz,
        issued_at: row.issuedAt,
        download,
      };
    }),
  );

  return c.json({ certificates });
});

/**
 * Get a Signed R2 GET URL to download a specific certificate PDF.
 */
certificateRoutes.get("/:id/download", async (c) => {
  const certId = c.req.param("id");
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const cert = await db.query.certificates.findFirst({
    where: eq(schema.certificates.id, certId),
  });

  if (!cert) {
    return c.json(
      { error: "NOT_FOUND", message: "Certificate not found." },
      404,
    );
  }

  if (user.role === "student" && cert.studentId !== user.id) {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "You can only download your own certificates.",
      },
      403,
    );
  }

  if (user.role === "teacher") {
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, cert.groupId),
      columns: { teacherId: true },
    });
    if (!group || group.teacherId !== user.id) {
      return c.json(
        { error: "FORBIDDEN", message: "You are not assigned to this group." },
        403,
      );
    }
  }

  const r2 = createR2Service(c.env);
  const download = await r2.createPresignedGetUrl({ key: cert.pdfR2Key });

  return c.json({
    certificate_id: cert.id,
    surah_or_juz: cert.surahOrJuz,
    issued_at: cert.issuedAt,
    download,
  });
});
