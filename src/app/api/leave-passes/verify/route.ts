import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { verifyGatePass } from "@/lib/services/supervision";

const verifySchema = z.object({
  passCode: z.string().trim().min(3).max(30),
  action: z.enum(["EXIT", "RETURN"]),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY"]);

    const body = await req.json();
    const data = verifySchema.parse(body);

    const result = await verifyGatePass({
      organizationId: user.organizationId,
      actorId: user.userId,
      passCode: data.passCode,
      action: data.action,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
