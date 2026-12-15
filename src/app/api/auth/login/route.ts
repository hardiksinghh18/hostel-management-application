import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword, setSessionCookie } from "@/lib/auth";
import { handleApiError, ApiError } from "@/lib/api-error";
import { checkLoginRateLimit, recordLoginFailure, clearLoginRateLimit } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = loginSchema.parse(body);

    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";
    const rateKey = `${ip}:${email.toLowerCase()}`;
    const limit = checkLoginRateLimit(rateKey);
    if (!limit.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed login attempts. Try again in ${limit.retryAfterSec} seconds.`,
          code: "RATE_LIMITED",
        },
        {
          status: 429,
          headers: { "Retry-After": String(limit.retryAfterSec) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { organization: true },
    });

    if (!user) {
      recordLoginFailure(rateKey);
      throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    if (!user.isActive) {
      throw new ApiError(403, "Your account has been deactivated. Contact your administrator.", "ACCOUNT_INACTIVE");
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      recordLoginFailure(rateKey);
      throw new ApiError(401, "Invalid email or password", "INVALID_CREDENTIALS");
    }

    clearLoginRateLimit(rateKey);

    const sessionUser = {
      userId: user.id,
      organizationId: user.organizationId,
      propertyId: user.propertyId,
      role: user.role,
      email: user.email,
      name: user.name,
    };

    await setSessionCookie(sessionUser);

    return NextResponse.json({
      user: sessionUser,
      organization: {
        id: user.organization.id,
        name: user.organization.name,
        mode: user.organization.mode,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}
