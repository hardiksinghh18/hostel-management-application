import type { UserRole } from "@prisma/client";
import { getSession, type SessionUser } from "./auth";
import { ApiError } from "./api-error";
import { prisma } from "./prisma";

/**
 * Deny-by-default RBAC helpers for server-side Route Handlers and Server Actions.
 * Every query and mutation must verify authentication, role permission, and org/property scope.
 */

export async function requireAuth(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    throw new ApiError(401, "Authentication required", "UNAUTHORIZED");
  }

  // Verify user is still active in DB on every request for immediate session revocation
  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, isActive: true, role: true, organizationId: true, propertyId: true },
  });

  if (!dbUser || !dbUser.isActive) {
    throw new ApiError(401, "Account is inactive or revoked", "SESSION_REVOKED");
  }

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
