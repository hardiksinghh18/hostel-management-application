import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const { searchParams } = new URL(req.url);
    const residentId = searchParams.get("residentId");
    const status = searchParams.get("status");

    const invoices = await prisma.invoice.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(residentId ? { residentId } : {}),
        ...(status ? { status: status as "PENDING" | "PARTIAL" | "PAID" | "VOID" } : {}),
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
