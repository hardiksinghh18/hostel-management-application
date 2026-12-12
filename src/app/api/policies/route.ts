import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const policySchema = z.object({
  noticePeriodDays: z.coerce.number().int().min(0).max(180),
  defaultDepositPaise: z.coerce.number().int().min(0),
  requireGuardianForLeave: z.boolean(),
  supportPhone: z.string().max(25).optional(),
  supportEmail: z.string().email().optional().or(z.literal("")),
  brandTagline: z.string().max(120).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const policy = await prisma.organizationPolicy.findUnique({
      where: { organizationId: user.organizationId },
    });

    return NextResponse.json({
      policy: policy ?? {
        organizationId: user.organizationId,
        noticePeriodDays: 30,
        defaultDepositPaise: 1000000,
        requireGuardianForLeave: false,
        supportPhone: "",
        supportEmail: "",
        brandTagline: "",
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = policySchema.parse(body);

    const policy = await prisma.$transaction(async (tx) => {
      const p = await tx.organizationPolicy.upsert({
        where: { organizationId: user.organizationId },
        update: {
          ...data,
          supportEmail: data.supportEmail || null,
        },
        create: {
          organizationId: user.organizationId,
          ...data,
          supportEmail: data.supportEmail || null,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "ORGANIZATION_POLICY_UPDATED",
          entityType: "OrganizationPolicy",
          entityId: p.id,
          metadata: { noticePeriodDays: p.noticePeriodDays },
        },
        tx
      );

      return p;
    });

    return NextResponse.json({ policy });
  } catch (err) {
    return handleApiError(err);
  }
}
