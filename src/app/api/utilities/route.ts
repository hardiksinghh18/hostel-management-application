import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordUtilityReadingAndSplit } from "@/lib/services/facilities";

const readingSchema = z.object({
  propertyId: z.string().min(1),
  roomId: z.string().min(1),
  utilityType: z.string().trim().min(2).max(40).default("ELECTRICITY"),
  billingPeriod: z.string().regex(/^\d{4}-\d{2}$/),
  previousReading: z.coerce.number().int().min(0),
  currentReading: z.coerce.number().int().min(0),
  ratePerUnitPaise: z.coerce.number().int().positive(),
  isMeterReset: z.boolean().default(false),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const readings = await prisma.utilityMeterReading.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
      },
      include: {
        property: { select: { name: true } },
        room: { select: { roomNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ readings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = readingSchema.parse(body);

    const result = await recordUtilityReadingAndSplit({
      organizationId: user.organizationId,
      actorId: user.userId,
      ...data,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
