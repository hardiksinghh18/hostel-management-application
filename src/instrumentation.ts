import { assertAuthSecretConfigured } from "@/lib/auth";

export async function register() {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  assertAuthSecretConfigured();
}
