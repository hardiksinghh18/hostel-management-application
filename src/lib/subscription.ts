import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import type { SubscriptionPlan } from "@prisma/client";

export const PLAN_QUOTAS: Record<
  SubscriptionPlan,
  { label: string; maxProperties: number; maxBeds: number; monthlyPriceInr: number }
> = {
  STARTER: { label: "Starter", maxProperties: 3, maxBeds: 100, monthlyPriceInr: 1999 },
  GROWTH: { label: "Growth", maxProperties: 10, maxBeds: 300, monthlyPriceInr: 4999 },
  ENTERPRISE: { label: "Enterprise", maxProperties: 100, maxBeds: 5000, monthlyPriceInr: 14999 },
};

export async function assertPropertyQuota(organizationId: string) {
  const [org, activeProperties] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { plan: true, subscriptionStatus: true, maxProperties: true },
    }),
    prisma.property.count({ where: { organizationId, isArchived: false } }),
  ]);

  if (!org) throw new ApiError(404, "Organization not found", "NOT_FOUND");
  if (org.subscriptionStatus === "CANCELLED" || org.subscriptionStatus === "PAST_DUE") {
    throw new ApiError(
      402,
      `Subscription is ${org.subscriptionStatus}. Renew your plan to add properties.`,
      "SUBSCRIPTION_INACTIVE"
    );
  }
  if (activeProperties >= org.maxProperties) {
    throw new ApiError(
      403,
      `Property quota reached (${activeProperties}/${org.maxProperties} on ${org.plan} plan). Upgrade your subscription.`,
      "QUOTA_EXCEEDED"
    );
  }
}

export async function assertBedQuota(organizationId: string, additionalBeds: number) {
  const [org, currentBeds] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { plan: true, subscriptionStatus: true, maxBeds: true },
    }),
    prisma.bed.count({ where: { property: { organizationId, isArchived: false } } }),
  ]);

  if (!org) throw new ApiError(404, "Organization not found", "NOT_FOUND");
  if (org.subscriptionStatus === "CANCELLED" || org.subscriptionStatus === "PAST_DUE") {
    throw new ApiError(
      402,
      `Subscription is ${org.subscriptionStatus}. Renew your plan to add rooms/beds.`,
      "SUBSCRIPTION_INACTIVE"
    );
  }
  if (currentBeds + additionalBeds > org.maxBeds) {
    throw new ApiError(
      403,
      `Bed quota exceeded (${currentBeds} + ${additionalBeds} > ${org.maxBeds} on ${org.plan} plan). Upgrade your subscription.`,
      "QUOTA_EXCEEDED"
    );
  }
}
