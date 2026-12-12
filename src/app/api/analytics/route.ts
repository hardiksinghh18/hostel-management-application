import { NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { getAdvancedAnalytics } from "@/lib/services/analytics";

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN"]);

    const analytics = await getAdvancedAnalytics(user.organizationId);
    return NextResponse.json(analytics);
  } catch (err) {
    return handleApiError(err);
  }
}
