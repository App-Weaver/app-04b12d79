import { createNeonAuth, type NeonAuth } from "@neondatabase/auth/next/server";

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

export async function getServerSession(): Promise<VerifiedSession | null> {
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
