import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const prefSchema = z.object({
  optedIn: z.boolean(),
  sleepSchedule: z.enum(["EARLY_BIRD", "NIGHT_OWL", "FLEXIBLE"]),
  studyEnvironment: z.enum(["QUIET", "MODERATE"]),
  cleanliness: z.enum(["STRICT", "MODERATE", "RELAXED"]),
});

/**
 * FR-38: Opt-in roommate preferences (non-protected lifestyle traits only).
 */
export async function GET() {
  try {
    const user = await requireAuth();
    if (user.role === "RESIDENT") {
      const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
      if (!resident) return NextResponse.json({ preference: null, peers: [] });

      const preference = await prisma.roommatePreference.findUnique({
        where: { residentId: resident.id },
      });

      const peers = preference?.optedIn
        ? await prisma.roommatePreference.findMany({
            where: {
              organizationId: user.organizationId,
              optedIn: true,
              residentId: { not: resident.id },
            },
            include: { resident: { select: { fullName: true } } },
          })
        : [];

      return NextResponse.json({ preference, peers });
    }

    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);
    const peers = await prisma.roommatePreference.findMany({
      where: { organizationId: user.organizationId, optedIn: true },
      include: { resident: { select: { fullName: true } } },
    });
    return NextResponse.json({ preference: null, peers });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["RESIDENT"]);

    const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
    if (!resident) throw new ApiError(404, "Resident profile not found", "NOT_FOUND");

    const body = await req.json();
    const data = prefSchema.parse(body);

    const preference = await prisma.roommatePreference.upsert({
      where: { residentId: resident.id },
      update: data,
      create: {
        organizationId: user.organizationId,
        residentId: resident.id,
        ...data,
      },
    });

    return NextResponse.json({ preference });
  } catch (err) {
    return handleApiError(err);
  }
}
