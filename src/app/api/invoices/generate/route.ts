import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole, assertPropertyScope } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { generateMonthlyInvoices } from "@/lib/services/billing";

const generateSchema = z.object({
  propertyId: z.string().optional(),
  billingPeriod: z.string().regex(/^\d{4}-\d{2}$/, "Use YYYY-MM format"),
  dueDate: z.string().optional(),
  defaultDiscountPaise: z.coerce.number().int().min(0).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = generateSchema.parse(body);

    if (data.propertyId) {
      assertPropertyScope(user, data.propertyId);
    }

    const result = await generateMonthlyInvoices({
      organizationId: user.organizationId,
      actorId: user.userId,
      propertyId: user.propertyId ?? data.propertyId,
      billingPeriod: data.billingPeriod,
      dueDate: data.dueDate ? new Date(data.dueDate) : new Date(Date.now() + 5 * 86400000),
      defaultDiscountPaise: data.defaultDiscountPaise,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
