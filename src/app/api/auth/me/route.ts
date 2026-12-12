import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/rbac";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-error";

export async function GET() {
  try {
    const session = await requireAuth();
    const organization = await prisma.organization.findUnique({
      where: { id: session.organizationId },
      select: { id: true, name: true, slug: true, mode: true },
    });

    return NextResponse.json({ user: session, organization });
  } catch (err) {
    return handleApiError(err);
  }
}
