import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordPayment } from "@/lib/services/billing";

const paymentSchema = z.object({
  residentId: z.string().min(1),
  invoiceId: z.string().optional(),
  amountPaise: z.number().int().positive(),
  method: z.enum(["UPI", "CASH", "BANK_TRANSFER", "CARD"]),
  referenceNo: z.string().max(100).optional(),
  idempotencyKey: z.string().min(4).max(120).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const { searchParams } = new URL(req.url);
    const residentId = searchParams.get("residentId");

    const payments = await prisma.payment.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(residentId ? { residentId } : {}),
      },
      include: {
        resident: { select: { id: true, fullName: true } },
        invoice: { select: { id: true, billingPeriod: true } },
      },
      orderBy: { paidAt: "desc" },
    });

    return NextResponse.json({ payments });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = paymentSchema.parse(body);

    const idempotencyKey =
      data.idempotencyKey ?? `PAY:${data.residentId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

    const result = await recordPayment({
      organizationId: user.organizationId,
      actorId: user.userId,
      residentId: data.residentId,
      invoiceId: data.invoiceId,
      amountPaise: data.amountPaise,
      method: data.method,
      referenceNo: data.referenceNo,
      idempotencyKey,
    });

    return NextResponse.json(result, { status: result.duplicate ? 200 : 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
