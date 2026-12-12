import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createEnquirySchema = z.object({
  propertyId: z.string().min(1),
  prospectName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().optional().or(z.literal("")),
  preferredMoveIn: z.string().max(40).optional(),
  notes: z.string().max(300).optional(),
});

const patchEnquirySchema = z.object({
  id: z.string().min(1),
  status: z.enum(["NEW", "CONTACTED", "VISITED", "CONVERTED", "CLOSED"]).optional(),
  convertToResident: z.boolean().optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const enquiries = await prisma.vacancyEnquiry.findMany({
      where: { organizationId: user.organizationId },
      include: { property: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ enquiries });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = createEnquirySchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const enquiry = await prisma.vacancyEnquiry.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        prospectName: data.prospectName,
        phone: data.phone,
        email: data.email || null,
        preferredMoveIn: data.preferredMoveIn,
        notes: data.notes,
      },
    });

    return NextResponse.json({ enquiry }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

/**
 * FR-31: Lead converts to Resident without duplicate entry.
 */
export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = patchEnquirySchema.parse(body);

    const existing = await prisma.vacancyEnquiry.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Enquiry not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    if (data.convertToResident) {
      const result = await prisma.$transaction(async (tx) => {
        const dup = await tx.resident.findUnique({
          where: {
            organizationId_phone: {
              organizationId: user.organizationId,
              phone: existing.phone,
            },
          },
        });
        if (dup) {
          throw new ApiError(409, "A resident with this phone already exists", "RESIDENT_EXISTS");
        }

        const resident = await tx.resident.create({
          data: {
            organizationId: user.organizationId,
            propertyId: existing.propertyId,
            fullName: existing.prospectName,
            phone: existing.phone,
            email: existing.email,
            emergencyContactName: "Pending",
            emergencyContactPhone: existing.phone,
            status: "PROSPECT",
          },
        });

        const enquiry = await tx.vacancyEnquiry.update({
          where: { id: existing.id },
          data: { status: "CONVERTED" },
        });

        await recordAuditLog(
          {
            organizationId: user.organizationId,
            actorId: user.userId,
            action: "LEAD_CONVERTED_TO_RESIDENT",
            entityType: "VacancyEnquiry",
            entityId: enquiry.id,
            metadata: { residentId: resident.id },
          },
          tx
        );

        return { enquiry, resident };
      });
      return NextResponse.json(result);
    }

    const enquiry = await prisma.vacancyEnquiry.update({
      where: { id: data.id },
      data: { ...(data.status ? { status: data.status } : {}) },
    });
    return NextResponse.json({ enquiry });
  } catch (err) {
    return handleApiError(err);
  }
}
