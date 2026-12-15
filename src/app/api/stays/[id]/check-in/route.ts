import { NextRequest, NextResponse } from "next/server";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { checkInReservation } from "@/lib/services/allocation";

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id } = await context.params;

    const stay = await checkInReservation({
      organizationId: user.organizationId,
      actorId: user.userId,
      stayId: id,
    });

    return NextResponse.json({ stay });
  } catch (err) {
    return handleApiError(err);
  }
}
