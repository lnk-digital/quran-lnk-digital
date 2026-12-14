import { and, count, eq, lt, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import {
  calculateDiscountedAmount,
  validateCouponByCode,
} from "@/lib/coupons";
import { requireAuth } from "@/middleware/auth";
import { requireRole } from "@/middleware/rbac";
import { resolveStudentCategory } from "@/routes/groups";
import type { AppEnv } from "@/types/app";

const validateCouponSchema = z.object({
  code: z.string().trim().min(1).max(64),
  group_id: z.string().trim().min(1).optional(),
});

const activateScholarshipSchema = z.object({
  code: z.string().trim().min(1).max(64),
  group_id: z.string().trim().min(1),
});

export const couponRoutes = new Hono<AppEnv>();

couponRoutes.use("*", requireAuth);

/**
 * Validate a discount or free_scholarship coupon.
 * Optionally calculates discounted pricing for a given `group_id`.
 */
couponRoutes.post("/validate", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = validateCouponSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const result = await validateCouponByCode(db, parsed.data.code);
  if (!result.ok) {
    return c.json({ error: result.error, message: result.message }, result.status);
  }

  const { coupon } = result;
  let pricing:
    | {
        original_amount: number;
        discount_amount: number;
        final_amount: number;
      }
    | undefined;

  if (parsed.data.group_id) {
    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, parsed.data.group_id),
      columns: { id: true, price: true },
    });
    if (!group) {
      return c.json({ error: "NOT_FOUND", message: "Group not found." }, 404);
    }
    const calc = calculateDiscountedAmount(group.price, coupon);
    pricing = {
      original_amount: calc.originalAmount,
      discount_amount: calc.discountAmount,
      final_amount: calc.finalAmount,
    };
  }

  return c.json({
    valid: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      discount_type: coupon.discountType,
      value: coupon.value,
      remaining_uses: Math.max(0, coupon.maxUses - coupon.usedCount),
      expires_at: coupon.expiresAt,
    },
    ...(pricing ? { pricing } : {}),
  });
});

/**
 * Activate a `free_scholarship` coupon to enroll the authenticated student
 * directly into an eligible active group without manual payment.
 */
couponRoutes.post(
  "/activate-scholarship",
  requireRole("student"),
  async (c) => {
    const student = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = activateScholarshipSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const couponResult = await validateCouponByCode(db, parsed.data.code);
    if (!couponResult.ok) {
      return c.json(
        { error: couponResult.error, message: couponResult.message },
        couponResult.status,
      );
    }

    const { coupon } = couponResult;
    if (coupon.discountType !== "free_scholarship") {
      return c.json(
        {
          error: "INVALID_COUPON_TYPE",
          message: "This endpoint only activates free_scholarship coupons.",
        },
        400,
      );
    }

    const group = await db.query.groups.findFirst({
      where: eq(schema.groups.id, parsed.data.group_id),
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

    const updatedCoupon = await db
      .update(schema.coupons)
      .set({ usedCount: sql`${schema.coupons.usedCount} + 1` })
      .where(
        and(
          eq(schema.coupons.id, coupon.id),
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

    const enrollmentId = crypto.randomUUID();
    const startDate = new Date().toISOString();

    await db.batch([
      db.insert(schema.enrollments).values({
        id: enrollmentId,
        studentId: student.id,
        groupId: group.id,
        startDate,
        status: "active",
        whatsappLinkViewed: false,
        progressPercentage: 0,
      }),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: student.id,
        action: "activate_free_scholarship",
        detailsJson: {
          couponId: coupon.id,
          couponCode: coupon.code,
          groupId: group.id,
          enrollmentId,
        },
      }),
    ]);

    return c.json(
      {
        ok: true,
        message: "Free scholarship activated and enrollment created.",
        enrollment: {
          id: enrollmentId,
          student_id: student.id,
          group_id: group.id,
          start_date: startDate,
          status: "active",
        },
      },
      201,
    );
  },
);
