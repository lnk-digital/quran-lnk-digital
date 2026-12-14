import { sign, verify } from "hono/jwt";
import { platformConfig } from "@config/platform.config";

export type UserRole = "student" | "teacher" | "supervisor" | "admin";

export interface AuthJwtPayload {
  sub: string;
  role: UserRole;
  purpose: "auth";
  iat: number;
  exp: number;
  [key: string]: unknown;
}

export interface PasswordResetJwtPayload {
  sub: string;
  purpose: "password_reset";
  /** Fingerprint of current passwordHash so tokens are invalidated once used. */
  phf: string;
  iat: number;
  exp: number;
  [key: string]: unknown;
}

export interface PlayerLaunchJwtPayload {
  userId: string;
  lectureId: string;
  watermarkText: string;
  jti: string;
  purpose: "player_launch";
  iat: number;
  exp: number;
  [key: string]: unknown;
}

const PASSWORD_RESET_TTL_SECONDS = 60 * 30; // 30 minutes
const PLAYER_LAUNCH_TTL_SECONDS = 60; // 60 seconds

export async function signAuthToken(
  userId: string,
  role: UserRole,
  jwtSecret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: AuthJwtPayload = {
    sub: userId,
    role,
    purpose: "auth",
    iat: now,
    exp: now + platformConfig.auth.tokenExpiresInSeconds,
  };

  return sign(payload, jwtSecret, platformConfig.auth.jwtAlgorithm);
}

export async function verifyAuthToken(
  token: string,
  jwtSecret: string,
): Promise<AuthJwtPayload | null> {
  try {
    const decoded = await verify(
      token,
      jwtSecret,
      platformConfig.auth.jwtAlgorithm,
    );
    if (
      typeof decoded.sub !== "string" ||
      typeof decoded.role !== "string" ||
      decoded.purpose !== "auth"
    ) {
      return null;
    }
    return decoded as AuthJwtPayload;
  } catch {
    return null;
  }
}

export async function createPasswordHashFingerprint(
  passwordHash: string,
): Promise<string> {
  const data = new TextEncoder().encode(passwordHash);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function signPasswordResetToken(
  userId: string,
  passwordHash: string,
  jwtSecret: string,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const phf = await createPasswordHashFingerprint(passwordHash);
  const payload: PasswordResetJwtPayload = {
    sub: userId,
    purpose: "password_reset",
    phf,
    iat: now,
    exp: now + PASSWORD_RESET_TTL_SECONDS,
  };

  return sign(payload, jwtSecret, platformConfig.auth.jwtAlgorithm);
}

export async function verifyPasswordResetToken(
  token: string,
  jwtSecret: string,
): Promise<PasswordResetJwtPayload | null> {
  try {
    const decoded = await verify(
      token,
      jwtSecret,
      platformConfig.auth.jwtAlgorithm,
    );
    if (
      typeof decoded.sub !== "string" ||
      typeof decoded.phf !== "string" ||
      decoded.purpose !== "password_reset"
    ) {
      return null;
    }
    return decoded as PasswordResetJwtPayload;
  } catch {
    return null;
  }
}

export async function signPlayerLaunchToken(
  input: {
    userId: string;
    lectureId: string;
    watermarkText: string;
    jti: string;
  },
  jwtSecret: string,
): Promise<{ token: string; expiresInSeconds: number; expiresAt: string }> {
  const now = Math.floor(Date.now() / 1000);
  const exp = now + PLAYER_LAUNCH_TTL_SECONDS;
  const payload: PlayerLaunchJwtPayload = {
    userId: input.userId,
    lectureId: input.lectureId,
    watermarkText: input.watermarkText,
    jti: input.jti,
    purpose: "player_launch",
    iat: now,
    exp,
  };

  const token = await sign(payload, jwtSecret, platformConfig.auth.jwtAlgorithm);
  return {
    token,
    expiresInSeconds: PLAYER_LAUNCH_TTL_SECONDS,
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

export async function verifyPlayerLaunchToken(
  token: string,
  jwtSecret: string,
): Promise<PlayerLaunchJwtPayload | null> {
  try {
    const decoded = await verify(
      token,
      jwtSecret,
      platformConfig.auth.jwtAlgorithm,
    );
    if (
      decoded.purpose !== "player_launch" ||
      typeof decoded.userId !== "string" ||
      typeof decoded.lectureId !== "string" ||
      typeof decoded.watermarkText !== "string" ||
      typeof decoded.jti !== "string"
    ) {
      return null;
    }
    return decoded as PlayerLaunchJwtPayload;
  } catch {
    return null;
  }
}
