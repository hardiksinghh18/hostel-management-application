import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { completeHousekeepingTask } from "@/lib/services/facilities";

const createTaskSchema = z.object({
  propertyId: z.string().min(1),
  roomId: z.string().optional(),
  bedId: z.string().optional(),
  taskType: z.enum(["BED_TURNOVER", "ROUTINE", "LAUNDRY"]).default("BED_TURNOVER"),
  notes: z.string().max(300).optional(),
});

const completeSchema = z.object({
  taskId: z.string().min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "HOUSEKEEPING", "MAINTENANCE"]);

    const tasks = await prisma.housekeepingTask.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
      },
      include: {
        property: { select: { name: true } },
        room: { select: { roomNumber: true } },
        bed: { select: { bedCode: true, status: true } },
      },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ tasks });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "HOUSEKEEPING"]);

    const body = await req.json();
    const data = createTaskSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const task = await prisma.housekeepingTask.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        roomId: data.roomId || null,
        bedId: data.bedId || null,
        taskType: data.taskType,
        notes: data.notes,
      },
    });

    return NextResponse.json({ task }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "HOUSEKEEPING"]);

    const body = await req.json();
    const { taskId } = completeSchema.parse(body);

    const result = await completeHousekeepingTask(user.organizationId, user.userId, taskId);
    return NextResponse.json(result);
  } catch (err) {
    return handleApiError(err);
  }
}
