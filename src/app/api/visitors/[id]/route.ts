import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const patchVisitorSchema = z.object({
  status: z.enum(["CHECKED_IN", "CHECKED_OUT", "DENIED"]),
  denialReason: z.string().max(200).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY"]);
    const { id } = await context.params;

    const existing = await prisma.visitorLog.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "Visitor record not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const body = await req.json();
    const { status, denialReason } = patchVisitorSchema.parse(body);

    const visitor = await prisma.visitorLog.update({
      where: { id },
      data: {
        status,
        ...(status === "CHECKED_IN" ? { entryAt: new Date() } : {}),
        ...(status === "CHECKED_OUT" ? { exitAt: new Date() } : {}),
        ...(status === "DENIED" ? { denialReason: denialReason ?? "Denied at gate" } : {}),
      },
    });

    return NextResponse.json({ visitor });
  } catch (err) {
    return handleApiError(err);
  }
}
