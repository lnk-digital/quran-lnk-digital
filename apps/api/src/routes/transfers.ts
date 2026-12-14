import { and, count, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireRole, requireSupervisorPermission } from "@/middleware/rbac";
import { resolveStudentCategory } from "@/routes/groups";
import type { AppEnv } from "@/types/app";

const createTransferSchema = z.object({
  current_group_id: z.string().trim().min(1),
  target_group_id: z.string().trim().min(1),
});

const transferStatusSchema = z.enum(["pending", "approved", "rejected"]);

const supervisorCheckSchema = z.object({
  decision: z.enum(["pass", "reject"]).default("pass"),
});

const adminDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
});

export const transferRoutes = new Hono<AppEnv>();

transferRoutes.use("*", requireAuth);

/**
 * List group transfer requests.
 * Students see their own; Admin and Supervisors (`can_manage_students`) see all.
 */
transferRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);

  const statusParam = c.req.query("status");
  let statusFilter: "pending" | "approved" | "rejected" | undefined;
  if (statusParam) {
    const parsedStatus = transferStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return c.json(
        { error: "VALIDATION_ERROR", message: "Invalid status filter." },
        400,
      );
    }
    statusFilter = parsedStatus.data;
  }

  if (user.role === "student") {
    const rows = await db.query.groupTransferRequests.findMany({
      where: statusFilter
        ? and(
            eq(schema.groupTransferRequests.studentId, user.id),
            eq(schema.groupTransferRequests.status, statusFilter),
          )
        : eq(schema.groupTransferRequests.studentId, user.id),
    });

    return c.json({
      transfers: rows.map((t) => ({
        id: t.id,
        student_id: t.studentId,
        current_group_id: t.currentGroupId,
        target_group_id: t.targetGroupId,
        supervisor_checked: t.supervisorChecked,
        admin_approved: t.adminApproved,
        status: t.status,
      })),
    });
  }

  if (user.role === "teacher") {
    return c.json(
      {
        error: "FORBIDDEN",
        message: "Teachers do not have access to transfer requests.",
      },
      403,
    );
  }

  if (user.role === "supervisor") {
    const perms = await db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, user.id),
    });
    if (!perms?.canManageStudents) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Missing can_manage_students permission.",
        },
        403,
      );
    }
  }

  const rows = await db.query.groupTransferRequests.findMany({
    where: statusFilter
      ? eq(schema.groupTransferRequests.status, statusFilter)
      : undefined,
  });

  return c.json({
    transfers: rows.map((t) => ({
      id: t.id,
      student_id: t.studentId,
      current_group_id: t.currentGroupId,
      target_group_id: t.targetGroupId,
      supervisor_checked: t.supervisorChecked,
      admin_approved: t.adminApproved,
      status: t.status,
    })),
  });
});

/**
 * Student submits a group transfer request (`current_group_id` -> `target_group_id`).
 */
