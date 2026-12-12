import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const linkGuardianSchema = z.object({
  residentId: z.string().min(1),
  guardianName: z.string().trim().min(2).max(80),
  guardianEmail: z.string().trim().email(),
  guardianPhone: z.string().trim().min(8).max(20).optional(),
  relationship: z.string().trim().min(2).max(40).default("Parent"),
});

const revokeSchema = z.object({
  linkId: z.string().min(1),
  isRevoked: z.boolean(),
});

/**
 * FR-22: Parent & Guardian Portal + Link Management.
 */
export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "GUARDIAN"]);

    if (user.role === "GUARDIAN") {
      const links = await prisma.guardianLink.findMany({
        where: {
          organizationId: user.organizationId,
          guardianUserId: user.userId,
          isRevoked: false,
        },
        include: {
          resident: {
            include: {
              property: { select: { name: true } },
              stays: {
                where: { status: "ACTIVE" },
                take: 1,
                include: { bed: { select: { bedCode: true } } },
              },
              invoices: { orderBy: { createdAt: "desc" }, take: 5 },
              leavePasses: { orderBy: { createdAt: "desc" }, take: 10 },
              attendanceRecords: { orderBy: { sessionDate: "desc" }, take: 10 },
            },
          },
        },
      });
      return NextResponse.json({ links });
    }

    const links = await prisma.guardianLink.findMany({
      where: { organizationId: user.organizationId },
      include: {
        guardian: { select: { id: true, name: true, email: true, phone: true } },
        resident: { select: { id: true, fullName: true, phone: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ links });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = linkGuardianSchema.parse(body);

    const resident = await prisma.resident.findUnique({ where: { id: data.residentId } });
    if (!resident) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, resident.organizationId);

    const link = await prisma.$transaction(async (tx) => {
      let guardianUser = await tx.user.findUnique({
        where: { email: data.guardianEmail.toLowerCase() },
      });

      if (!guardianUser) {
        const passwordHash = await hashPassword("Password123!");
        guardianUser = await tx.user.create({
          data: {
            organizationId: user.organizationId,
            email: data.guardianEmail.toLowerCase(),
            passwordHash,
            name: data.guardianName,
            phone: data.guardianPhone,
            role: "GUARDIAN",
          },
        });
      }

      const created = await tx.guardianLink.create({
        data: {
          organizationId: user.organizationId,
          guardianUserId: guardianUser.id,
          residentId: resident.id,
          relationship: data.relationship,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "GUARDIAN_LINKED",
          entityType: "GuardianLink",
          entityId: created.id,
          metadata: { residentId: resident.id, guardianEmail: guardianUser.email },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ link }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = revokeSchema.parse(body);

    const existing = await prisma.guardianLink.findUnique({ where: { id: data.linkId } });
    if (!existing) throw new ApiError(404, "Guardian link not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const updated = await prisma.$transaction(async (tx) => {
      const l = await tx.guardianLink.update({
        where: { id: data.linkId },
        data: { isRevoked: data.isRevoked },
      });
      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: data.isRevoked ? "GUARDIAN_REVOKED" : "GUARDIAN_RESTORED",
          entityType: "GuardianLink",
          entityId: data.linkId,
        },
        tx
      );
      return l;
    });

    return NextResponse.json({ link: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
