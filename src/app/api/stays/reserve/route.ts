import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { reserveBed } from "@/lib/services/allocation";

const reserveSchema = z.object({
  residentId: z.string().min(1),
  bedId: z.string().min(1),
  holdHours: z.coerce.number().int().min(1).max(720).default(48),
  monthlyRentPaise: z.number().int().positive().optional(),
  depositPaise: z.number().int().min(0).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = reserveSchema.parse(body);

    const stay = await reserveBed({
      organizationId: user.organizationId,
      actorId: user.userId,
      residentId: data.residentId,
      bedId: data.bedId,
      holdHours: data.holdHours,
      monthlyRentPaise: data.monthlyRentPaise,
      depositPaise: data.depositPaise,
    });

    return NextResponse.json({ stay }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
