import { and, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { requireRole } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

const cannedResponseSchema = z.object({
  id: z.string().trim().min(1).max(100),
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(4000),
});

const updateSettingsSchema = z
  .object({
    audio_retention_days: z.number().int().min(1).max(3650).optional(),
    predefined_rejection_reasons: z
      .array(z.string().trim().min(1).max(500))
      .optional(),
    canned_responses: z.array(cannedResponseSchema).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one setting must be provided.",
  });

const SETTING_KEYS = [
  "audio_retention_days",
  "predefined_rejection_reasons",
  "canned_responses",
] as const;

function parseSettingJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export const adminSystemRoutes = new Hono<AppEnv>();

// ============================================================================
// System Settings (/api/admin/settings)
// ============================================================================

adminSystemRoutes.get("/settings", requireRole("admin"), async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.query.systemSettings.findMany({
    where: inArray(schema.systemSettings.key, [...SETTING_KEYS]),
  });

  const map = new Map(rows.map((r) => [r.key, r.value]));

  const rawRetention = map.get("audio_retention_days");
  const parsedRetention = rawRetention ? Number(rawRetention) : NaN;
  const audioRetentionDays =
    Number.isInteger(parsedRetention) && parsedRetention > 0
      ? parsedRetention
      : platformConfig.storage.defaultAudioRetentionDays;

  const predefinedRejectionReasons = parseSettingJson<string[]>(
    map.get("predefined_rejection_reasons"),
    [],
  );

  const cannedResponses = parseSettingJson<
    Array<{ id: string; title: string; body: string }>
  >(map.get("canned_responses"), []);

  return c.json({
    settings: {
      audio_retention_days: audioRetentionDays,
      predefined_rejection_reasons: predefinedRejectionReasons,
      canned_responses: cannedResponses,
    },
  });
});

async function handleUpdateSettings(c: {
  req: { json: () => Promise<unknown> };
  env: AppEnv["Bindings"];
  get: (key: "authUser") => AppEnv["Variables"]["authUser"];
  json: (data: unknown, status?: number) => Response;
}) {
  const actor = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = updateSettingsSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const data = parsed.data;
  const updates: Array<{ key: string; value: string }> = [];

  if (data.audio_retention_days !== undefined) {
    updates.push({
      key: "audio_retention_days",
      value: String(data.audio_retention_days),
    });
  }
  if (data.predefined_rejection_reasons !== undefined) {
    updates.push({
      key: "predefined_rejection_reasons",
      value: JSON.stringify(data.predefined_rejection_reasons),
    });
  }
  if (data.canned_responses !== undefined) {
    updates.push({
      key: "canned_responses",
      value: JSON.stringify(data.canned_responses),
    });
  }

  for (const item of updates) {
    await db
      .insert(schema.systemSettings)
      .values({ key: item.key, value: item.value })
      .onConflictDoUpdate({
        target: schema.systemSettings.key,
        set: { value: item.value },
      });
  }

  await db.insert(schema.auditLogs).values({
    id: crypto.randomUUID(),
    userId: actor.id,
    action: "update_system_settings",
    detailsJson: {
      updatedKeys: updates.map((u) => u.key),
    },
  });

  return c.json({
    ok: true,
    updated_keys: updates.map((u) => u.key),
  });
}

adminSystemRoutes.put("/settings", requireRole("admin"), (c) =>
  handleUpdateSettings(c),
);
adminSystemRoutes.patch("/settings", requireRole("admin"), (c) =>
  handleUpdateSettings(c),
);

// ============================================================================
// Audit Logs (/api/admin/audit-logs)
// ============================================================================

