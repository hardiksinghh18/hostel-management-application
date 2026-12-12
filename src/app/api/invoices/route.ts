import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";

const invoiceQuerySchema = z.object({
  residentId: z.string().min(1).optional(),
  status: z.enum(["PENDING", "PARTIAL", "PAID", "VOID"]).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const { searchParams } = new URL(req.url);
    const { residentId, status } = invoiceQuerySchema.parse({
      residentId: searchParams.get("residentId") || undefined,
      status: searchParams.get("status") || undefined,
    });

    const invoices = await prisma.invoice.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(residentId ? { residentId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true, phone: true } },
        property: { select: { id: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    });

    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}
