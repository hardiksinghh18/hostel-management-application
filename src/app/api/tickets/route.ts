import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createTicketSchema = z.object({
  propertyId: z.string().optional(),
  roomId: z.string().optional(),
  title: z.string().min(3).max(120),
  description: z.string().min(5).max(1000),
  category: z.string().min(2).max(50).default("General"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "EMERGENCY"]).default("MEDIUM"),
});

export async function GET() {
  try {
    const user = await requireAuth();

    let residentIdFilter: string | undefined;
    if (user.role === "RESIDENT") {
      const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
      if (!resident) return NextResponse.json({ tickets: [] });
      residentIdFilter = resident.id;
    }

    const tickets = await prisma.maintenanceTicket.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(residentIdFilter ? { residentId: residentIdFilter } : {}),
      },
      include: {
        property: { select: { id: true, name: true } },
        room: { select: { id: true, roomNumber: true } },
        resident: { select: { id: true, fullName: true } },
        assignedTo: { select: { id: true, name: true } },
      },
      orderBy: [{ priority: "desc" }, { createdAt: "desc" }],
    });

    return NextResponse.json({ tickets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "MAINTENANCE", "RESIDENT"]);

    const body = await req.json();
    const data = createTicketSchema.parse(body);

    let propertyId = data.propertyId;
    let residentId: string | null = null;
    let roomId = data.roomId ?? null;

    if (user.role === "RESIDENT") {
      const resident = await prisma.resident.findUnique({
        where: { userId: user.userId },
        include: {
          stays: { where: { status: "ACTIVE" }, take: 1, include: { bed: true } },
        },
      });
      if (!resident) throw new ApiError(404, "Resident profile not found", "NOT_FOUND");
      residentId = resident.id;
      propertyId = resident.propertyId;
      if (!roomId && resident.stays[0]) {
        roomId = resident.stays[0].bed.roomId;
      }
    }

    if (!propertyId) {
      throw new ApiError(400, "propertyId is required", "VALIDATION_ERROR");
    }

    const prop = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const ticket = await prisma.$transaction(async (tx) => {
      const created = await tx.maintenanceTicket.create({
        data: {
          organizationId: user.organizationId,
          propertyId: prop.id,
          roomId,
          residentId,
          title: data.title,
          description: data.description,
          category: data.category,
          priority: data.priority,
          status: "OPEN",
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "TICKET_CREATED",
          entityType: "MaintenanceTicket",
          entityId: created.id,
          metadata: { priority: created.priority, category: created.category },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
