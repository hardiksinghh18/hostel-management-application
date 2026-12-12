import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { markAttendance, getUnexplainedAbsences } from "@/lib/services/supervision";

const markSchema = z.object({
  propertyId: z.string().min(1),
  residentId: z.string().min(1),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessionType: z.enum(["MORNING", "EVENING"]).default("EVENING"),
  status: z.enum(["PRESENT", "ABSENT", "ON_LEAVE"]),
  correctionReason: z.string().max(200).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const { searchParams } = new URL(req.url);
    const propertyId = user.propertyId ?? searchParams.get("propertyId");
    const sessionDate = searchParams.get("date") ?? new Date().toISOString().slice(0, 10);
    const sessionType = (searchParams.get("sessionType") as "MORNING" | "EVENING") ?? "EVENING";

    if (!propertyId) {
      return NextResponse.json({ records: [], unexplainedAbsences: [] });
    }

    const prop = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);
    assertPropertyScope(user, prop.id);

    const [records, unexplainedAbsences] = await Promise.all([
      prisma.attendanceRecord.findMany({
        where: { organizationId: user.organizationId, propertyId, sessionDate, sessionType },
        include: { resident: { select: { id: true, fullName: true, phone: true } } },
        orderBy: { createdAt: "desc" },
      }),
      getUnexplainedAbsences(user.organizationId, propertyId, sessionDate),
    ]);

    return NextResponse.json({ records, unexplainedAbsences });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = markSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);
    assertPropertyScope(user, prop.id);

    const record = await markAttendance({
      organizationId: user.organizationId,
      actorId: user.userId,
      ...data,
    });

    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
