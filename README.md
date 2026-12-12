# HostelOps — Hostel & PG Management Platform

An end-to-end, multi-tenant residential accommodation operations and financial ledger platform built with **Next.js (App Router, TypeScript)**, **Tailwind CSS**, **Prisma ORM**, and **Supabase PostgreSQL**.

Built as a production-grade **Phase 1 Commercial MVP** distilled from the Hostel Management Application PRD.

---

## Key Backend Engineering Highlights

1. **Multi-Tenancy & Deny-by-Default RBAC (`src/lib/rbac.ts`, `src/lib/auth.ts`)**
   - Every query and mutation enforces server-side authentication (`requireAuth`), role checks (`requireRole`), organization isolation (`assertOrgScope`), and optional property-level scoping (`assertPropertyScope`).
   - Supports immediate session revocation (`User.isActive` verified on every request).
   - Roles: `OWNER`, `ADMIN`, `ACCOUNTANT`, `MAINTENANCE`, `RESIDENT`.

2. **Atomic Bed Allocation & Transfers (`src/lib/services/allocation.ts`, `prisma/constraints.sql`)**
   - Uses conditional atomic updates (`status: VACANT -> OCCUPIED`) inside `prisma.$transaction`, backed by **PostgreSQL partial unique indexes** (`stay_one_active_bed`, `stay_one_active_resident`) so concurrent allocation requests can never double-book a bed.
   - Transfers atomically close the previous stay, set the old bed to `CLEANING` (excluding it from sellable capacity until cleaned), and open the new stay.

3. **Idempotent Billing, Append-Only Ledger & Deposit Settlement (`src/lib/services/billing.ts`)**
   - All monetary amounts are stored in **integer paise** (`1 INR = 100 paise`) to eliminate floating-point rounding bugs.
   - Monthly invoice generation uses deterministic idempotency keys (`INV:<stayId>:<YYYY-MM>`) so re-running billing creates zero duplicates.
   - Payments support partial/full settlements and idempotency keys.
   - Checkout settlement itemizes deductions against the held security deposit, blocks deductions exceeding the deposit, prevents duplicate refunds, closes the stay, and releases the bed to `CLEANING`.

4. **Bulk CSV Migration with Dry-Run (`src/app/api/residents/import/route.ts`)**
   - Validates rows, detects duplicate phone numbers, and previews changes in `dryRun: true` mode before committing.

5. **Immutable Audit Trail (`src/lib/audit.ts`, `/audit`)**
   - Records actor, action, entity, and metadata for all sensitive state transitions.

---

## Phased Development & Scope Decisions

The full PRD defines 41 features across 4 phases. To deliver a thoroughly tested, production-ready system end-to-end:

- **Phase 0:** Next.js 16 + TypeScript + Prisma schema + Supabase PostgreSQL + partial unique indexes.
- **Phase 1:** Auth, multi-tenant RBAC, staff access revocation, Property/Room/Bed inventory & visual occupancy board.
- **Phase 2:** Resident onboarding, atomic bed allocation & transfer, bulk CSV migration with dry-run.
- **Phase 3:** Idempotent monthly billing, partial payments, append-only ledger, expenses, and checkout deposit settlement.
- **Phase 4:** Maintenance ticket workflow, announcements, reconciled Command Center dashboard, Resident Self-Service Portal, and Audit Log viewer.
- **Phase 5:** Realistic seed script (`prisma/seed.ts`) and 7 integration tests (`tests/backend-edge-cases.test.ts`).
- **Phase 6:** Production build verification, documentation, and Vercel deployment.

*Deferred to Phase 2/3 Roadmap (per PRD):* Guardian/Parent portal, attendance/roll calls, mess/meal management, utility meter OCR, offline sync, and SSO.

---

## Demo Credentials (Seeded Organization: Sunrise Hostels & PG)

All demo accounts use password: **`Password123!`** (and are available via 1-click **Quick Demo Login** on `/login`):

| Role | Email | Access Scope |
|---|---|---|
| **Owner** | `owner@sunrisehostels.in` | Full portfolio, staff, finance, audit logs |
| **Admin / Warden** | `admin@sunrisehostels.in` | Properties, beds, residents, billing, tickets |
| **Accountant** | `accounts@sunrisehostels.in` | Invoices, payments, ledger, checkout, expenses |
| **Maintenance** | `maintenance@sunrisehostels.in` | Assigned property tickets & bed repair states |
| **Resident** | `aarav.sharma@student.in` | Resident Portal (own room, dues, ledger, tickets) |

---

## Automated Edge-Case Tests

Run the Vitest integration suite:
```bash
npm test
```

Verified scenarios in `tests/backend-edge-cases.test.ts`:
1. Multi-tenant isolation & role-based access denial (`403 Forbidden`).
2. Rejection of bed allocation when bed is in `MAINTENANCE`.
3. Concurrent bed allocation race condition (`Promise.allSettled` → 1 winner, 1 `409 Conflict`).
4. Atomic bed transfer (closes old stay, marks old bed `CLEANING`, opens new stay).
5. Idempotent monthly invoice generation (re-run produces 0 duplicates).
6. Idempotent partial payment recording without duplicate ledger postings.
7. Checkout deposit settlement (`₹10,000 - ₹2,000 = ₹8,000`), over-deduction rejection, and duplicate refund prevention.

---

## Local Setup & Deployment

1. Copy `.env.example` to `.env` and configure `DATABASE_URL`, `DIRECT_URL` (Supabase), and `AUTH_SECRET`.
2. Install & push schema:
   ```bash
   npm install
   npx prisma generate
   npx prisma db push
   npx prisma db execute --file prisma/constraints.sql --schema prisma/schema.prisma
   npm run db:seed
   ```
3. Run locally:
   ```bash
   npm run dev
   ```
4. Deploy to **Vercel**: connect this GitHub repository, set `DATABASE_URL`, `DIRECT_URL`, and `AUTH_SECRET` in Vercel Environment Variables, and deploy.
