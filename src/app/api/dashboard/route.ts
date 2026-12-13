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

    const [bedGroups, activeResidentsCount, invoiceGroups, expenses, openTickets, announcements] =
      await Promise.all([
        prisma.bed.groupBy({
          by: ["status"],
          where: { property: { organizationId: user.organizationId, ...(user.propertyId ? { id: user.propertyId } : {}) } },
          _count: { _all: true },
        }),
        prisma.resident.count({ where: { ...orgWhere, status: "ACTIVE" } }),
        prisma.invoice.groupBy({
          by: ["status"],
          where: orgWhere,
          _sum: { amountPaise: true, paidPaise: true },
          _count: { _all: true },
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

    let physicalBeds = 0;
    let maintenanceBeds = 0;
    let occupiedBeds = 0;
    let vacantBeds = 0;
    for (const g of bedGroups) {
      const count = g._count._all;
      physicalBeds += count;
      if (g.status === "MAINTENANCE") maintenanceBeds = count;
      else if (g.status === "OCCUPIED") occupiedBeds = count;
      else if (g.status === "VACANT") vacantBeds = count;
    }
    const sellableBeds = physicalBeds - maintenanceBeds;

    let totalBilledPaise = 0;
    let totalCollectedPaise = 0;
    let overdueCount = 0;
    for (const g of invoiceGroups) {
      if (g.status !== "VOID") {
        totalBilledPaise += g._sum.amountPaise ?? 0;
        totalCollectedPaise += g._sum.paidPaise ?? 0;
        if (g.status === "PENDING" || g.status === "PARTIAL") {
          overdueCount += g._count._all;
        }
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
