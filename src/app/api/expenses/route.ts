import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const expenseSchema = z.object({
  propertyId: z.string().min(1),
  category: z.string().min(2).max(50),
  vendor: z.string().min(2).max(80),
  amountPaise: z.number().int().positive(),
  description: z.string().min(2).max(200),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const expenses = await prisma.expense.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
      },
      include: {
        property: { select: { id: true, name: true } },
      },
      orderBy: { incurredAt: "desc" },
    });

    return NextResponse.json({ expenses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = expenseSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);
    assertPropertyScope(user, prop.id);

    const expense = await prisma.$transaction(async (tx) => {
      const exp = await tx.expense.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId,
          category: data.category,
          vendor: data.vendor,
          amountPaise: data.amountPaise,
          description: data.description,
          recordedById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "EXPENSE_RECORDED",
          entityType: "Expense",
          entityId: exp.id,
          metadata: { category: exp.category, amountPaise: exp.amountPaise },
        },
        tx
      );

      return exp;
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
