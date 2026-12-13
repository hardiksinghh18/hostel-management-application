import type { UserRole } from "@prisma/client";
import { getSession, type SessionUser } from "./auth";
import { ApiError } from "./api-error";
import { prisma } from "./prisma";

/**
 * Deny-by-default RBAC helpers for server-side Route Handlers and Server Actions.
 * Every query and mutation must verify authentication, role permission, and org/property scope.
 */

const AUTH_CACHE_TTL_MS = 10_000;

interface CachedDbUser {
  expiresAt: number;
  isActive: boolean;
  role: UserRole;
  organizationId: string;
  propertyId: string | null;
}

const authUserCache = new Map<string, CachedDbUser>();

export function invalidateAuthCache(userId: string): void {
  authUserCache.delete(userId);
}

export async function requireAuth(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    throw new ApiError(401, "Authentication required", "UNAUTHORIZED");
  }

  const now = Date.now();
  const cached = authUserCache.get(session.userId);
  if (cached && cached.expiresAt > now) {
    if (!cached.isActive) {
      throw new ApiError(401, "Account is inactive or revoked", "SESSION_REVOKED");
    }
    return {
      ...session,
      role: cached.role,
      organizationId: cached.organizationId,
      propertyId: cached.propertyId,
    };
  }

  // Verify user is still active in DB (supports immediate session revocation)
  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, isActive: true, role: true, organizationId: true, propertyId: true },
  });

  if (!dbUser || !dbUser.isActive) {
    authUserCache.delete(session.userId);
    throw new ApiError(401, "Account is inactive or revoked", "SESSION_REVOKED");
  }

  authUserCache.set(session.userId, {
    expiresAt: now + AUTH_CACHE_TTL_MS,
    isActive: dbUser.isActive,
    role: dbUser.role,
    organizationId: dbUser.organizationId,
    propertyId: dbUser.propertyId,
  });

  return {
    ...session,
    role: dbUser.role,
    organizationId: dbUser.organizationId,
    propertyId: dbUser.propertyId,
  };
}

export function requireRole(user: SessionUser, allowedRoles: UserRole[]): void {
  if (!allowedRoles.includes(user.role)) {
    throw new ApiError(
      403,
      `Role '${user.role}' is not authorized to perform this action`,
      "FORBIDDEN"
    );
  }
}

export function assertOrgScope(user: SessionUser, targetOrganizationId: string): void {
  if (user.organizationId !== targetOrganizationId) {
    throw new ApiError(403, "Cross-organization access denied", "TENANT_ISOLATION_ERROR");
  }
}

export function assertPropertyScope(user: SessionUser, targetPropertyId: string): void {
  if (user.propertyId && user.propertyId !== targetPropertyId) {
    throw new ApiError(403, "Access denied for this property scope", "PROPERTY_SCOPE_ERROR");
  }
}
