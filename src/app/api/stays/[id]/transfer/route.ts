import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { transferBed } from "@/lib/services/allocation";

const transferSchema = z.object({
  targetBedId: z.string().min(1),
  reason: z.string().min(2).max(200),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id: stayId } = await context.params;

    const body = await req.json();
    const data = transferSchema.parse(body);

    const stay = await transferBed({
      organizationId: user.organizationId,
      actorId: user.userId,
      stayId,
      targetBedId: data.targetBedId,
      reason: data.reason,
    });

    return NextResponse.json({ stay });
  } catch (err) {
    return handleApiError(err);
  }
}
