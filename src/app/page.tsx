import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";

export default async function HomePage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  if (session.role === "RESIDENT") {
    redirect("/portal");
  }
  if (session.role === "GUARDIAN") {
    redirect("/guardian");
  }
  if (session.role === "WARDEN" || session.role === "SECURITY") {
    redirect("/supervision");
  }
  if (session.role === "MESS_STAFF" || session.role === "HOUSEKEEPING") {
    redirect("/facilities");
  }
  redirect("/dashboard");
}
