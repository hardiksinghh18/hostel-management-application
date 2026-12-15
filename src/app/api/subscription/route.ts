import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { PLAN_QUOTAS } from "@/lib/subscription";

const updateSubSchema = z.object({
  plan: z.enum(["STARTER", "GROWTH", "ENTERPRISE"]).optional(),
  subscriptionStatus: z.enum(["TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED"]).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const [org, propertyCount, bedCount] = await Promise.all([
      prisma.organization.findUnique({
        where: { id: user.organizationId },
        select: {
          plan: true,
          subscriptionStatus: true,
          maxProperties: true,
          maxBeds: true,
          trialEndsAt: true,
        },
      }),
      prisma.property.count({ where: { organizationId: user.organizationId, isArchived: false } }),
      prisma.bed.count({ where: { property: { organizationId: user.organizationId, isArchived: false } } }),
    ]);

    return NextResponse.json({
      subscription: org,
      usage: { properties: propertyCount, beds: bedCount },
      plans: PLAN_QUOTAS,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER"]);

    const body = await req.json();
    const data = updateSubSchema.parse(body);

    const quota = data.plan ? PLAN_QUOTAS[data.plan] : null;
    const updated = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.update({
        where: { id: user.organizationId },
        data: {
          ...(data.plan ? { plan: data.plan, maxProperties: quota!.maxProperties, maxBeds: quota!.maxBeds } : {}),
          ...(data.subscriptionStatus ? { subscriptionStatus: data.subscriptionStatus } : {}),
        },
        select: {
          plan: true,
          subscriptionStatus: true,
          maxProperties: true,
          maxBeds: true,
          trialEndsAt: true,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "SUBSCRIPTION_UPDATED",
          entityType: "Organization",
          entityId: user.organizationId,
          metadata: data,
        },
        tx
      );
      return org;
    });

    return NextResponse.json({ subscription: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
