import { eq } from "drizzle-orm";
import type { Database } from "@/db";
import { schema } from "@/db";

export interface ValidatedCoupon {
  id: string;
  code: string;
  discountType: "discount" | "free_scholarship";
  value: number;
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
}

export type CouponValidationResult =
  | { ok: true; coupon: ValidatedCoupon }
  | { ok: false; error: string; message: string; status: 400 | 404 | 409 };

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function validateCouponByCode(
  db: Database,
  rawCode: string,
): Promise<CouponValidationResult> {
  const code = normalizeCouponCode(rawCode);
  if (!code) {
    return {
      ok: false,
      error: "INVALID_COUPON",
      message: "Coupon code is required.",
      status: 400,
    };
  }

  const coupon = await db.query.coupons.findFirst({
    where: eq(schema.coupons.code, code),
  });

  if (!coupon) {
    return {
      ok: false,
      error: "COUPON_NOT_FOUND",
      message: "Coupon code does not exist.",
      status: 404,
    };
  }

  if (coupon.expiresAt) {
    const expiryMs = new Date(coupon.expiresAt).getTime();
    if (!Number.isNaN(expiryMs) && expiryMs <= Date.now()) {
      return {
        ok: false,
        error: "COUPON_EXPIRED",
        message: "This coupon has expired.",
        status: 400,
      };
    }
  }

  if (coupon.usedCount >= coupon.maxUses) {
    return {
      ok: false,
      error: "COUPON_EXHAUSTED",
      message: "This coupon has reached its maximum usage limit.",
      status: 409,
    };
  }

  return {
    ok: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      discountType: coupon.discountType,
      value: coupon.value,
      maxUses: coupon.maxUses,
      usedCount: coupon.usedCount,
      expiresAt: coupon.expiresAt,
    },
  };
}

export function calculateDiscountedAmount(
  originalPrice: number,
  coupon: Pick<ValidatedCoupon, "discountType" | "value">,
): {
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
} {
  const safePrice = Math.max(0, originalPrice);
  if (coupon.discountType === "free_scholarship") {
    return {
      originalAmount: safePrice,
      discountAmount: safePrice,
      finalAmount: 0,
    };
  }

  const discountAmount = Math.min(safePrice, Math.max(0, coupon.value));
  return {
    originalAmount: safePrice,
    discountAmount,
    finalAmount: Math.max(0, safePrice - discountAmount),
  };
}
