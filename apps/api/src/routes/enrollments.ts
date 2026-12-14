import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireRole } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

export const enrollmentRoutes = new Hono<AppEnv>();

enrollmentRoutes.use("*", requireAuth);
enrollmentRoutes.use("*", requireRole("student"));

/**
 * List the authenticated student's enrollments.
 */
enrollmentRoutes.get("/me", async (c) => {
  const student = c.get("authUser");
  const db = createDb(c.env.DB);

  const rows = await db
    .select({
      id: schema.enrollments.id,
      groupId: schema.enrollments.groupId,
      groupName: schema.groups.name,
      surah: schema.groups.surah,
      startDate: schema.enrollments.startDate,
      endDate: schema.enrollments.endDate,
      status: schema.enrollments.status,
      whatsappLinkViewed: schema.enrollments.whatsappLinkViewed,
      progressPercentage: schema.enrollments.progressPercentage,
    })
    .from(schema.enrollments)
    .innerJoin(
      schema.groups,
      eq(schema.enrollments.groupId, schema.groups.id),
    )
    .where(eq(schema.enrollments.studentId, student.id));

  return c.json({
    enrollments: rows.map((row) => ({
      id: row.id,
      group_id: row.groupId,
      group_name: row.groupName,
      surah: row.surah,
      start_date: row.startDate,
      end_date: row.endDate,
      status: row.status,
      whatsapp_link_viewed: row.whatsappLinkViewed,
      progress_percentage: row.progressPercentage,
    })),
  });
});

/**
 * One-Time WhatsApp Group Link (`GET /api/enrollments/:id/whatsapp-link`).
 * Enforces single-device lock (via `requireAuth`) and reveals the link only once.
 */
enrollmentRoutes.get("/:id/whatsapp-link", async (c) => {
  const student = c.get("authUser");
  const enrollmentId = c.req.param("id");
  const db = createDb(c.env.DB);

  const enrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.id, enrollmentId),
      eq(schema.enrollments.studentId, student.id),
    ),
  });

  if (!enrollment) {
    return c.json(
      { error: "NOT_FOUND", message: "Enrollment not found." },
      404,
    );
  }

  if (enrollment.status !== "active") {
    return c.json(
      {
        error: "ENROLLMENT_INACTIVE",
        message: "This enrollment is not active.",
      },
      403,
    );
  }

  if (enrollment.whatsappLinkViewed) {
    return c.json(
      {
        error: "WHATSAPP_LINK_ALREADY_VIEWED",
        message:
          "تم عرض رابط مجموعة الواتساب مسبقاً ولا يمكن عرضه مرة أخرى.",
      },
      410,
    );
  }

  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, enrollment.groupId),
    columns: { id: true, name: true, whatsappLink: true },
  });

  if (!group || !group.whatsappLink) {
    return c.json(
      {
        error: "WHATSAPP_LINK_UNAVAILABLE",
        message: "WhatsApp group link is not configured for this group yet.",
      },
      404,
    );
  }

  const updated = await db
    .update(schema.enrollments)
    .set({ whatsappLinkViewed: true })
    .where(
      and(
        eq(schema.enrollments.id, enrollmentId),
        eq(schema.enrollments.studentId, student.id),
        eq(schema.enrollments.whatsappLinkViewed, false),
      ),
    )
    .returning({ id: schema.enrollments.id });

  if (updated.length === 0) {
    return c.json(
      {
        error: "WHATSAPP_LINK_ALREADY_VIEWED",
        message:
          "تم عرض رابط مجموعة الواتساب مسبقاً ولا يمكن عرضه مرة أخرى.",
      },
      410,
    );
  }

  return c.json({
    ok: true,
    enrollment_id: enrollment.id,
    group_id: group.id,
    group_name: group.name,
    whatsapp_link: group.whatsappLink,
    whatsapp_link_viewed: true,
    notice: "هذا الرابط متاح للعرض مرة واحدة فقط.",
  });
});
