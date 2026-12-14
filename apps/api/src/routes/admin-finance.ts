import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "@/db";
import { requireRole } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function buildUtf8BomCsv(headers: string[], rows: unknown[][]): string {
  const lines = [
    headers.map(escapeCsvCell).join(","),
    ...rows.map((row) => row.map(escapeCsvCell).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}

export const adminFinanceRoutes = new Hono<AppEnv>();

adminFinanceRoutes.get(
  "/finance/summary",
  requireRole("admin"),
  async (c) => {
    const from = c.req.query("from")?.trim();
    const to = c.req.query("to")?.trim();
    const db = createDb(c.env.DB);

    const paymentConditions: SQL[] = [eq(schema.payments.status, "approved")];
    if (from) {
      paymentConditions.push(gte(schema.payments.createdAt, from));
    }
    if (to) {
      paymentConditions.push(lte(schema.payments.createdAt, to));
    }

    const [approvedPayments, allGroups, activeEnrollments, teachers, profiles] =
      await Promise.all([
        db.query.payments.findMany({
          where: and(...paymentConditions),
        }),
        db.query.groups.findMany(),
        db.query.enrollments.findMany({
          where: eq(schema.enrollments.status, "active"),
        }),
        db.query.users.findMany({
          where: eq(schema.users.role, "teacher"),
        }),
        db.query.teacherProfiles.findMany(),
      ]);

    const groupRevenueMap = new Map<string, number>();
    let totalRevenue = 0;
    for (const p of approvedPayments) {
      totalRevenue += p.amount;
      groupRevenueMap.set(
        p.groupId,
        (groupRevenueMap.get(p.groupId) ?? 0) + p.amount,
      );
    }

    const groupActiveStudentsMap = new Map<string, number>();
    for (const e of activeEnrollments) {
      groupActiveStudentsMap.set(
        e.groupId,
        (groupActiveStudentsMap.get(e.groupId) ?? 0) + 1,
      );
    }

    const profileMap = new Map(profiles.map((p) => [p.userId, p]));

    let totalTeacherPayouts = 0;
    const teacherSummaries = teachers.map((teacher) => {
      const profile = profileMap.get(teacher.id);
      const payoutType = profile?.payoutType ?? "percentage";
      const payoutValue = profile?.payoutValue ?? 0;

      const teacherGroups = allGroups.filter(
        (g) => g.teacherId === teacher.id,
      );
      const activeGroupsCount = teacherGroups.filter(
        (g) => g.status === "active" || g.status === "full",
      ).length;

      let activeStudentsCount = 0;
      let grossRevenue = 0;
      for (const g of teacherGroups) {
        activeStudentsCount += groupActiveStudentsMap.get(g.id) ?? 0;
        grossRevenue += groupRevenueMap.get(g.id) ?? 0;
      }

      let calculatedPayout = 0;
      if (payoutType === "percentage") {
        calculatedPayout = (grossRevenue * payoutValue) / 100;
      } else if (payoutType === "fixed_per_student") {
        calculatedPayout = activeStudentsCount * payoutValue;
      } else if (payoutType === "fixed_per_group") {
        calculatedPayout = activeGroupsCount * payoutValue;
      }

      const roundedPayout = roundMoney(calculatedPayout);
      totalTeacherPayouts += roundedPayout;

      return {
        teacher_id: teacher.id,
        name: teacher.name,
        email: teacher.email,
        status: teacher.status,
        payout_type: payoutType,
        payout_value: payoutValue,
        active_groups_count: activeGroupsCount,
        active_students_count: activeStudentsCount,
        gross_revenue: roundMoney(grossRevenue),
        calculated_payout: roundedPayout,
      };
    });

    const roundedTotalRevenue = roundMoney(totalRevenue);
    const roundedTotalPayouts = roundMoney(totalTeacherPayouts);
    const netRevenue = roundMoney(roundedTotalRevenue - roundedTotalPayouts);

    return c.json({
      period: {
        from: from ?? null,
        to: to ?? null,
      },
      total_revenue: roundedTotalRevenue,
      total_teacher_payouts: roundedTotalPayouts,
      net_revenue: netRevenue,
      approved_payments_count: approvedPayments.length,
      teachers: teacherSummaries,
    });
  },
);

adminFinanceRoutes.get(
  "/export/students",
  requireRole("admin"),
  async (c) => {
    const db = createDb(c.env.DB);
    const [students, enrollments] = await Promise.all([
      db.query.users.findMany({
        where: eq(schema.users.role, "student"),
        orderBy: [desc(schema.users.createdAt)],
      }),
      db.query.enrollments.findMany({
        where: eq(schema.enrollments.status, "active"),
        columns: { studentId: true },
      }),
    ]);

    const activeCountByStudent = new Map<string, number>();
    for (const e of enrollments) {
      activeCountByStudent.set(
        e.studentId,
        (activeCountByStudent.get(e.studentId) ?? 0) + 1,
      );
    }

    const headers = [
      "id",
      "name",
      "email",
      "phone",
      "whatsapp",
      "gender",
      "age_group",
      "status",
      "active_enrollments_count",
      "created_at",
    ];

    const rows = students.map((s) => [
      s.id,
      s.name,
      s.email,
      s.phone,
      s.whatsapp ?? "",
      s.gender,
      s.ageGroup,
      s.status,
      activeCountByStudent.get(s.id) ?? 0,
      s.createdAt,
    ]);

    const csv = buildUtf8BomCsv(headers, rows);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="students-export.csv"',
      },
    });
  },
);

adminFinanceRoutes.get(
  "/export/payments",
  requireRole("admin"),
  async (c) => {
    const statusParam = c.req.query("status");
    const db = createDb(c.env.DB);

    const rows = await db
      .select({
        id: schema.payments.id,
        studentId: schema.payments.studentId,
        studentName: schema.users.name,
        studentEmail: schema.users.email,
        groupId: schema.payments.groupId,
        groupName: schema.groups.name,
        amount: schema.payments.amount,
        paymentMethod: schema.payments.paymentMethod,
        senderPhone: schema.payments.senderPhone,
        status: schema.payments.status,
        rejectionReason: schema.payments.rejectionReason,
        reviewedBy: schema.payments.reviewedBy,
        createdAt: schema.payments.createdAt,
      })
      .from(schema.payments)
      .leftJoin(schema.users, eq(schema.payments.studentId, schema.users.id))
      .leftJoin(schema.groups, eq(schema.payments.groupId, schema.groups.id))
      .where(
        statusParam === "pending" ||
          statusParam === "approved" ||
          statusParam === "rejected"
          ? eq(schema.payments.status, statusParam)
          : undefined,
      )
      .orderBy(desc(schema.payments.createdAt));

    const headers = [
      "id",
      "student_id",
      "student_name",
      "student_email",
      "group_id",
      "group_name",
      "amount",
      "payment_method",
      "sender_phone",
      "status",
      "rejection_reason",
      "reviewed_by",
      "created_at",
    ];

    const csvRows = rows.map((r) => [
      r.id,
      r.studentId,
      r.studentName ?? "",
      r.studentEmail ?? "",
      r.groupId,
      r.groupName ?? "",
      r.amount,
      r.paymentMethod,
      r.senderPhone,
      r.status,
      r.rejectionReason ?? "",
      r.reviewedBy ?? "",
      r.createdAt,
    ]);

    const csv = buildUtf8BomCsv(headers, csvRows);
    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="payments-export.csv"',
      },
    });
  },
);
