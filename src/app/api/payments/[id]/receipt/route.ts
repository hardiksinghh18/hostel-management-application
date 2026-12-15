import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { formatINR } from "@/lib/currency";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT", "RESIDENT"]);
    const { id } = await context.params;

    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        organization: { select: { name: true } },
        property: { select: { name: true, address: true, city: true } },
        resident: { select: { id: true, userId: true, fullName: true, phone: true, email: true } },
        invoice: { select: { billingPeriod: true, description: true, amountPaise: true, paidPaise: true } },
      },
    });

    if (!payment) throw new ApiError(404, "Payment receipt not found", "NOT_FOUND");
    assertOrgScope(user, payment.organizationId);

    if (user.role === "RESIDENT" && payment.resident.userId !== user.userId) {
      throw new ApiError(403, "Cannot access another resident's receipt", "FORBIDDEN");
    }

    const receiptNo = payment.receiptNumber || `RCPT-${payment.id.slice(-8).toUpperCase()}`;
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Payment Receipt ${receiptNo}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 40px auto; max-width: 640px; color: #18181b; }
    .card { border: 1px solid #e4e4e7; border-radius: 12px; padding: 28px; }
    .header { display: flex; justify-content: space-between; border-bottom: 1px solid #e4e4e7; padding-bottom: 16px; margin-bottom: 20px; }
    .muted { color: #71717a; font-size: 13px; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px dashed #e4e4e7; font-size: 14px; }
    .total { font-size: 18px; font-weight: 700; margin-top: 16px; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <h2 style="margin:0">${payment.organization.name}</h2>
        <div class="muted">${payment.property.name} • ${payment.property.address}, ${payment.property.city}</div>
      </div>
      <div style="text-align:right">
        <div style="font-weight:700">RECEIPT</div>
        <div class="muted">${receiptNo}</div>
      </div>
    </div>
    <div class="row"><span class="muted">Resident</span><span>${payment.resident.fullName} (${payment.resident.phone})</span></div>
    <div class="row"><span class="muted">Paid At</span><span>${new Date(payment.paidAt).toLocaleString("en-IN")}</span></div>
    <div class="row"><span class="muted">Method</span><span>${payment.method}${payment.referenceNo ? ` (${payment.referenceNo})` : ""}</span></div>
    ${payment.invoice ? `<div class="row"><span class="muted">Invoice</span><span>${payment.invoice.description}</span></div>` : ""}
    ${payment.excessCreditPaise > 0 ? `<div class="row"><span class="muted">Excess Retained as Credit</span><span>${formatINR(payment.excessCreditPaise)}</span></div>` : ""}
    <div class="total"><span>Amount Paid</span><span>${formatINR(payment.amountPaise)}</span></div>
  </div>
</body>
</html>`;

    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Disposition": `attachment; filename="${receiptNo}.html"`,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
