import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import {
  createPasswordHashFingerprint,
  signAuthToken,
  signPasswordResetToken,
  verifyPasswordResetToken,
} from "@/lib/jwt";
import { hashPassword, verifyPassword } from "@/lib/password";
import { requireAuth } from "@/middleware/auth";
import { createEmailService } from "@/services/email";
import type { AppEnv } from "@/types/app";

const studentRegisterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(6).max(30),
  whatsapp: z.string().trim().min(6).max(30),
  gender: z.enum(["male", "female"]),
  age_group: z.enum(["adult", "child"]),
});

const teacherRegisterSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(6).max(30),
  whatsapp: z.string().trim().min(6).max(30).optional(),
  gender: z.enum(["male", "female"]),
  job: z.string().trim().min(2).max(200),
  memorization_details: z.string().trim().min(2).max(2000),
  bio: z.string().trim().min(2).max(2000),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  device_id: z.string().trim().min(1).max(255).optional(),
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(1),
  new_password: z.string().min(8).max(128),
});

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export const authRoutes = new Hono<AppEnv>();

authRoutes.post("/register/student", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = studentRegisterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const email = normalizeEmail(data.email);
  const db = createDb(c.env.DB);

  const existing = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
    columns: { id: true },
  });
  if (existing) {
    return c.json(
      { error: "EMAIL_EXISTS", message: "Email is already registered." },
      409,
    );
  }

  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(data.password);

  await db.insert(schema.users).values({
    id: userId,
    name: data.name,
    email,
    passwordHash,
    phone: data.phone,
    whatsapp: data.whatsapp,
    role: "student",
    gender: data.gender,
    ageGroup: data.age_group,
    status: "active",
    deviceId: null,
  });

  return c.json(
    {
      ok: true,
      user: {
        id: userId,
        name: data.name,
        email,
        phone: data.phone,
        whatsapp: data.whatsapp,
        role: "student",
        gender: data.gender,
        age_group: data.age_group,
        status: "active",
      },
    },
    201,
  );
});

authRoutes.post("/register/teacher", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = teacherRegisterSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const email = normalizeEmail(data.email);
  const db = createDb(c.env.DB);

  const existing = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
    columns: { id: true },
  });
  if (existing) {
    return c.json(
      { error: "EMAIL_EXISTS", message: "Email is already registered." },
      409,
    );
  }

  const userId = crypto.randomUUID();
  const profileId = crypto.randomUUID();
  const passwordHash = await hashPassword(data.password);

  await db.batch([
    db.insert(schema.users).values({
      id: userId,
      name: data.name,
      email,
      passwordHash,
      phone: data.phone,
      whatsapp: data.whatsapp ?? null,
      role: "teacher",
      gender: data.gender,
      ageGroup: "adult",
      status: "pending",
      deviceId: null,
    }),
    db.insert(schema.teacherProfiles).values({
      id: profileId,
      userId,
      job: data.job,
      memorizationDetails: data.memorization_details,
      bio: data.bio,
    }),
  ]);

  return c.json(
    {
      ok: true,
      message: "Teacher registration submitted and is pending admin approval.",
      user: {
        id: userId,
        name: data.name,
        email,
        role: "teacher",
        gender: data.gender,
        status: "pending",
      },
    },
    201,
  );
});

