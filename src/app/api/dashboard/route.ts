import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT", "MAINTENANCE", "WARDEN", "SAFEGUARDING"]);

    const orgWhere = {
      organizationId: user.organizationId,
      ...(user.propertyId ? { propertyId: user.propertyId } : {}),
    };

    const [beds, activeResidentsCount, invoices, expenses, openTickets, announcements] =
      await Promise.all([
        prisma.bed.findMany({
          where: { property: { organizationId: user.organizationId, ...(user.propertyId ? { id: user.propertyId } : {}) } },
          select: { status: true },
        }),
        prisma.resident.count({ where: { ...orgWhere, status: "ACTIVE" } }),
        prisma.invoice.findMany({
          where: orgWhere,
          select: { amountPaise: true, paidPaise: true, status: true },
        }),
        prisma.expense.aggregate({
          where: orgWhere,
          _sum: { amountPaise: true },
        }),
        prisma.maintenanceTicket.count({
          where: { ...orgWhere, status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } },
        }),
        prisma.announcement.findMany({
          where: { organizationId: user.organizationId },
          orderBy: { createdAt: "desc" },
          take: 5,
        }),
      ]);

    const physicalBeds = beds.length;
    const maintenanceBeds = beds.filter((b) => b.status === "MAINTENANCE").length;
    const sellableBeds = physicalBeds - maintenanceBeds;
    const occupiedBeds = beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = beds.filter((b) => b.status === "VACANT").length;

    let totalBilledPaise = 0;
    let totalCollectedPaise = 0;
    let overdueCount = 0;
    for (const inv of invoices) {
      if (inv.status !== "VOID") {
        totalBilledPaise += inv.amountPaise;
        totalCollectedPaise += inv.paidPaise;
        if (inv.status === "PENDING" || inv.status === "PARTIAL") overdueCount++;
      }
    }

    return NextResponse.json({
      kpis: {
        physicalBeds,
        sellableBeds,
        occupiedBeds,
        vacantBeds,
        occupancyRate: sellableBeds > 0 ? Math.round((occupiedBeds / sellableBeds) * 100) : 0,
        activeResidentsCount,
        totalBilledPaise,
        totalCollectedPaise,
        outstandingPaise: totalBilledPaise - totalCollectedPaise,
        overdueInvoicesCount: overdueCount,
        totalExpensesPaise: expenses._sum.amountPaise ?? 0,
        openTicketsCount: openTickets,
      },
      announcements,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
