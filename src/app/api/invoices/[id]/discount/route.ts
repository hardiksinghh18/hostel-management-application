import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { applyInvoiceDiscount } from "@/lib/services/billing";

const discountSchema = z.object({
  discountPaise: z.coerce.number().int().positive(),
  reason: z.string().trim().min(2).max(200),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);
    const { id } = await context.params;

    const body = await req.json();
    const data = discountSchema.parse(body);

    const invoice = await applyInvoiceDiscount({
      organizationId: user.organizationId,
      actorId: user.userId,
      invoiceId: id,
      discountPaise: data.discountPaise,
      reason: data.reason,
    });

    return NextResponse.json({ invoice });
  } catch (err) {
    return handleApiError(err);
  }
}
