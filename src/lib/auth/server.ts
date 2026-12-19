import { createHmac, createPublicKey, timingSafeEqual, verify, type JsonWebKey } from "node:crypto";
import { headers } from "next/headers";
import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";
import { getSql } from "@/lib/db";

let cachedAuth: NeonAuth | null = null;

export function isNeonAuthConfigured(): boolean {
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET?.trim() ?? "";
  return Boolean(process.env.NEON_AUTH_BASE_URL?.trim()) && cookieSecret.length >= 32;
}

export function getNeonAuth(): NeonAuth | null {
  if (cachedAuth) {
    return cachedAuth;
  }

  if (!isNeonAuthConfigured()) {
    return null;
  }

  cachedAuth = createNeonAuth({
    baseUrl: process.env.NEON_AUTH_BASE_URL!.trim(),
    cookies: {
      secret: process.env.NEON_AUTH_COOKIE_SECRET!.trim(),
    },
  });

  return cachedAuth;
}

export type VerifiedSession = {
  user: {
    id: string;
    linkedUserIds?: string[];
    email: string;
    name: string;
    image?: string | null;
    emailVerified?: boolean;
    createdAt?: string | Date;
    updatedAt?: string | Date;
  };
  session: {
    id: string;
    expiresAt?: string | Date;
    createdAt?: string | Date;
    ipAddress?: string | null;
    userAgent?: string | null;
  };
};

export function getSessionUserIds(session: VerifiedSession): string[] {
  const ids = new Set<string>();
  if (session.user.id) ids.add(session.user.id);
  if (Array.isArray(session.user.linkedUserIds)) {
    for (const id of session.user.linkedUserIds) {
      if (typeof id === "string" && id.trim()) {
        ids.add(id.trim());
      }
    }
  }
  return Array.from(ids);
}

async function resolveLinkedNeonUserId(email: string): Promise<string | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const sql = getSql();
  if (!sql) return null;
  try {
    const rows = await sql`
      SELECT id
      FROM neon_auth."user"
      WHERE LOWER(email) = ${normalized}
        AND "emailVerified" = TRUE
      LIMIT 1
    `;
    const first = rows[0];
    if (first && typeof first.id === "string" && first.id.trim()) {
      return first.id.trim();
    }
    return null;
  } catch {
    return null;
  }
}

interface JwkWithKid extends JsonWebKey {
  kid?: string;
}

interface JwksCacheEntry {
  url: string;
  keys: JwkWithKid[];
  fetchedAt: number;
}

const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;
const JWKS_FORCE_REFRESH_MIN_INTERVAL_MS = 30 * 1000;
let jwksCache: JwksCacheEntry | null = null;

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, "base64url").toString("utf8");
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function getSupabaseJwksConfig(): { jwksUrl: string | null; expectedIssuer: string | null } {
  const rawSupabaseUrl = (process.env.SUPABASE_URL ?? process.env.HUB_SUPABASE_URL ?? "")
    .trim()
    .replace(/\/+$/, "");
  const explicitJwksUrl = (process.env.SUPABASE_JWKS_URL ?? process.env.HUB_SUPABASE_JWKS_URL ?? "").trim();

  return {
    jwksUrl: explicitJwksUrl || (rawSupabaseUrl ? `${rawSupabaseUrl}/auth/v1/.well-known/jwks.json` : null),
    expectedIssuer: rawSupabaseUrl ? `${rawSupabaseUrl}/auth/v1` : null,
  };
}

async function fetchJwksKeys(jwksUrl: string, forceRefresh = false): Promise<JwkWithKid[]> {
  const now = Date.now();
  if (
    jwksCache &&
    jwksCache.url === jwksUrl &&
    (!forceRefresh
      ? now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS
      : now - jwksCache.fetchedAt < JWKS_FORCE_REFRESH_MIN_INTERVAL_MS)
  ) {
    return jwksCache.keys;
  }

  const hasFreshCache =
    jwksCache !== null &&
    jwksCache.url === jwksUrl &&
    now - jwksCache.fetchedAt < JWKS_CACHE_TTL_MS;

  try {
    const res = await fetch(jwksUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) {
      return hasFreshCache ? jwksCache!.keys : [];
    }
    const body = (await res.json()) as { keys?: unknown };
    const keys = Array.isArray(body.keys) ? (body.keys as JwkWithKid[]) : [];
    jwksCache = { url: jwksUrl, keys, fetchedAt: now };
    return keys;
  } catch {
    return hasFreshCache ? jwksCache!.keys : [];
  }
}

function verifyAsymmetricSignature(
  alg: "ES256" | "RS256",
  signingInput: string,
  signature: Buffer,
  jwk: JwkWithKid,
): boolean {
  try {
    const publicKey = createPublicKey({ key: jwk, format: "jwk" });
    if (alg === "ES256") {
      return verify(
        "sha256",
        Buffer.from(signingInput, "utf8"),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        signature,
      );
    }
    return verify("sha256", Buffer.from(signingInput, "utf8"), publicKey, signature);
  } catch {
    return false;
  }
}

