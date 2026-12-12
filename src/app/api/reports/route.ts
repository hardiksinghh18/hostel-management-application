import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import type { UserRole } from "@prisma/client";

const reportQuerySchema = z.object({
  dataset: z.enum(["RESIDENTS", "INVOICES", "PAYMENTS", "EXPENSES", "ATTENDANCE", "LEAVE_PASSES"]),
  propertyId: z.string().optional(),
  status: z.string().optional(),
});

const DATASET_PERMISSIONS: Record<z.infer<typeof reportQuerySchema>["dataset"], UserRole[]> = {
  RESIDENTS: ["OWNER", "ADMIN", "WARDEN"],
  INVOICES: ["OWNER", "ADMIN", "ACCOUNTANT"],
  PAYMENTS: ["OWNER", "ADMIN", "ACCOUNTANT"],
  EXPENSES: ["OWNER", "ADMIN", "ACCOUNTANT"],
  ATTENDANCE: ["OWNER", "ADMIN", "WARDEN"],
  LEAVE_PASSES: ["OWNER", "ADMIN", "WARDEN", "SECURITY"],
};

/**
 * FR-37: Configurable Report Builder.
 * Custom reports strictly enforce server-side role & organization permissions.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(req.url);

    const { dataset, propertyId, status } = reportQuerySchema.parse({
      dataset: searchParams.get("dataset"),
      propertyId: searchParams.get("propertyId") || undefined,
      status: searchParams.get("status") || undefined,
    });

    requireRole(user, DATASET_PERMISSIONS[dataset]);

    const baseWhere = {
      organizationId: user.organizationId,
      ...(user.propertyId ? { propertyId: user.propertyId } : propertyId ? { propertyId } : {}),
    };

    if (dataset === "RESIDENTS") {
      const rows = await prisma.resident.findMany({
        where: { ...baseWhere, ...(status ? { status: status as "ACTIVE" | "PROSPECT" | "CHECKED_OUT" } : {}) },
        select: { fullName: true, phone: true, email: true, kycStatus: true, status: true },
        take: 200,
      });
      return NextResponse.json({ dataset, columns: ["fullName", "phone", "email", "kycStatus", "status"], rows });
    }

    if (dataset === "INVOICES") {
      const rows = await prisma.invoice.findMany({
        where: { ...baseWhere, ...(status ? { status: status as "PENDING" | "PARTIAL" | "PAID" } : {}) },
        select: { billingPeriod: true, amountPaise: true, paidPaise: true, status: true, description: true },
        take: 200,
      });
      return NextResponse.json({
        dataset,
        columns: ["billingPeriod", "amountINR", "paidINR", "status", "description"],
        rows: rows.map((r) => ({
          billingPeriod: r.billingPeriod,
          amountINR: r.amountPaise / 100,
          paidINR: r.paidPaise / 100,
          status: r.status,
          description: r.description,
        })),
      });
    }

    if (dataset === "PAYMENTS") {
      const rows = await prisma.payment.findMany({
        where: baseWhere,
        select: { amountPaise: true, method: true, referenceNo: true, status: true, paidAt: true },
        take: 200,
      });
      return NextResponse.json({
        dataset,
        columns: ["amountINR", "method", "referenceNo", "status", "paidAt"],
        rows: rows.map((r) => ({
          amountINR: r.amountPaise / 100,
          method: r.method,
          referenceNo: r.referenceNo ?? "",
          status: r.status,
          paidAt: r.paidAt.toISOString().slice(0, 10),
        })),
      });
    }

    if (dataset === "EXPENSES") {
      const rows = await prisma.expense.findMany({
        where: baseWhere,
        select: { category: true, vendor: true, amountPaise: true, description: true, incurredAt: true },
        take: 200,
      });
      return NextResponse.json({
        dataset,
        columns: ["category", "vendor", "amountINR", "description", "incurredAt"],
        rows: rows.map((r) => ({
          category: r.category,
          vendor: r.vendor,
          amountINR: r.amountPaise / 100,
          description: r.description,
          incurredAt: r.incurredAt.toISOString().slice(0, 10),
        })),
      });
    }

    if (dataset === "ATTENDANCE") {
      const rows = await prisma.attendanceRecord.findMany({
        where: baseWhere,
        select: { sessionDate: true, sessionType: true, status: true, resident: { select: { fullName: true } } },
        take: 200,
      });
      return NextResponse.json({
        dataset,
        columns: ["resident", "sessionDate", "sessionType", "status"],
        rows: rows.map((r) => ({
          resident: r.resident.fullName,
          sessionDate: r.sessionDate,
          sessionType: r.sessionType,
          status: r.status,
        })),
      });
    }

    const rows = await prisma.leavePass.findMany({
      where: baseWhere,
      select: { passCode: true, destination: true, status: true, resident: { select: { fullName: true } } },
      take: 200,
    });
    return NextResponse.json({
      dataset,
      columns: ["passCode", "resident", "destination", "status"],
      rows: rows.map((r) => ({
        passCode: r.passCode,
        resident: r.resident.fullName,
        destination: r.destination,
        status: r.status,
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