authRoutes.post("/login", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const db = createDb(c.env.DB);

  const user = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
  });

  if (!user) {
    return c.json(
      { error: "INVALID_CREDENTIALS", message: "Invalid email or password." },
      401,
    );
  }

  const validPassword = await verifyPassword(
    parsed.data.password,
    user.passwordHash,
  );
  if (!validPassword) {
    return c.json(
      { error: "INVALID_CREDENTIALS", message: "Invalid email or password." },
      401,
    );
  }

  if (user.status !== "active") {
    return c.json(
      {
        error: "ACCOUNT_INACTIVE",
        message:
          user.status === "pending"
            ? "Account is pending admin approval."
            : "Account is suspended.",
      },
      403,
    );
  }

  let effectiveDeviceId = user.deviceId;

  if (user.role === "student") {
    const incomingDeviceId =
      parsed.data.device_id ??
      c.req.header("x-device-id")?.trim() ??
      c.req.header("device_id")?.trim() ??
      c.req.header("device-id")?.trim();

    if (!incomingDeviceId) {
      return c.json(
        {
          error: "DEVICE_ID_REQUIRED",
          message: "device_id is required for student login.",
        },
        400,
      );
    }

    if (!user.deviceId) {
      await db
        .update(schema.users)
        .set({ deviceId: incomingDeviceId })
        .where(eq(schema.users.id, user.id));
      effectiveDeviceId = incomingDeviceId;
    } else if (user.deviceId !== incomingDeviceId) {
      return c.json(
        {
          error: "DEVICE_LOCKED",
          message:
            "Account is locked to another device. Contact support to unbind your device.",
        },
        403,
      );
    }
  }

  const token = await signAuthToken(user.id, user.role, c.env.JWT_SECRET);

  let supervisorPermissions: {
    can_manage_payments: boolean;
    can_manage_students: boolean;
    can_reset_devices: boolean;
    can_manage_tickets: boolean;
    can_manage_content: boolean;
  } | null = null;

  if (user.role === "supervisor") {
    const perms = await db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, user.id),
    });
    supervisorPermissions = {
      can_manage_payments: Boolean(perms?.canManagePayments),
      can_manage_students: Boolean(perms?.canManageStudents),
      can_reset_devices: Boolean(perms?.canResetDevices),
      can_manage_tickets: Boolean(perms?.canManageTickets),
      can_manage_content: Boolean(perms?.canManageContent),
    };
  }

  return c.json({
    ok: true,
    token,
    expires_in: platformConfig.auth.tokenExpiresInSeconds,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      whatsapp: user.whatsapp,
      role: user.role,
      gender: user.gender,
      age_group: user.ageGroup,
      status: user.status,
      device_id: effectiveDeviceId,
      ...(supervisorPermissions
        ? { supervisor_permissions: supervisorPermissions }
        : {}),
    },
  });
});

authRoutes.post("/forgot-password", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = forgotPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const email = normalizeEmail(parsed.data.email);
  const db = createDb(c.env.DB);
  const user = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
    columns: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      status: true,
    },
  });

  if (user && user.status !== "suspended") {
    const resetToken = await signPasswordResetToken(
      user.id,
      user.passwordHash,
      c.env.JWT_SECRET,
    );
    const emailService = createEmailService(c.env);
    const result = await emailService.sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      resetToken,
    });
    if (!result.ok) {
      console.error("Failed to send password reset email:", result.error);
    }
  }

  return c.json({
    ok: true,
    message:
      "If an account with that email exists, a password reset email has been sent.",
  });
});

authRoutes.post("/reset-password", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = resetPasswordSchema.safeParse(body);
  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const payload = await verifyPasswordResetToken(
    parsed.data.token,
    c.env.JWT_SECRET,
  );
  if (!payload) {
    return c.json(
      {
        error: "INVALID_RESET_TOKEN",
        message: "Password reset token is invalid or has expired.",
      },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.sub),
    columns: {
      id: true,
      passwordHash: true,
      status: true,
    },
  });

  if (!user || user.status === "suspended") {
    return c.json(
      {
        error: "INVALID_RESET_TOKEN",
        message: "Password reset token is invalid.",
      },
      400,
    );
  }

  const currentFingerprint = await createPasswordHashFingerprint(
    user.passwordHash,
  );
  if (currentFingerprint !== payload.phf) {
    return c.json(
      {
        error: "INVALID_RESET_TOKEN",
        message: "Password reset token has already been used.",
      },
      400,
    );
  }

  const newPasswordHash = await hashPassword(parsed.data.new_password);
  await db
    .update(schema.users)
    .set({ passwordHash: newPasswordHash })
    .where(eq(schema.users.id, user.id));

  return c.json({
    ok: true,
    message: "Password has been reset successfully.",
  });
});

authRoutes.get("/me", requireAuth, async (c) => {
  const user = c.get("authUser");
  let supervisorPermissions: {
    can_manage_payments: boolean;
    can_manage_students: boolean;
    can_reset_devices: boolean;
    can_manage_tickets: boolean;
    can_manage_content: boolean;
  } | null = null;

  if (user.role === "supervisor") {
    const db = createDb(c.env.DB);
    const perms = await db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, user.id),
    });
    supervisorPermissions = {
      can_manage_payments: Boolean(perms?.canManagePayments),
      can_manage_students: Boolean(perms?.canManageStudents),
      can_reset_devices: Boolean(perms?.canResetDevices),
      can_manage_tickets: Boolean(perms?.canManageTickets),
      can_manage_content: Boolean(perms?.canManageContent),
    };
  }

  return c.json({
    ok: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      whatsapp: user.whatsapp,
      role: user.role,
      gender: user.gender,
      age_group: user.ageGroup,
      status: user.status,
      device_id: user.deviceId,
      ...(supervisorPermissions
        ? { supervisor_permissions: supervisorPermissions }
        : {}),
    },
  });
});
