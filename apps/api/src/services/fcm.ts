import type { PlatformEnvVars } from "@config/platform.config";

type FcmEnv = Pick<
  PlatformEnvVars,
  "FCM_PROJECT_ID" | "FCM_CLIENT_EMAIL" | "FCM_PRIVATE_KEY"
>;

export interface FcmSendOptions {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface FcmSendBatchOptions {
  tokens: string[];
  title: string;
  body: string;
  data?: Record<string, string>;
}

export interface FcmSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export interface FcmBatchResult {
  total: number;
  sent: number;
  failed: number;
  errors: Array<{ token: string; error: string }>;
}

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const TOKEN_REFRESH_BUFFER_SECONDS = 60;

const textEncoder = new TextEncoder();

// Module-level OAuth2 access token cache keyed by client email + project ID
const tokenCache = new Map<
  string,
  { accessToken: string; expiresAtMs: number }
>();

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes =
    typeof input === "string" ? textEncoder.encode(input) : input;
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const normalized = pem
    .replace(/\\n/g, "\n")
    .replace(/-----BEGIN PRIVATE KEY-----/g, "")
    .replace(/-----END PRIVATE KEY-----/g, "")
    .replace(/\s+/g, "");

  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function importServiceAccountKey(pemPrivateKey: string): Promise<CryptoKey> {
  const keyBuffer = pemToArrayBuffer(pemPrivateKey);
  return crypto.subtle.importKey(
    "pkcs8",
    keyBuffer,
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256",
    },
    false,
    ["sign"],
  );
}

async function createServiceAccountJwt(
  clientEmail: string,
  privateKey: string,
): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claimSet = base64UrlEncode(
    JSON.stringify({
      iss: clientEmail,
      scope: FCM_SCOPE,
      aud: GOOGLE_TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );

  const signingInput = `${header}.${claimSet}`;
  const cryptoKey = await importServiceAccountKey(privateKey);
  const signatureBuffer = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    textEncoder.encode(signingInput),
  );

  const signature = base64UrlEncode(new Uint8Array(signatureBuffer));
  return `${signingInput}.${signature}`;
}

async function getAccessToken(env: FcmEnv): Promise<string> {
  const cacheKey = `${env.FCM_PROJECT_ID}:${env.FCM_CLIENT_EMAIL}`;
  const cached = tokenCache.get(cacheKey);
  if (
    cached &&
    cached.expiresAtMs > Date.now() + TOKEN_REFRESH_BUFFER_SECONDS * 1000
  ) {
    return cached.accessToken;
  }

  const assertion = await createServiceAccountJwt(
    env.FCM_CLIENT_EMAIL,
    env.FCM_PRIVATE_KEY,
  );

  const body = new URLSearchParams({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
    assertion,
  });

  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Failed to obtain FCM OAuth2 token (${response.status}): ${errText}`,
    );
  }

  const json = (await response.json()) as {
    access_token: string;
    expires_in?: number;
  };

  const expiresInSeconds = json.expires_in ?? 3600;
  tokenCache.set(cacheKey, {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + expiresInSeconds * 1000,
  });

  return json.access_token;
}

/**
 * Firebase Cloud Messaging (FCM v1 HTTP API) service signed with Web Crypto API
 * for Cloudflare Workers compatibility.
 */
export function createFcmService(env: FcmEnv) {
  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(env.FCM_PROJECT_ID)}/messages:send`;

  async function sendWithToken(
    accessToken: string,
    options: FcmSendOptions,
  ): Promise<FcmSendResult> {
    const payload = {
      message: {
        token: options.token,
        notification: {
          title: options.title,
          body: options.body,
        },
        ...(options.data && Object.keys(options.data).length > 0
          ? { data: options.data }
          : {}),
      },
    };

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errText = await response.text();
        return {
          ok: false,
          error: `FCM error (${response.status}): ${errText}`,
        };
      }

      const result = (await response.json()) as { name?: string };
      return {
        ok: true,
        messageId: result.name,
      };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Unknown FCM error",
      };
    }
  }

  async function sendToToken(options: FcmSendOptions): Promise<FcmSendResult> {
    const token = options.token.trim();
    if (!token) {
      return { ok: false, error: "Empty FCM token." };
    }

    try {
      const accessToken = await getAccessToken(env);
      return await sendWithToken(accessToken, { ...options, token });
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Failed to authenticate FCM",
      };
    }
  }

  async function sendToTokens(
    options: FcmSendBatchOptions,
  ): Promise<FcmBatchResult> {
    const uniqueTokens = Array.from(
      new Set(options.tokens.map((t) => t.trim()).filter(Boolean)),
    );

    if (uniqueTokens.length === 0) {
      return { total: 0, sent: 0, failed: 0, errors: [] };
    }

    let accessToken: string;
    try {
      accessToken = await getAccessToken(env);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to authenticate FCM";
      return {
        total: uniqueTokens.length,
        sent: 0,
        failed: uniqueTokens.length,
        errors: uniqueTokens.map((token) => ({ token, error: message })),
      };
    }

    const results = await Promise.all(
      uniqueTokens.map(async (token) => {
        const res = await sendWithToken(accessToken, {
          token,
          title: options.title,
          body: options.body,
          data: options.data,
        });
        return { token, res };
      }),
    );

    let sent = 0;
    const errors: Array<{ token: string; error: string }> = [];
    for (const item of results) {
      if (item.res.ok) {
        sent++;
      } else {
        errors.push({
          token: item.token,
          error: item.res.error ?? "Unknown error",
        });
      }
    }

    return {
      total: uniqueTokens.length,
      sent,
      failed: errors.length,
      errors,
    };
  }

  return {
    sendToToken,
    sendToTokens,
  };
}