adminSystemRoutes.get("/audit-logs", requireRole("admin"), async (c) => {
  const userId = c.req.query("user_id")?.trim();
  const action = c.req.query("action")?.trim();
  const from = c.req.query("from")?.trim();
  const to = c.req.query("to")?.trim();
  const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
  const rawLimit = Number(
    c.req.query("limit") ?? platformConfig.pagination.defaultPageSize,
  );
  const limit = Math.min(
    platformConfig.pagination.maxPageSize,
    Math.max(1, rawLimit || platformConfig.pagination.defaultPageSize),
  );
  const offset = (page - 1) * limit;

  const conditions: SQL[] = [];
  if (userId) {
    conditions.push(eq(schema.auditLogs.userId, userId));
  }
  if (action) {
    conditions.push(eq(schema.auditLogs.action, action));
  }
  if (from) {
    conditions.push(gte(schema.auditLogs.createdAt, from));
  }
  if (to) {
    conditions.push(lte(schema.auditLogs.createdAt, to));
  }

  const db = createDb(c.env.DB);
  const rows = await db
    .select({
      id: schema.auditLogs.id,
      userId: schema.auditLogs.userId,
      userName: schema.users.name,
      userEmail: schema.users.email,
      userRole: schema.users.role,
      action: schema.auditLogs.action,
      detailsJson: schema.auditLogs.detailsJson,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.userId, schema.users.id))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(schema.auditLogs.createdAt))
    .limit(limit)
    .offset(offset);

  return c.json({
    page,
    limit,
    audit_logs: rows.map((r) => ({
      id: r.id,
      user_id: r.userId,
      user_name: r.userName,
      user_email: r.userEmail,
      user_role: r.userRole,
      action: r.action,
      details: r.detailsJson,
      created_at: r.createdAt,
    })),
  });
});

// ============================================================================
// Activity Summary Report (/api/admin/reports/summary)
// ============================================================================

adminSystemRoutes.get("/reports/summary", requireRole("admin"), async (c) => {
  const periodParam = c.req.query("period") === "weekly" ? "weekly" : "daily";
  const days = periodParam === "weekly" ? 7 : 1;
  const now = new Date();
  const cutoffIso = new Date(
    now.getTime() - days * 24 * 60 * 60 * 1000,
  ).toISOString();

  const db = createDb(c.env.DB);
  const [
    newUsers,
    recentPayments,
    newEnrollments,
    recentRecitations,
    recentExamSubmissions,
    recentTickets,
    recentAuditLogs,
  ] = await Promise.all([
    db.query.users.findMany({
      where: gte(schema.users.createdAt, cutoffIso),
      columns: { id: true, role: true },
    }),
    db.query.payments.findMany({
      where: gte(schema.payments.createdAt, cutoffIso),
      columns: { id: true, status: true, amount: true },
    }),
    db.query.enrollments.findMany({
      where: gte(schema.enrollments.startDate, cutoffIso),
      columns: { id: true },
    }),
    db.query.recitations.findMany({
      where: gte(schema.recitations.createdAt, cutoffIso),
      columns: { id: true },
    }),
    db.query.examSubmissions.findMany({
      where: gte(schema.examSubmissions.submittedAt, cutoffIso),
      columns: { id: true },
    }),
    db.query.supportTickets.findMany({
      where: gte(schema.supportTickets.createdAt, cutoffIso),
      columns: { id: true, status: true },
    }),
    db.query.auditLogs.findMany({
      where: gte(schema.auditLogs.createdAt, cutoffIso),
      columns: { action: true },
    }),
  ]);

  let approvedPaymentsCount = 0;
  let approvedRevenue = 0;
  for (const p of recentPayments) {
    if (p.status === "approved") {
      approvedPaymentsCount++;
      approvedRevenue += p.amount;
    }
  }

  const auditActionCounts: Record<string, number> = {};
  for (const log of recentAuditLogs) {
    auditActionCounts[log.action] = (auditActionCounts[log.action] ?? 0) + 1;
  }

  return c.json({
    period: periodParam,
    days,
    from: cutoffIso,
    to: now.toISOString(),
    summary: {
      new_users_total: newUsers.length,
      new_students: newUsers.filter((u) => u.role === "student").length,
      new_teachers: newUsers.filter((u) => u.role === "teacher").length,
      payments_submitted: recentPayments.length,
      payments_approved: approvedPaymentsCount,
      approved_revenue: Math.round(approvedRevenue * 100) / 100,
      new_enrollments: newEnrollments.length,
      recitations_submitted: recentRecitations.length,
      exam_submissions: recentExamSubmissions.length,
      tickets_opened: recentTickets.length,
      tickets_closed_or_resolved: recentTickets.filter(
        (t) => t.status === "closed" || t.status === "resolved",
      ).length,
      audit_actions: auditActionCounts,
    },
  });
});
