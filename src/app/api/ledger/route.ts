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

    const entries = await prisma.ledgerEntry.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(residentId ? { residentId } : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ entries });
  } catch (err) {
    return handleApiError(err);
  }
}
