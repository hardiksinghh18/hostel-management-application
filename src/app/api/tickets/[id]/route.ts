import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const updateTicketSchema = z.object({
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "REOPENED"]).optional(),
  assignedToId: z.string().nullable().optional(),
  resolutionNotes: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await context.params;

    const ticket = await prisma.maintenanceTicket.findUnique({ where: { id } });
    if (!ticket) throw new ApiError(404, "Ticket not found", "NOT_FOUND");
    assertOrgScope(user, ticket.organizationId);

    const body = await req.json();
    const data = updateTicketSchema.parse(body);

    if (user.role === "RESIDENT") {
      const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
      if (!resident || ticket.residentId !== resident.id) {
        throw new ApiError(403, "Cannot modify another resident's ticket", "FORBIDDEN");
      }
      if (data.status !== "REOPENED") {
        throw new ApiError(403, "Residents can only reopen resolved tickets", "FORBIDDEN");
      }
      if (ticket.status !== "RESOLVED") {
        throw new ApiError(400, "Only resolved tickets can be reopened", "INVALID_STATE");
      }
    } else if (!["OWNER", "ADMIN", "MAINTENANCE"].includes(user.role)) {
      throw new ApiError(403, "Not authorized to update maintenance tickets", "FORBIDDEN");
    }

    const isStaff = user.role !== "RESIDENT";
    const updated = await prisma.$transaction(async (tx) => {
      const t = await tx.maintenanceTicket.update({
        where: { id },
        data: {
          ...(data.status ? { status: data.status } : {}),
          ...(isStaff && data.assignedToId !== undefined ? { assignedToId: data.assignedToId } : {}),
          ...(isStaff && data.resolutionNotes !== undefined ? { resolutionNotes: data.resolutionNotes } : {}),
          ...(data.status === "RESOLVED" ? { resolvedAt: new Date() } : {}),
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "TICKET_UPDATED",
          entityType: "MaintenanceTicket",
          entityId: id,
          metadata: data,
        },
        tx
      );

      return t;
    });

    return NextResponse.json({ ticket: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
