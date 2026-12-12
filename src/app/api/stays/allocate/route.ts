import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { allocateBed } from "@/lib/services/allocation";

const allocateSchema = z.object({
  residentId: z.string().min(1),
  bedId: z.string().min(1),
  monthlyRentPaise: z.number().int().min(10000).optional(),
  depositPaise: z.number().int().min(0).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = allocateSchema.parse(body);

    const stay = await allocateBed({
      organizationId: user.organizationId,
      actorId: user.userId,
      ...data,
    });

    return NextResponse.json({ stay }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
