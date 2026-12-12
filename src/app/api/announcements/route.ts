import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createAnnouncementSchema = z.object({
  propertyId: z.string().optional(),
  title: z.string().min(3).max(120),
  body: z.string().min(5).max(1000),
});

export async function GET() {
  try {
    const user = await requireAuth();

    const announcements = await prisma.announcement.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { OR: [{ propertyId: user.propertyId }, { propertyId: null }] } : {}),
      },
      include: { property: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });

    return NextResponse.json({ announcements });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = createAnnouncementSchema.parse(body);

    const announcement = await prisma.$transaction(async (tx) => {
      const a = await tx.announcement.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId ?? null,
          title: data.title,
          body: data.body,
          createdById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "ANNOUNCEMENT_POSTED",
          entityType: "Announcement",
          entityId: a.id,
          metadata: { title: a.title },
        },
        tx
      );

      return a;
    });

    return NextResponse.json({ announcement }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