transferRoutes.post("/", requireRole("student"), async (c) => {
  const student = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = createTransferSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const { current_group_id, target_group_id } = parsed.data;
  if (current_group_id === target_group_id) {
    return c.json(
      {
        error: "SAME_GROUP",
        message: "Current group and target group must be different.",
      },
      400,
    );
  }

  const db = createDb(c.env.DB);

  const activeEnrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, student.id),
      eq(schema.enrollments.groupId, current_group_id),
      eq(schema.enrollments.status, "active"),
    ),
    columns: { id: true },
  });
  if (!activeEnrollment) {
    return c.json(
      {
        error: "NOT_ENROLLED",
        message: "You do not have an active enrollment in the current group.",
      },
      400,
    );
  }

  const targetGroup = await db.query.groups.findFirst({
    where: eq(schema.groups.id, target_group_id),
  });
  if (!targetGroup) {
    return c.json(
      { error: "NOT_FOUND", message: "Target group not found." },
      404,
    );
  }

  if (targetGroup.status !== "active") {
    return c.json(
      {
        error: "TARGET_GROUP_UNAVAILABLE",
        message: "Target group is not active.",
      },
      409,
    );
  }

  const expectedCategory = resolveStudentCategory(
    student.gender,
    student.ageGroup,
  );
  if (targetGroup.category !== expectedCategory) {
    return c.json(
      {
        error: "CATEGORY_MISMATCH",
        message: "Target group does not match your category.",
      },
      403,
    );
  }

  const alreadyEnrolledInTarget = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, student.id),
      eq(schema.enrollments.groupId, target_group_id),
      eq(schema.enrollments.status, "active"),
    ),
    columns: { id: true },
  });
  if (alreadyEnrolledInTarget) {
    return c.json(
      {
        error: "ALREADY_ENROLLED_TARGET",
        message: "You are already enrolled in the target group.",
      },
      409,
    );
  }

  const existingPending = await db.query.groupTransferRequests.findFirst({
    where: and(
      eq(schema.groupTransferRequests.studentId, student.id),
      eq(schema.groupTransferRequests.currentGroupId, current_group_id),
      eq(schema.groupTransferRequests.targetGroupId, target_group_id),
      eq(schema.groupTransferRequests.status, "pending"),
    ),
    columns: { id: true },
  });
  if (existingPending) {
    return c.json(
      {
        error: "PENDING_TRANSFER_EXISTS",
        message: "A pending transfer request for this group already exists.",
      },
      409,
    );
  }

  const transferId = crypto.randomUUID();
  await db.insert(schema.groupTransferRequests).values({
    id: transferId,
    studentId: student.id,
    currentGroupId: current_group_id,
    targetGroupId: target_group_id,
    supervisorChecked: false,
    adminApproved: false,
    status: "pending",
  });

  return c.json(
    {
      ok: true,
      message: "Transfer request submitted.",
      transfer: {
        id: transferId,
        student_id: student.id,
        current_group_id,
        target_group_id,
        supervisor_checked: false,
        admin_approved: false,
        status: "pending",
      },
    },
    201,
  );
});

/**
 * Supervisor (`can_manage_students`) screens the transfer request
 * to verify target group capacity (`supervisor_checked = true`).
 */
transferRoutes.post(
  "/:id/supervisor-check",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const actor = c.get("authUser");
    const transferId = c.req.param("id");
    const body = await c.req.json().catch(() => ({}));
    const parsed = supervisorCheckSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const transfer = await db.query.groupTransferRequests.findFirst({
      where: eq(schema.groupTransferRequests.id, transferId),
    });
    if (!transfer) {
      return c.json(
        { error: "NOT_FOUND", message: "Transfer request not found." },
        404,
      );
    }

    if (transfer.status !== "pending") {
      return c.json(
        {
          error: "TRANSFER_ALREADY_FINALIZED",
          message: `Transfer request is already ${transfer.status}.`,
        },
        409,
      );
    }

    if (parsed.data.decision === "reject") {
      await db.batch([
        db
          .update(schema.groupTransferRequests)
          .set({ status: "rejected" })
          .where(eq(schema.groupTransferRequests.id, transferId)),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "supervisor_reject_transfer",
          detailsJson: {
            transferId,
            studentId: transfer.studentId,
            currentGroupId: transfer.currentGroupId,
            targetGroupId: transfer.targetGroupId,
          },
        }),
      ]);

      return c.json({
        ok: true,
        message: "Transfer request rejected by supervisor.",
        transfer_id: transferId,
        status: "rejected",
      });
    }

    const targetGroup = await db.query.groups.findFirst({
      where: eq(schema.groups.id, transfer.targetGroupId),
    });
    if (!targetGroup || targetGroup.status !== "active") {
      return c.json(
        {
          error: "TARGET_GROUP_UNAVAILABLE",
          message: "Target group is not active.",
        },
        409,
      );
    }

    const [{ activeCount }] = await db
      .select({ activeCount: count(schema.enrollments.id) })
      .from(schema.enrollments)
      .where(
        and(
          eq(schema.enrollments.groupId, targetGroup.id),
          eq(schema.enrollments.status, "active"),
        ),
      );

    if (activeCount >= targetGroup.maxStudents) {
      return c.json(
        {
          error: "TARGET_GROUP_FULL",
          message: "Target group does not have available capacity.",
        },
        409,
      );
    }

    await db.batch([
      db
        .update(schema.groupTransferRequests)
        .set({ supervisorChecked: true })
        .where(eq(schema.groupTransferRequests.id, transferId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "supervisor_check_transfer",
        detailsJson: {
          transferId,
          targetGroupId: targetGroup.id,
          activeCount,
          maxStudents: targetGroup.maxStudents,
        },
      }),
    ]);

    return c.json({
      ok: true,
      message: "Target group capacity verified.",
      transfer_id: transferId,
      supervisor_checked: true,
      available_spots: targetGroup.maxStudents - activeCount,
    });
  },
);

