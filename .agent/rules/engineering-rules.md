# HostelOps AI Engineering Rules & Verification Guidelines

These rules governed how AI-assisted development was directed, constrained, and verified throughout this project:

1. **Multi-Tenancy & RBAC First**
   - Every API route must call `requireAuth()` and `requireRole(user, [...])`.
   - Every entity read/mutation must enforce `assertOrgScope(user, entity.organizationId)` and `assertPropertyScope(...)`.
   - Never fall back to hardcoded session secrets; fail fast if `AUTH_SECRET` is missing.

2. **Financial & State-Machine Integrity**
   - Store all money as integer **paise** (`1 INR = 100 paise`).
   - Wrap multi-step state changes in `prisma.$transaction(async (tx) => ...)` with row-level locks (`SELECT ... FOR UPDATE`) where concurrent updates can race.
   - Use deterministic `idempotencyKey` constraints on invoice generation and payment recording.
   - Always write an immutable `AuditLog` entry inside the same transaction.

3. **Validation & UI Safety**
   - Validate all API payloads and client forms with shared Zod schemas (`src/lib/validations.ts`).
   - Disable submit buttons during async mutations and send client-generated idempotency keys per payment submission.
   - Never render CTAs for actions the signed-in role is not authorized to perform.

4. **Mandatory Verification Before Completion**
   - `npm run lint` (`0` errors)
   - `npm test` (real PostgreSQL integration + HTTP RBAC/isolation suites, `0` failures)
   - `npx next build` (TypeScript + Next.js production bundle, `0` errors)