export async function verifySupabaseJwt(token: string): Promise<VerifiedSession | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;
  if (!headerSeg || !payloadSeg || !sigSeg) return null;

  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(headerSeg);
  const payload = decodeBase64UrlJson<Record<string, unknown>>(payloadSeg);
  if (!header || !payload) return null;

  const alg = typeof header.alg === "string" ? header.alg : "";
  const kid = typeof header.kid === "string" ? header.kid : undefined;
  const sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
  const exp = typeof payload.exp === "number" ? payload.exp : 0;
  const nbf = typeof payload.nbf === "number" ? payload.nbf : null;

  if (!sub || !exp) return null;
  if (typeof payload.role === "string" && payload.role !== "authenticated") return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (exp <= nowSec) return null;
  if (nbf !== null && nbf > nowSec + 60) return null;

  const { jwksUrl, expectedIssuer } = getSupabaseJwksConfig();
  if (expectedIssuer && payload.iss !== expectedIssuer) {
    return null;
  }

  const signingInput = `${headerSeg}.${payloadSeg}`;
  let signature: Buffer;
  try {
    signature = Buffer.from(sigSeg, "base64url");
  } catch {
    return null;
  }

  let signatureValid = false;

  if ((alg === "ES256" || alg === "RS256") && jwksUrl) {
    let keys = await fetchJwksKeys(jwksUrl, false);
    let candidate = kid ? keys.find((k) => k.kid === kid) : keys[0];
    if (!candidate && kid) {
      keys = await fetchJwksKeys(jwksUrl, true);
      candidate = keys.find((k) => k.kid === kid);
    }
    if (candidate) {
      signatureValid = verifyAsymmetricSignature(alg, signingInput, signature, candidate);
    }
  } else if (alg === "HS256") {
    const jwtSecret = (process.env.SUPABASE_JWT_SECRET ?? process.env.HUB_SUPABASE_JWT_SECRET ?? "").trim();
    if (jwtSecret) {
      const expected = createHmac("sha256", jwtSecret).update(signingInput).digest();
      if (expected.length === signature.length && timingSafeEqual(expected, signature)) {
        signatureValid = true;
      }
    }
  }

  if (!signatureValid) {
    return null;
  }

  const meta =
    payload.user_metadata && typeof payload.user_metadata === "object"
      ? (payload.user_metadata as Record<string, unknown>)
      : {};
  const email = typeof payload.email === "string" ? payload.email : "";
  const nameFromMeta =
    typeof meta.full_name === "string" && meta.full_name.trim()
      ? meta.full_name.trim()
      : typeof meta.name === "string" && meta.name.trim()
        ? meta.name.trim()
        : "";
  const name = nameFromMeta || (email ? email.split("@")[0] ?? "Player" : "Player");
  const image =
    typeof meta.avatar_url === "string"
      ? meta.avatar_url
      : typeof meta.picture === "string"
        ? meta.picture
        : null;
  const sessionId =
    typeof payload.session_id === "string" && payload.session_id.trim()
      ? payload.session_id.trim()
      : `supabase:${sub}`;

  const appMeta =
    payload.app_metadata && typeof payload.app_metadata === "object"
      ? (payload.app_metadata as Record<string, unknown>)
      : {};
  const amrList = Array.isArray(payload.amr) ? payload.amr : [];
  const hasVerifiedAmr = amrList.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const method = (entry as Record<string, unknown>).method;
    return method === "oauth" || method === "magiclink" || method === "otp" || method === "sso/saml";
  });
  const provider = typeof appMeta.provider === "string" ? appMeta.provider.toLowerCase() : "";
  const hasOAuthProvider =
    provider === "google" || provider === "apple" || provider === "github" || provider === "azure";
  const trustPasswordJwtEmail = process.env.SUPABASE_TRUST_JWT_EMAIL === "true";
  const emailVerified =
    Boolean(email.trim()) &&
    payload.is_anonymous !== true &&
    payload.email_verified !== false &&
    (payload.email_verified === true || hasVerifiedAmr || hasOAuthProvider || trustPasswordJwtEmail);

  return {
    user: {
      id: sub,
      linkedUserIds: [sub],
      email,
      name,
      image,
      emailVerified,
    },
    session: {
      id: sessionId,
      expiresAt: new Date(exp * 1000).toISOString(),
    },
  };
}

async function getBearerSessionFromHeaders(): Promise<VerifiedSession | null> {
  try {
    const reqHeaders = await headers();
    const authHeader = reqHeaders.get("authorization");
    if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
      return null;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      return null;
    }
    return await verifySupabaseJwt(token);
  } catch {
    return null;
  }
}

export async function getServerSession(): Promise<VerifiedSession | null> {
  const bearerSession = await getBearerSessionFromHeaders();
  if (bearerSession) {
    if (bearerSession.user.emailVerified && bearerSession.user.email) {
      const linkedNeonId = await resolveLinkedNeonUserId(bearerSession.user.email);
      if (linkedNeonId && linkedNeonId !== bearerSession.user.id) {
        return {
          ...bearerSession,
          user: {
            ...bearerSession.user,
            id: linkedNeonId,
            linkedUserIds: [linkedNeonId, bearerSession.user.id],
          },
        };
      }
    }
    return bearerSession;
  }

  const auth = getNeonAuth();
  if (!auth) {
    return null;
  }

  try {
    const result = await auth.getSession();
    const data = result?.data;
    if (!data?.user || !data?.session) {
      return null;
    }

    return {
      user: {
        id: data.user.id,
        email: data.user.email,
        name: data.user.name ?? "",
        image: data.user.image ?? null,
        emailVerified: Boolean(data.user.emailVerified),
        createdAt: data.user.createdAt,
        updatedAt: data.user.updatedAt,
      },
      session: {
        id: data.session.id,
        expiresAt: data.session.expiresAt,
        createdAt: data.session.createdAt,
        ipAddress: data.session.ipAddress ?? null,
        userAgent: data.session.userAgent ?? null,
      },
    };
  } catch {
    return null;
  }
}