/**
 * Admin gives final approval (`admin_approved = true`),
 * automatically moving the student's enrollment to `target_group_id`.
 */
transferRoutes.post(
  "/:id/admin-decision",
  requireRole("admin"),
  async (c) => {
    const actor = c.get("authUser");
    const transferId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = adminDecisionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const transfer = await db.query.groupTransferRequests.findFirst({
      where: eq(schema.groupTransferRequests.id, transferId),
    });
    if (!transfer) {
      return c.json(
        { error: "NOT_FOUND", message: "Transfer request not found." },
        404,
      );
    }

    if (transfer.status !== "pending") {
      return c.json(
        {
          error: "TRANSFER_ALREADY_FINALIZED",
          message: `Transfer request is already ${transfer.status}.`,
        },
        409,
      );
    }

    if (parsed.data.decision === "reject") {
      await db.batch([
        db
          .update(schema.groupTransferRequests)
          .set({ status: "rejected" })
          .where(eq(schema.groupTransferRequests.id, transferId)),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "admin_reject_transfer",
          detailsJson: {
            transferId,
            studentId: transfer.studentId,
            currentGroupId: transfer.currentGroupId,
            targetGroupId: transfer.targetGroupId,
          },
        }),
      ]);

      return c.json({
        ok: true,
        message: "Transfer request rejected.",
        transfer_id: transferId,
        status: "rejected",
      });
    }

    if (!transfer.supervisorChecked) {
      return c.json(
        {
          error: "SUPERVISOR_CHECK_REQUIRED",
          message:
            "Supervisor capacity check must be completed before admin approval.",
        },
        409,
      );
    }

    const currentEnrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, transfer.studentId),
        eq(schema.enrollments.groupId, transfer.currentGroupId),
        eq(schema.enrollments.status, "active"),
      ),
    });
    if (!currentEnrollment) {
      return c.json(
        {
          error: "ENROLLMENT_NOT_FOUND",
          message: "Student no longer has an active enrollment in current group.",
        },
        409,
      );
    }

    const targetGroup = await db.query.groups.findFirst({
      where: eq(schema.groups.id, transfer.targetGroupId),
    });
    if (!targetGroup || targetGroup.status !== "active") {
      return c.json(
        {
          error: "TARGET_GROUP_UNAVAILABLE",
          message: "Target group is not active.",
        },
        409,
      );
    }

    const [{ activeCount }] = await db
      .select({ activeCount: count(schema.enrollments.id) })
      .from(schema.enrollments)
      .where(
        and(
          eq(schema.enrollments.groupId, targetGroup.id),
          eq(schema.enrollments.status, "active"),
        ),
      );
    if (activeCount >= targetGroup.maxStudents) {
      return c.json(
        {
          error: "TARGET_GROUP_FULL",
          message: "Target group has reached capacity.",
        },
        409,
      );
    }

    await db.batch([
      db
        .update(schema.groupTransferRequests)
        .set({
          adminApproved: true,
          status: "approved",
        })
        .where(eq(schema.groupTransferRequests.id, transferId)),
      db
        .update(schema.enrollments)
        .set({
          groupId: transfer.targetGroupId,
          whatsappLinkViewed: false,
        })
        .where(eq(schema.enrollments.id, currentEnrollment.id)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "admin_approve_transfer",
        detailsJson: {
          transferId,
          enrollmentId: currentEnrollment.id,
          studentId: transfer.studentId,
          fromGroupId: transfer.currentGroupId,
          toGroupId: transfer.targetGroupId,
        },
      }),
    ]);

    return c.json({
      ok: true,
      message: "Transfer approved and student enrollment moved.",
      transfer_id: transferId,
      admin_approved: true,
      status: "approved",
      enrollment_id: currentEnrollment.id,
      new_group_id: transfer.targetGroupId,
    });
  },
);
