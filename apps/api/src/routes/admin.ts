import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { normalizeCouponCode } from "@/lib/coupons";
import { requireAuth } from "@/middleware/auth";
import { requireRole, requireSupervisorPermission } from "@/middleware/rbac";
import { adminFinanceRoutes } from "@/routes/admin-finance";
import { adminSystemRoutes } from "@/routes/admin-system";
import { adminUsersRoutes } from "@/routes/admin-users";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const createCouponSchema = z.object({
  code: z.string().trim().min(2).max(64),
  discount_type: z.enum(["discount", "free_scholarship"]),
  value: z.number().min(0).default(0),
  max_uses: z.number().int().min(1).default(1),
  expires_at: z.string().datetime().optional().nullable(),
});

const updateCouponSchema = z
  .object({
    discount_type: z.enum(["discount", "free_scholarship"]).optional(),
    value: z.number().min(0).optional(),
    max_uses: z.number().int().min(1).optional(),
    expires_at: z.string().datetime().optional().nullable(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

const paymentStatusFilterSchema = z.enum(["pending", "approved", "rejected"]);

const reviewPaymentSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
  }),
  z.object({
    decision: z.literal("reject"),
    rejection_reason: z.string().trim().min(2).max(500),
  }),
]);

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireAuth);

adminRoutes.route("/", adminUsersRoutes);
adminRoutes.route("/", adminFinanceRoutes);
adminRoutes.route("/", adminSystemRoutes);

/**
 * Unbinds a user's locked device_id ("فك ارتباط الجهاز").
 * Accessible to Admin or a Supervisor with `can_reset_devices`.
 */
adminRoutes.post(
  "/users/:id/reset-device",
  requireSupervisorPermission("can_reset_devices"),
  async (c) => {
    const targetUserId = c.req.param("id");
    const actor = c.get("authUser");
    const db = createDb(c.env.DB);

    const targetUser = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
      columns: { id: true, deviceId: true },
    });

    if (!targetUser) {
      return c.json(
        { error: "NOT_FOUND", message: "User not found." },
        404,
      );
    }

    await db.batch([
      db
        .update(schema.users)
        .set({ deviceId: null })
        .where(eq(schema.users.id, targetUserId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "reset_device",
        detailsJson: {
          targetUserId,
          previousDeviceId: targetUser.deviceId,
        },
      }),
    ]);

    return c.json({
      ok: true,
      message: "Device unbound successfully.",
      user_id: targetUserId,
    });
  },
);

// ============================================================================
// Admin Coupons CRUD (/api/admin/coupons)
// ============================================================================

adminRoutes.get("/coupons", requireRole("admin"), async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.query.coupons.findMany();

  return c.json({
    coupons: rows.map((cp) => ({
      id: cp.id,
      code: cp.code,
      discount_type: cp.discountType,
      value: cp.value,
      max_uses: cp.maxUses,
      used_count: cp.usedCount,
      expires_at: cp.expiresAt,
    })),
  });
});

adminRoutes.post("/coupons", requireRole("admin"), async (c) => {
  const actor = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = createCouponSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const code = normalizeCouponCode(data.code);
  const db = createDb(c.env.DB);

  const existing = await db.query.coupons.findFirst({
    where: eq(schema.coupons.code, code),
    columns: { id: true },
  });
  if (existing) {
    return c.json(
      { error: "COUPON_EXISTS", message: "Coupon code already exists." },
      409,
    );
  }

  const couponId = crypto.randomUUID();
  const value = data.discount_type === "free_scholarship" ? 0 : data.value;

  await db.batch([
    db.insert(schema.coupons).values({
      id: couponId,
      code,
      discountType: data.discount_type,
      value,
      maxUses: data.max_uses,
      usedCount: 0,
      expiresAt: data.expires_at ?? null,
    }),
    db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "create_coupon",
      detailsJson: {
        couponId,
        code,
        discountType: data.discount_type,
        value,
        maxUses: data.max_uses,
      },
    }),
  ]);

  return c.json(
    {
      ok: true,
      coupon: {
        id: couponId,
        code,
        discount_type: data.discount_type,
        value,
        max_uses: data.max_uses,
        used_count: 0,
        expires_at: data.expires_at ?? null,
      },
    },
    201,
  );
});

adminRoutes.patch("/coupons/:id", requireRole("admin"), async (c) => {
  const couponId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = updateCouponSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const existing = await db.query.coupons.findFirst({
    where: eq(schema.coupons.id, couponId),
  });
  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Coupon not found." }, 404);
  }

  const data = parsed.data;
  await db
    .update(schema.coupons)
    .set({
      ...(data.discount_type !== undefined
        ? { discountType: data.discount_type }
        : {}),
      ...(data.value !== undefined ? { value: data.value } : {}),
      ...(data.max_uses !== undefined ? { maxUses: data.max_uses } : {}),
      ...(data.expires_at !== undefined
        ? { expiresAt: data.expires_at }
        : {}),
    })
    .where(eq(schema.coupons.id, couponId));

  const updated = await db.query.coupons.findFirst({
    where: eq(schema.coupons.id, couponId),
  });

  return c.json({
    ok: true,
    coupon: updated
      ? {
          id: updated.id,
          code: updated.code,
          discount_type: updated.discountType,
          value: updated.value,
          max_uses: updated.maxUses,
          used_count: updated.usedCount,
          expires_at: updated.expiresAt,
        }
      : null,
  });
});

