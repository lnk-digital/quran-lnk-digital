import { platformConfig, type PlatformEnvVars } from "@config/platform.config";

type R2Env = Pick<
  PlatformEnvVars,
  | "CF_ACCOUNT_ID"
  | "CF_R2_BUCKET_NAME"
  | "CF_R2_ACCESS_KEY_ID"
  | "CF_R2_SECRET_ACCESS_KEY"
  | "CF_R2_PUBLIC_URL"
>;

export interface PresignedUrlOptions {
  key: string;
  expiresInSeconds?: number;
  contentType?: string;
}

export interface PresignedUrlResult {
  url: string;
  key: string;
  method: "PUT" | "GET";
  expiresInSeconds: number;
  expiresAt: string;
  contentType?: string;
}

const DEFAULT_PUT_EXPIRES_SECONDS = 60 * 5; // 5 minutes
const DEFAULT_GET_EXPIRES_SECONDS = 60 * 15; // 15 minutes
const MAX_EXPIRES_SECONDS = 60 * 60 * 24 * 7; // 7 days (SigV4 max)
const R2_REGION = "auto";
const R2_SERVICE = "s3";

const textEncoder = new TextEncoder();

function encodeRfc3986(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function normalizeObjectKey(rawKey: string): string {
  const key = rawKey.trim().replace(/^\/+/, "");
  if (!key || key.includes("..") || key.includes("\\")) {
    throw new Error("Invalid R2 object key.");
  }
  return key;
}

function encodeObjectKeyPath(key: string): string {
  return key
    .split("/")
    .filter((segment) => segment.length > 0)
    .map(encodeRfc3986)
    .join("/");
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(data));
  return toHex(digest);
}

async function hmacSha256(
  key: ArrayBuffer | Uint8Array,
  data: string,
): Promise<ArrayBuffer> {
  const keyData =
    key instanceof Uint8Array
      ? (key.buffer.slice(
          key.byteOffset,
          key.byteOffset + key.byteLength,
        ) as ArrayBuffer)
      : key;

  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyData,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

  return crypto.subtle.sign("HMAC", cryptoKey, textEncoder.encode(data));
}

function formatAmzDates(now: Date): { amzDate: string; dateStamp: string } {
  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return {
    amzDate: iso,
    dateStamp: iso.slice(0, 8),
  };
}

function clampExpiry(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 1) {
    return 60;
  }
  return Math.min(Math.floor(seconds), MAX_EXPIRES_SECONDS);
}

/**
 * R2 Presigned URL service using AWS Signature V4 over Web Crypto API.
 * Credentials are sourced from `platform.config.ts` env bindings.
 */
export function createR2Service(env: R2Env) {
  const host = `${env.CF_ACCOUNT_ID}.r2.cloudflarestorage.com`;

  async function signUrl(
    method: "PUT" | "GET",
    options: PresignedUrlOptions,
    defaultExpiry: number,
  ): Promise<PresignedUrlResult> {
    const key = normalizeObjectKey(options.key);
    const expiresInSeconds = clampExpiry(
      options.expiresInSeconds ?? defaultExpiry,
    );
    const now = new Date();
    const { amzDate, dateStamp } = formatAmzDates(now);

    const credentialScope = `${dateStamp}/${R2_REGION}/${R2_SERVICE}/aws4_request`;
    const canonicalUri = `/${encodeRfc3986(env.CF_R2_BUCKET_NAME)}/${encodeObjectKeyPath(key)}`;
    const contentType =
      method === "PUT" ? options.contentType?.trim() || undefined : undefined;

    const signedHeadersList: Array<[string, string]> = contentType
      ? [
          ["content-type", contentType],
          ["host", host],
        ]
      : [["host", host]];

    const signedHeaders = signedHeadersList.map(([name]) => name).join(";");
    const canonicalHeaders = signedHeadersList
      .map(([name, value]) => `${name}:${value}\n`)
      .join("");

    const queryParams: Array<[string, string]> = [
      ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
      [
        "X-Amz-Credential",
        `${env.CF_R2_ACCESS_KEY_ID}/${credentialScope}`,
      ],
      ["X-Amz-Date", amzDate],
      ["X-Amz-Expires", String(expiresInSeconds)],
      ["X-Amz-SignedHeaders", signedHeaders],
    ];

    queryParams.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

    const canonicalQueryString = queryParams
      .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
      .join("&");

    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQueryString,
      canonicalHeaders,
      signedHeaders,
      "UNSIGNED-PAYLOAD",
    ].join("\n");

    const stringToSign = [
      "AWS4-HMAC-SHA256",
      amzDate,
      credentialScope,
      await sha256Hex(canonicalRequest),
    ].join("\n");

    const kSecret = textEncoder.encode(`AWS4${env.CF_R2_SECRET_ACCESS_KEY}`);
    const kDate = await hmacSha256(kSecret, dateStamp);
    const kRegion = await hmacSha256(kDate, R2_REGION);
    const kService = await hmacSha256(kRegion, R2_SERVICE);
    const kSigning = await hmacSha256(kService, "aws4_request");
    const signature = toHex(await hmacSha256(kSigning, stringToSign));

    const url = `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
    const expiresAt = new Date(
      now.getTime() + expiresInSeconds * 1000,
    ).toISOString();

    return {
      url,
      key,
      method,
      expiresInSeconds,
      expiresAt,
      ...(contentType ? { contentType } : {}),
    };
  }

  async function createPresignedPutUrl(
    options: PresignedUrlOptions,
  ): Promise<PresignedUrlResult> {
    return signUrl("PUT", options, DEFAULT_PUT_EXPIRES_SECONDS);
  }

  async function createPresignedGetUrl(
    options: PresignedUrlOptions,
  ): Promise<PresignedUrlResult> {
    return signUrl("GET", options, DEFAULT_GET_EXPIRES_SECONDS);
  }

  function buildReceiptKey(studentId: string, extension = "jpg"): string {
    const cleanExt =
      extension
        .trim()
        .toLowerCase()
        .replace(/^\.+/, "")
        .replace(/[^a-z0-9]/g, "") || "jpg";
    return `${platformConfig.storage.prefixes.receipts}/${studentId}/${crypto.randomUUID()}.${cleanExt}`;
  }

  return {
    createPresignedPutUrl,
    createPresignedGetUrl,
    buildReceiptKey,
  };
}
