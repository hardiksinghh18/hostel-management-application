import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const uploadDocSchema = z.object({
  docType: z.enum(["AADHAAR", "PAN", "PASSPORT", "AGREEMENT", "OTHER"]),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.string().trim().min(3).max(100),
  fileSizeBytes: z.number().int().positive().max(2 * 1024 * 1024, "Max file size is 2MB"),
  contentBase64: z.string().min(1),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "RESIDENT"]);
    const { id: residentId } = await context.params;
    const docId = new URL(req.url).searchParams.get("docId");

    const resident = await prisma.resident.findUnique({ where: { id: residentId } });
    if (!resident) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, resident.organizationId);

    if (user.role === "RESIDENT" && resident.userId !== user.userId) {
      throw new ApiError(403, "Cannot access another resident's documents", "FORBIDDEN");
    }

    if (docId) {
      const document = await prisma.residentDocument.findUnique({
        where: { id: docId },
        select: {
          id: true,
          residentId: true,
          organizationId: true,
          docType: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          contentBase64: true,
          createdAt: true,
        },
      });
      if (!document || document.residentId !== residentId || document.organizationId !== user.organizationId) {
        throw new ApiError(404, "Document not found", "NOT_FOUND");
      }
      return NextResponse.json({ document });
    }

    const documents = await prisma.residentDocument.findMany({
      where: { organizationId: user.organizationId, residentId },
      select: {
        id: true,
        docType: true,
        fileName: true,
        mimeType: true,
        fileSizeBytes: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ documents });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id: residentId } = await context.params;

    const resident = await prisma.resident.findUnique({ where: { id: residentId } });
    if (!resident) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, resident.organizationId);

    const body = await req.json();
    const data = uploadDocSchema.parse(body);

    const doc = await prisma.$transaction(async (tx) => {
      const created = await tx.residentDocument.create({
        data: {
          organizationId: user.organizationId,
          residentId,
          docType: data.docType,
          fileName: data.fileName,
          mimeType: data.mimeType,
          fileSizeBytes: data.fileSizeBytes,
          contentBase64: data.contentBase64,
          uploadedById: user.userId,
        },
        select: {
          id: true,
          docType: true,
          fileName: true,
          mimeType: true,
          fileSizeBytes: true,
          createdAt: true,
        },
      });

      if (data.docType === "AGREEMENT") {
        await tx.resident.update({
          where: { id: residentId },
          data: { agreementSigned: true },
        });
      }

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "RESIDENT_DOCUMENT_UPLOADED",
          entityType: "ResidentDocument",
          entityId: created.id,
          metadata: { residentId, docType: data.docType, fileName: data.fileName },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ document: doc }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id: residentId } = await context.params;
    const docId = new URL(req.url).searchParams.get("docId");
    if (!docId) throw new ApiError(400, "docId query param is required", "VALIDATION_ERROR");

    const doc = await prisma.residentDocument.findUnique({ where: { id: docId } });
    if (!doc || doc.residentId !== residentId) throw new ApiError(404, "Document not found", "NOT_FOUND");
    assertOrgScope(user, doc.organizationId);

    await prisma.residentDocument.delete({ where: { id: docId } });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
