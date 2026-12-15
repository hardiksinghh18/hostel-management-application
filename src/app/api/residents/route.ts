import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/auth";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { allocateBed } from "@/lib/services/allocation";
import { strongPasswordSchema } from "@/lib/validations";

const createResidentSchema = z.object({
  propertyId: z.string().min(1),
  fullName: z.string().min(2).max(100),
  phone: z.string().min(8).max(20),
  email: z.string().email().optional().or(z.literal("")),
  emergencyContactName: z.string().min(2).max(100),
  emergencyContactPhone: z.string().min(8).max(20),
  idDocType: z.string().max(40).optional(),
  idDocNumberMasked: z.string().max(30).optional(),
  kycStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]).default("PENDING"),
  agreementSigned: z.boolean().default(false),
  createPortalLogin: z.boolean().default(false),
  portalPassword: strongPasswordSchema.optional(),
  bedId: z.string().optional(),
});

const residentQuerySchema = z.object({
  propertyId: z.string().min(1).optional(),
  status: z.enum(["PROSPECT", "ACTIVE", "NOTICE", "CHECKED_OUT"]).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN", "SAFEGUARDING"]);

    const { searchParams } = new URL(req.url);
    const { propertyId, status } = residentQuerySchema.parse({
      propertyId: searchParams.get("propertyId") || undefined,
      status: searchParams.get("status") || undefined,
    });

    const residents = await prisma.resident.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : propertyId ? { propertyId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        property: { select: { id: true, name: true } },
        stays: {
          where: { status: { in: ["ACTIVE", "RESERVED"] } },
          take: 1,
          include: {
            bed: {
              select: { id: true, bedCode: true, room: { select: { roomNumber: true } } },
            },
          },
        },
        documents: {
          select: {
            id: true,
            docType: true,
            fileName: true,
            mimeType: true,
            fileSizeBytes: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ residents });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = createResidentSchema.parse(body);

    const property = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!property) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, property.organizationId);
    assertPropertyScope(user, property.id);

    const resident = await prisma.$transaction(async (tx) => {
      let portalUserId: string | null = null;
      if (data.createPortalLogin && data.email) {
        const existingUser = await tx.user.findUnique({
          where: { email: data.email.toLowerCase() },
        });
        if (existingUser) {
          throw new ApiError(409, "A user with this email already exists", "EMAIL_EXISTS");
        }
        const passwordHash = await hashPassword(data.portalPassword || "Password123!");
        const portalUser = await tx.user.create({
          data: {
            organizationId: user.organizationId,
            propertyId: data.propertyId,
            email: data.email.toLowerCase(),
            passwordHash,
            name: data.fullName,
            phone: data.phone,
            role: "RESIDENT",
          },
        });
        portalUserId = portalUser.id;
      }

      const created = await tx.resident.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId,
          userId: portalUserId,
          fullName: data.fullName,
          phone: data.phone,
          email: data.email || null,
          emergencyContactName: data.emergencyContactName,
          emergencyContactPhone: data.emergencyContactPhone,
          idDocType: data.idDocType || null,
          idDocNumberMasked: data.idDocNumberMasked || null,
          kycStatus: data.kycStatus,
          agreementSigned: data.agreementSigned,
          status: "PROSPECT",
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "RESIDENT_CREATED",
          entityType: "Resident",
          entityId: created.id,
          metadata: { fullName: created.fullName, phone: created.phone },
        },
        tx
      );

      return created;
    });

    let stay = null;
    if (data.bedId) {
      stay = await allocateBed({
        organizationId: user.organizationId,
        actorId: user.userId,
        residentId: resident.id,
        bedId: data.bedId,
      });
    }

    return NextResponse.json({ resident, stay }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
