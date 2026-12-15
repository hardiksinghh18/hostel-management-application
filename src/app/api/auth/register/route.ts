import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { strongPasswordSchema } from "@/lib/validations";

const registerSchema = z.object({
  organizationName: z.string().min(2).max(100),
  mode: z.enum(["PG", "PRIVATE_HOSTEL", "COLLEGE", "CO_LIVING"]).default("PRIVATE_HOSTEL"),
  name: z.string().min(2).max(80),
  email: z.string().email(),
  phone: z.string().min(8).max(20).optional(),
  password: strongPasswordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const data = registerSchema.parse(body);

    const existing = await prisma.user.findUnique({ where: { email: data.email.toLowerCase() } });
    if (existing) {
      throw new ApiError(409, "An account with this email already exists", "EMAIL_EXISTS");
    }

    const slugBase = data.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;
    const passwordHash = await hashPassword(data.password);

    const { org, user } = await prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: data.organizationName,
          slug,
          mode: data.mode,
        },
      });

      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          email: data.email.toLowerCase(),
          passwordHash,
          name: data.name,
          phone: data.phone,
          role: "OWNER",
        },
      });

      await recordAuditLog(
        {
          organizationId: org.id,
          actorId: user.id,
          action: "ORG_REGISTERED",
          entityType: "Organization",
          entityId: org.id,
          metadata: { mode: org.mode },
        },
        tx
      );

      return { org, user };
    });

    const sessionUser = {
      userId: user.id,
      organizationId: org.id,
      propertyId: null,
      role: user.role,
      email: user.email,
      name: user.name,
    };

    await setSessionCookie(sessionUser);

    return NextResponse.json(
      { user: sessionUser, organization: org },
      { status: 201 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}
