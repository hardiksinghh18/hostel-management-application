import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole, assertPropertyScope } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { applyLateFees } from "@/lib/services/billing";

const lateFeeSchema = z.object({
  propertyId: z.string().optional(),
  billingPeriod: z.string().regex(/^\d{4}-\d{2}$/).optional(),
  feePaise: z.coerce.number().int().positive(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = lateFeeSchema.parse(body);

    if (data.propertyId) {
      assertPropertyScope(user, data.propertyId);
    }

    const result = await applyLateFees({
      organizationId: user.organizationId,
      actorId: user.userId,
      propertyId: user.propertyId ?? data.propertyId,
      billingPeriod: data.billingPeriod,
      feePaise: data.feePaise,
    });

    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
