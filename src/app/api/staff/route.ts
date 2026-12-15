import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { strongPasswordSchema } from "@/lib/validations";

const createStaffSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().min(8).max(20).optional(),
  role: z.enum(["ADMIN", "ACCOUNTANT", "MAINTENANCE"]),
  propertyId: z.string().nullable().optional(),
  password: strongPasswordSchema,
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const staff = await prisma.user.findMany({
      where: {
        organizationId: user.organizationId,
        role: { not: "RESIDENT" },
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        propertyId: true,
        isActive: true,
        createdAt: true,
        scopedProperty: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ staff });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = createStaffSchema.parse(body);

    if (data.propertyId) {
      const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
      if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
      assertOrgScope(user, prop.organizationId);
    }

    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) {
      throw new ApiError(409, "A user with this email already exists", "EMAIL_EXISTS");
    }

    const passwordHash = await hashPassword(data.password);

    const created = await prisma.$transaction(async (tx) => {
      const staff = await tx.user.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId ?? null,
          email: data.email.toLowerCase(),
          passwordHash,
          name: data.name,
          phone: data.phone,
          role: data.role,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          role: true,
          propertyId: true,
          isActive: true,
          createdAt: true,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "STAFF_CREATED",
          entityType: "User",
          entityId: staff.id,
          metadata: { role: staff.role, propertyId: staff.propertyId },
        },
        tx
      );

      return staff;
    });

    return NextResponse.json({ staff: created }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
