import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const shiftSchema = z.object({
  propertyId: z.string().optional(),
  userId: z.string().min(1),
  shiftDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shiftWindow: z.enum(["MORNING", "EVENING", "NIGHT"]),
  handoverNotes: z.string().max(400).optional(),
});

const ackSchema = z.object({
  id: z.string().min(1),
  acknowledged: z.boolean(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY", "MAINTENANCE", "HOUSEKEEPING"]);

    const shifts = await prisma.staffShift.findMany({
      where: { organizationId: user.organizationId },
      include: {
        user: { select: { id: true, name: true, role: true } },
        property: { select: { name: true } },
      },
      orderBy: [{ shiftDate: "desc" }, { createdAt: "desc" }],
      take: 50,
    });

    return NextResponse.json({ shifts });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = shiftSchema.parse(body);

    const shift = await prisma.staffShift.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId || null,
        userId: data.userId,
        shiftDate: data.shiftDate,
        shiftWindow: data.shiftWindow,
        handoverNotes: data.handoverNotes,
      },
    });

    return NextResponse.json({ shift }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await req.json();
    const data = ackSchema.parse(body);

    const existing = await prisma.staffShift.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Shift not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const shift = await prisma.staffShift.update({
      where: { id: data.id },
      data: { acknowledged: data.acknowledged },
    });

    return NextResponse.json({ shift });
  } catch (err) {
    return handleApiError(err);
  }
}
