import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const feedbackSchema = z.object({
  category: z.enum(["MESS", "CLEANLINESS", "WIFI", "STAFF", "GENERAL"]),
  rating: z.coerce.number().int().min(1).max(5),
  comment: z.string().trim().max(400).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const feedbacks = await prisma.residentFeedback.findMany({
      where: { organizationId: user.organizationId },
      include: {
        resident: { select: { fullName: true } },
        property: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ feedbacks });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["RESIDENT"]);

    const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
    if (!resident) throw new ApiError(404, "Resident profile not found", "NOT_FOUND");

    const body = await req.json();
    const data = feedbackSchema.parse(body);

    const feedback = await prisma.residentFeedback.create({
      data: {
        organizationId: user.organizationId,
        propertyId: resident.propertyId,
        residentId: resident.id,
        category: data.category,
        rating: data.rating,
        comment: data.comment,
      },
    });

    return NextResponse.json({ feedback }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
