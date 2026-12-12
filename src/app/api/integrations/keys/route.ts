import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const createKeySchema = z.object({
  name: z.string().trim().min(2).max(80),
});

const revokeKeySchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const keys = await prisma.apiKey.findMany({
      where: { organizationId: user.organizationId },
      select: { id: true, name: true, keyPrefix: true, isActive: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ keys });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const { name } = createKeySchema.parse(body);

    const rawKey = `hops_${crypto.randomBytes(24).toString("hex")}`;
    const keyPrefix = rawKey.slice(0, 12);
    const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");

    const apiKey = await prisma.apiKey.create({
      data: {
        organizationId: user.organizationId,
        name,
        keyPrefix,
        keyHash,
      },
      select: { id: true, name: true, keyPrefix: true, isActive: true, createdAt: true },
    });

    return NextResponse.json({ apiKey, rawKey }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const { id } = revokeKeySchema.parse(body);

    const existing = await prisma.apiKey.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "API key not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const apiKey = await prisma.apiKey.update({
      where: { id },
      data: { isActive: false },
      select: { id: true, name: true, keyPrefix: true, isActive: true },
    });

    return NextResponse.json({ apiKey });
  } catch (err) {
    return handleApiError(err);
  }
}
