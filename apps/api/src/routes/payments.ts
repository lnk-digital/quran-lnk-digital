import { and, count, desc, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import {
  calculateDiscountedAmount,
  validateCouponByCode,
} from "@/lib/coupons";
import { requireAuth } from "@/middleware/auth";
import { requireRole } from "@/middleware/rbac";
import { resolveStudentCategory } from "@/routes/groups";
import { createR2Service } from "@/services/r2";
import type { AppEnv } from "@/types/app";

const uploadUrlSchema = z.object({
  file_extension: z
    .enum(["jpg", "jpeg", "png", "webp", "pdf"])
    .default("jpg"),
});

const submitPaymentSchema = z.object({
  group_id: z.string().trim().min(1),
  payment_method: z.enum(["vodafone_cash", "instapay"]),
  sender_phone: z.string().trim().min(6).max(30),
  receipt_r2_key: z.string().trim().min(1).max(500),
  coupon_code: z.string().trim().min(1).max(64).optional(),
});

export const paymentRoutes = new Hono<AppEnv>();

paymentRoutes.use("*", requireAuth);
paymentRoutes.use("*", requireRole("student"));

/**
 * Generate a time-limited R2 Presigned PUT URL for uploading a payment receipt screenshot.
 */
paymentRoutes.post("/upload-url", async (c) => {
  const student = c.get("authUser");
  const body = await c.req.json().catch(() => ({}));
  const parsed = uploadUrlSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const r2 = createR2Service(c.env);
  const key = r2.buildReceiptKey(student.id, parsed.data.file_extension);
  const presigned = await r2.createPresignedPutUrl({ key });

  return c.json({
    ok: true,
    upload_url: presigned.url,
    receipt_r2_key: presigned.key,
    method: presigned.method,
    expires_in_seconds: presigned.expiresInSeconds,
    expires_at: presigned.expiresAt,
  });
});

/**
 * Submit a manual payment record (`vodafone_cash` or `instapay`).
 * Status is initialized to `pending` ("جاري التحقق من الدفع").
 */
paymentRoutes.post("/", async (c) => {
  const student = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = submitPaymentSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const expectedPrefix = `${platformConfig.storage.prefixes.receipts}/${student.id}/`;
  if (!data.receipt_r2_key.startsWith(expectedPrefix)) {
    return c.json(
      {
        error: "INVALID_RECEIPT_KEY",
        message: "Receipt key does not belong to the authenticated student.",
      },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const group = await db.query.groups.findFirst({
    where: eq(schema.groups.id, data.group_id),
  });

  if (!group) {
    return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
  }

  if (group.status !== "active") {
    return c.json(
      { error: "GROUP_UNAVAILABLE", message: "This group is not active." },
      409,
    );
  }

  const expectedCategory = resolveStudentCategory(
    student.gender,
    student.ageGroup,
  );
  if (group.category !== expectedCategory) {
    return c.json(
      {
        error: "CATEGORY_MISMATCH",
        message: "You are not eligible to enroll in this group's category.",
      },
      403,
    );
  }

  const existingEnrollment = await db.query.enrollments.findFirst({
    where: and(
      eq(schema.enrollments.studentId, student.id),
      eq(schema.enrollments.groupId, group.id),
      eq(schema.enrollments.status, "active"),
    ),
    columns: { id: true },
  });
  if (existingEnrollment) {
    return c.json(
      {
        error: "ALREADY_ENROLLED",
        message: "You are already actively enrolled in this group.",
      },
      409,
    );
  }

  const existingPending = await db.query.payments.findFirst({
    where: and(
      eq(schema.payments.studentId, student.id),
      eq(schema.payments.groupId, group.id),
      eq(schema.payments.status, "pending"),
    ),
    columns: { id: true },
  });
  if (existingPending) {
    return c.json(
      {
        error: "PENDING_PAYMENT_EXISTS",
        message: "You already have a pending payment for this group.",
      },
      409,
    );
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
  if (activeCount >= group.maxStudents) {
    return c.json(
      { error: "GROUP_FULL", message: "This group has reached capacity." },
      409,
    );
  }

  let finalAmount = Math.max(0, group.price);
  let couponId: string | null = null;

  if (data.coupon_code) {
    const couponResult = await validateCouponByCode(db, data.coupon_code);
    if (!couponResult.ok) {
      return c.json(
        { error: couponResult.error, message: couponResult.message },
        couponResult.status,
      );
    }

    const updatedCoupon = await db
      .update(schema.coupons)
      .set({ usedCount: sql`${schema.coupons.usedCount} + 1` })
      .where(
        and(
          eq(schema.coupons.id, couponResult.coupon.id),
          lt(schema.coupons.usedCount, schema.coupons.maxUses),
        ),
      )
      .returning({ id: schema.coupons.id });

    if (updatedCoupon.length === 0) {
      return c.json(
        {
          error: "COUPON_EXHAUSTED",
          message: "This coupon has reached its maximum usage limit.",
        },
        409,
      );
    }

    couponId = couponResult.coupon.id;
    finalAmount = calculateDiscountedAmount(
      group.price,
      couponResult.coupon,
    ).finalAmount;
  }

  const paymentId = crypto.randomUUID();
  await db.insert(schema.payments).values({
    id: paymentId,
    studentId: student.id,
    groupId: group.id,
    amount: finalAmount,
    couponId,
    paymentMethod: data.payment_method,
    senderPhone: data.sender_phone,
    receiptR2Key: data.receipt_r2_key,
    status: "pending",
  });

  return c.json(
    {
      ok: true,
      message: "جاري التحقق من الدفع",
      payment: {
        id: paymentId,
        student_id: student.id,
        group_id: group.id,
        amount: finalAmount,
        coupon_id: couponId,
        payment_method: data.payment_method,
        sender_phone: data.sender_phone,
        receipt_r2_key: data.receipt_r2_key,
        status: "pending",
        status_label: "جاري التحقق من الدفع",
      },
    },
    201,
  );
});

/**
 * List the authenticated student's own payments.
 */
paymentRoutes.get("/me", async (c) => {
  const student = c.get("authUser");
  const db = createDb(c.env.DB);

  const rows = await db.query.payments.findMany({
    where: eq(schema.payments.studentId, student.id),
    orderBy: [desc(schema.payments.createdAt)],
  });

  return c.json({
    payments: rows.map((p) => ({
      id: p.id,
      group_id: p.groupId,
      amount: p.amount,
      coupon_id: p.couponId,
      payment_method: p.paymentMethod,
      sender_phone: p.senderPhone,
      receipt_r2_key: p.receiptR2Key,
      status: p.status,
      rejection_reason: p.rejectionReason,
      created_at: p.createdAt,
    })),
  });
});
