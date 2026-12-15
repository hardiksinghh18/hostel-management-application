import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { settleCheckoutAndDeposit } from "@/lib/services/billing";

const checkoutSchema = z.object({
  deductions: z
    .array(
      z.object({
        reason: z.string().min(1).max(120),
        amountPaise: z.number().int().min(0),
      })
    )
    .default([]),
  enforceNoticePeriod: z.boolean().default(true),
  waiveNoticePeriod: z.boolean().default(false),
  requireApproval: z.boolean().default(true),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);
    const { id: stayId } = await context.params;

    const body = await req.json();
    const data = checkoutSchema.parse(body);

    const settlement = await settleCheckoutAndDeposit({
      organizationId: user.organizationId,
      actorId: user.userId,
      stayId,
      deductions: data.deductions,
      enforceNoticePeriod: data.enforceNoticePeriod,
      waiveNoticePeriod: data.waiveNoticePeriod,
      requireApproval: data.requireApproval,
    });

    return NextResponse.json({ settlement }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
