import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { AppShell } from "@/components/AppShell";

export default async function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: session.userId },
    select: {
      isActive: true,
      role: true,
      organizationId: true,
      propertyId: true,
      organization: { select: { name: true, mode: true } },
    },
  });

  if (!dbUser || !dbUser.isActive) {
    redirect("/login");
  }

  return (
    <AppShell
      user={{
        ...session,
        role: dbUser.role,
        organizationId: dbUser.organizationId,
        propertyId: dbUser.propertyId,
      }}
      orgName={dbUser.organization.name}
      orgMode={dbUser.organization.mode}
    >
      {children}
    </AppShell>
  );
}
