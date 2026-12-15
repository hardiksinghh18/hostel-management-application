import { NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { releaseExpiredReservations } from "@/lib/services/allocation";

export async function POST() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const result = await releaseExpiredReservations(user.organizationId, user.userId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