adminRoutes.delete("/coupons/:id", requireRole("admin"), async (c) => {
  const actor = c.get("authUser");
  const couponId = c.req.param("id");
  const db = createDb(c.env.DB);

  const existing = await db.query.coupons.findFirst({
    where: eq(schema.coupons.id, couponId),
    columns: { id: true, code: true },
  });
  if (!existing) {
    return c.json({ error: "NOT_FOUND", message: "Coupon not found." }, 404);
  }

  await db.batch([
    db.delete(schema.coupons).where(eq(schema.coupons.id, couponId)),
    db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "delete_coupon",
      detailsJson: { couponId, code: existing.code },
    }),
  ]);

  return c.json({
    ok: true,
    message: "Coupon deleted successfully.",
    coupon_id: couponId,
  });
});

// ============================================================================
// Payment Review Workflow (/api/admin/payments)
// ============================================================================

adminRoutes.get(
  "/payments",
  requireSupervisorPermission("can_manage_payments"),
  async (c) => {
    const statusParam = c.req.query("status");
    let statusFilter: "pending" | "approved" | "rejected" | undefined;
    if (statusParam) {
      const parsedStatus = paymentStatusFilterSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid status filter." },
          400,
        );
      }
      statusFilter = parsedStatus.data;
    }

    const db = createDb(c.env.DB);
    const rows = await db.query.payments.findMany({
      where: statusFilter
        ? eq(schema.payments.status, statusFilter)
        : undefined,
      orderBy: [desc(schema.payments.createdAt)],
    });

    const r2 = createR2Service(c.env);
    const paymentsWithUrls = await Promise.all(
      rows.map(async (p) => {
        let receiptUrl: string | null = null;
        try {
          const signed = await r2.createPresignedGetUrl({
            key: p.receiptR2Key,
          });
          receiptUrl = signed.url;
        } catch {
          receiptUrl = null;
        }

        return {
          id: p.id,
          student_id: p.studentId,
          group_id: p.groupId,
          amount: p.amount,
          coupon_id: p.couponId,
          payment_method: p.paymentMethod,
          sender_phone: p.senderPhone,
          receipt_r2_key: p.receiptR2Key,
          receipt_url: receiptUrl,
          status: p.status,
          rejection_reason: p.rejectionReason,
          reviewed_by: p.reviewedBy,
          created_at: p.createdAt,
        };
      }),
    );

    return c.json({ payments: paymentsWithUrls });
  },
);

adminRoutes.post(
  "/payments/:id/review",
  requireSupervisorPermission("can_manage_payments"),
  async (c) => {
    const actor = c.get("authUser");
    const paymentId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = reviewPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const payment = await db.query.payments.findFirst({
      where: eq(schema.payments.id, paymentId),
    });

    if (!payment) {
      return c.json({ error: "NOT_FOUND", message: "Payment not found." }, 404);
    }

    if (payment.status !== "pending") {
      return c.json(
        {
          error: "PAYMENT_ALREADY_REVIEWED",
          message: `Payment has already been ${payment.status}.`,
        },
        409,
      );
    }

    const decision = parsed.data;

    if (decision.decision === "reject") {
      await db.batch([
        db
          .update(schema.payments)
          .set({
            status: "rejected",
            rejectionReason: decision.rejection_reason,
            reviewedBy: actor.id,
          })
          .where(eq(schema.payments.id, paymentId)),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "reject_payment",
          detailsJson: {
            paymentId,
            studentId: payment.studentId,
            groupId: payment.groupId,
            rejectionReason: decision.rejection_reason,
          },
        }),
      ]);

      return c.json({
        ok: true,
        message: "Payment rejected.",
        payment_id: paymentId,
        status: "rejected",
        rejection_reason: decision.rejection_reason,
      });
    }

    const existingEnrollment = await db.query.enrollments.findFirst({
      where: and(
        eq(schema.enrollments.studentId, payment.studentId),
        eq(schema.enrollments.groupId, payment.groupId),
      ),
    });

    const startDate = new Date().toISOString();
    const enrollmentId = existingEnrollment?.id ?? crypto.randomUUID();

    if (existingEnrollment) {
      await db.batch([
        db
          .update(schema.payments)
          .set({
            status: "approved",
            rejectionReason: null,
            reviewedBy: actor.id,
          })
          .where(eq(schema.payments.id, paymentId)),
        db
          .update(schema.enrollments)
          .set({
            status: "active",
            startDate,
            endDate: null,
          })
          .where(eq(schema.enrollments.id, existingEnrollment.id)),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "approve_payment",
          detailsJson: {
            paymentId,
            studentId: payment.studentId,
            groupId: payment.groupId,
            enrollmentId: existingEnrollment.id,
            reactivated: true,
          },
        }),
      ]);
    } else {
      await db.batch([
        db
          .update(schema.payments)
          .set({
            status: "approved",
            rejectionReason: null,
            reviewedBy: actor.id,
          })
          .where(eq(schema.payments.id, paymentId)),
        db.insert(schema.enrollments).values({
          id: enrollmentId,
          studentId: payment.studentId,
          groupId: payment.groupId,
          startDate,
          status: "active",
          whatsappLinkViewed: false,
          progressPercentage: 0,
        }),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "approve_payment",
          detailsJson: {
            paymentId,
            studentId: payment.studentId,
            groupId: payment.groupId,
            enrollmentId,
            reactivated: false,
          },
        }),
      ]);
    }

    return c.json({
      ok: true,
      message: "Payment approved and enrollment activated.",
      payment_id: paymentId,
      status: "approved",
      enrollment_id: enrollmentId,
    });
  },
);
