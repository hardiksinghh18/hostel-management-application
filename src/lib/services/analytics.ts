import { prisma } from "@/lib/prisma";

/**
 * FR-36: Deterministic Advanced Analytics & Rule-Based Exceptions.
 * All metrics expose exact underlying inputs and normalize by sellable bed capacity.
 */
export async function getAdvancedAnalytics(organizationId: string) {
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 86400000);

  const [
    properties,
    overdueInvoices,
    overduePasses,
    highTickets,
    lowStockAssets,
    upcomingExits,
    pendingOffers,
  ] = await Promise.all([
    prisma.property.findMany({
      where: { organizationId, isArchived: false },
      include: {
        beds: { select: { status: true } },
        invoices: {
          where: { status: { not: "VOID" } },
          select: { amountPaise: true, paidPaise: true },
        },
        expenses: { select: { amountPaise: true } },
        tickets: {
          where: { status: { in: ["OPEN", "IN_PROGRESS", "REOPENED"] } },
          select: { id: true },
        },
      },
    }),
    prisma.invoice.findMany({
      where: {
        organizationId,
        status: { in: ["PENDING", "PARTIAL"] },
        dueDate: { lt: now },
      },
      include: { resident: { select: { fullName: true } } },
      take: 20,
    }),
    prisma.leavePass.findMany({
      where: {
        organizationId,
        status: "EXITED",
        expectedReturn: { lt: now },
      },
      include: { resident: { select: { fullName: true } } },
      take: 20,
    }),
    prisma.maintenanceTicket.findMany({
      where: {
        organizationId,
        priority: { in: ["EMERGENCY", "HIGH"] },
        status: { in: ["OPEN", "REOPENED"] },
      },
      include: { property: { select: { name: true } } },
      take: 20,
    }),
    prisma.assetItem.findMany({
      where: { organizationId, minStock: { gt: 0 } },
      include: { property: { select: { name: true } } },
    }),
    prisma.stayAllocation.count({
      where: {
        organizationId,
        status: "ACTIVE",
        expectedExitDate: { gte: now, lte: in30Days },
      },
    }),
    prisma.admissionApplication.count({
      where: {
        organizationId,
        status: { in: ["OFFERED", "ACCEPTED"] },
      },
    }),
  ]);

  let totalVacantNow = 0;
  const propertyBenchmarks = properties.map((p) => {
    const physicalBeds = p.beds.length;
    const maintenanceBeds = p.beds.filter((b) => b.status === "MAINTENANCE").length;
    const sellableBeds = physicalBeds - maintenanceBeds;
    const occupiedBeds = p.beds.filter((b) => b.status === "OCCUPIED").length;
    const vacantBeds = p.beds.filter((b) => b.status === "VACANT").length;
    totalVacantNow += vacantBeds;

    const totalBilledPaise = p.invoices.reduce((s, i) => s + i.amountPaise, 0);
    const totalCollectedPaise = p.invoices.reduce((s, i) => s + i.paidPaise, 0);
    const totalExpensesPaise = p.expenses.reduce((s, e) => s + e.amountPaise, 0);

    return {
      propertyId: p.id,
      name: p.name,
      city: p.city,
      physicalBeds,
      sellableBeds,
      occupiedBeds,
      vacantBeds,
      occupancyRate: sellableBeds > 0 ? Math.round((occupiedBeds / sellableBeds) * 100) : 0,
      collectionRate:
        totalBilledPaise > 0 ? Math.round((totalCollectedPaise / totalBilledPaise) * 100) : 100,
      revenuePerSellableBedPaise:
        sellableBeds > 0 ? Math.round(totalCollectedPaise / sellableBeds) : 0,
      totalCollectedPaise,
      totalExpensesPaise,
      openTicketsCount: p.tickets.length,
    };
  });

  const lowStockFiltered = lowStockAssets.filter((a) => a.quantity <= a.minStock);

  const exceptions = [
    ...overdueInvoices.map((inv) => ({
      id: `INV:${inv.id}`,
      rule: "OVERDUE_INVOICE",
      severity: "HIGH" as const,
      message: `${inv.resident.fullName} has overdue balance for ${inv.billingPeriod}`,
    })),
    ...overduePasses.map((p) => ({
      id: `PASS:${p.id}`,
      rule: "OVERDUE_GATE_RETURN",
      severity: "CRITICAL" as const,
      message: `${p.resident.fullName} (${p.passCode}) is overdue for gate return`,
    })),
    ...highTickets.map((t) => ({
      id: `TICKET:${t.id}`,
      rule: "HIGH_PRIORITY_MAINTENANCE",
      severity: t.priority === "EMERGENCY" ? ("CRITICAL" as const) : ("HIGH" as const),
      message: `${t.property.name}: ${t.title} (${t.priority})`,
    })),
    ...lowStockFiltered.map((a) => ({
      id: `ASSET:${a.id}`,
      rule: "LOW_STOCK_ASSET",
      severity: "MEDIUM" as const,
      message: `${a.property.name}: ${a.name} stock ${a.quantity} <= min ${a.minStock}`,
    })),
  ];

  const forecast = {
    vacantNow: totalVacantNow,
    expectedDeparturesNext30Days: upcomingExits,
    pendingAdmissionOffers: pendingOffers,
    projectedNetAvailable30Days: Math.max(0, totalVacantNow + upcomingExits - pendingOffers),
  };

  return { propertyBenchmarks, forecast, exceptions };
}
