import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const createAdmissionSchema = z.object({
  propertyId: z.string().min(1),
  applicantName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(8).max(20),
  email: z.string().trim().email().optional().or(z.literal("")),
  academicSession: z.string().trim().min(2).max(60),
  roomPreference: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "DORMITORY"]).default("DOUBLE"),
  notes: z.string().max(300).optional(),
});

const patchAdmissionSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["APPLIED", "WAITLISTED", "OFFERED", "ACCEPTED", "REJECTED", "EXPIRED"]),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const applications = await prisma.admissionApplication.findMany({
      where: { organizationId: user.organizationId },
      include: { property: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ applications });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = createAdmissionSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const application = await prisma.admissionApplication.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        applicantName: data.applicantName,
        phone: data.phone,
        email: data.email || null,
        academicSession: data.academicSession,
        roomPreference: data.roomPreference,
        notes: data.notes,
      },
    });

    return NextResponse.json({ application }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = patchAdmissionSchema.parse(body);

    const existing = await prisma.admissionApplication.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Application not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const application = await prisma.admissionApplication.update({
      where: { id: data.id },
      data: { status: data.status },
    });

    return NextResponse.json({ application });
  } catch (err) {
    return handleApiError(err);
  }
}
