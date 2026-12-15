# HostelOps — PRD Requirements Mapping & AI Workflow

## 1. PRD Functional Requirements Mapping (`FR-01` – `FR-38`)

| ID | Requirement | Status | Implementation & Verification |
| --- | --- | --- | --- |
| `FR-01` | Multi-org onboarding & modes (`PG`, `PRIVATE_HOSTEL`, `COLLEGE`, `CO_LIVING`) | **Done** | `/api/auth/register`, `Organization` model |
| `FR-02` | RBAC, staff accounts, immediate session revocation | **Done** | `src/lib/rbac.ts`, `src/lib/auth.ts`, `/api/staff`, `/api/staff/[id]` |
| `FR-03` | Property, room, bed inventory (`VACANT`, `RESERVED`, `OCCUPIED`, `CLEANING`, `MAINTENANCE`) | **Done** | `/api/properties`, `/api/properties/[id]/rooms`, `/api/beds/[id]` |
| `FR-04` | Resident onboarding, KYC status, document & agreement uploads | **Done** | `/api/residents`, `/api/residents/[id]`, `/api/residents/[id]/documents` |
| `FR-05` | Bulk CSV import with dry-run preview, quoted CSV, in-file duplicate check, batch idempotency | **Done** | `/api/residents/import`, `ImportBatch` model |
| `FR-06` | Reservations with hold expiry, explicit check-in, atomic bed allocation & transfer | **Done** | `src/lib/services/allocation.ts`, `/api/stays/reserve`, `/api/stays/[id]/check-in`, `/api/stays/allocate`, `/api/stays/[id]/transfer` |
| `FR-07` | Monthly billing with mid-month proration, concessions/discounts, late fees, transfer billing adjustment | **Done** | `src/lib/services/billing.ts`, `/api/invoices/generate`, `/api/invoices/[id]/discount`, `/api/invoices/late-fees` |
| `FR-08` | Idempotent payments, row-locked invoice updates, overpayment credit, downloadable HTML receipts | **Done** | `recordPayment` (`SELECT ... FOR UPDATE`), `/api/payments`, `/api/payments/[id]/receipt` |
| `FR-09` | Append-only financial ledger & expense tracking | **Done** | `LedgerEntry`, `/api/ledger`, `/api/expenses` |
| `FR-10` | Checkout settlement: notice period enforcement, dues netting, Maker-Checker approval | **Done** | `settleCheckoutAndDeposit`, `finalizeDepositRefund`, `/api/stays/[id]/notice`, `/api/stays/[id]/checkout`, `/api/approvals` |
| `FR-11`–`FR-14` | Command Center KPIs, announcements, audit trail, resident portal | **Done** | `/api/dashboard`, `/api/announcements`, `/api/audit`, `/api/portal` |
| `FR-15`–`FR-16` | Maintenance ticketing (reopen only when `RESOLVED`) & CSV exports | **Done** | `/api/tickets`, `/api/tickets/[id]`, `/api/reports` |
| `FR-17` | Subscription plans (`STARTER`, `GROWTH`, `ENTERPRISE`), quotas & status enforcement | **Done** | `src/lib/subscription.ts`, `/api/subscription`, quota checks in property/room creation |
| `FR-18`–`FR-22` | Attendance roll calls, single-use gate passes, visitor desk, safeguarding, guardian portal | **Done** | `/api/attendance`, `/api/leave-passes*`, `/api/visitors*`, `/api/safeguarding`, `/api/guardian` |
| `FR-23`–`FR-27` | Mess menus/opt-ins, utility meter splits, assets, housekeeping turnover, inspections | **Done** | `/api/mess`, `/api/utilities`, `/api/assets`, `/api/housekeeping`, `/api/inspections` |
| `FR-28`–`FR-35` | Shift handover, health records, admissions, vacancy leads, Maker-Checker, API keys | **Done** | `/api/shifts`, `/api/health`, `/api/admissions`, `/api/enquiries`, `/api/approvals`, `/api/integrations/keys` |
| `FR-36`–`FR-38` | Sellable-normalized benchmarks, org policies, conflict-free amenities, feedback, roommate prefs | **Done** | `/api/analytics`, `/api/policies`, `/api/amenities`, `/api/feedback`, `/api/preferences` |

---

## 2. Key Engineering Assumptions

- **Currency:** All money is stored as integer **paise** (`1 INR = 100 paise`) to eliminate floating-point rounding drift.
- **Proration:** Monthly proration uses actual calendar days in the target `YYYY-MM` billing period (`remainingDays / totalDaysInMonth`).
- **Reservations vs. Occupancy:** Reserving a bed sets `Bed.status = RESERVED` (`StayAllocation.status = RESERVED` with `holdExpiresAt`), and does **not** count as occupancy until explicit check-in (`ACTIVE` / `OCCUPIED`).
- **Document Storage:** Uploaded KYC/agreement files (up to 2 MB) are stored in PostgreSQL (`ResidentDocument.contentBase64`) so deployments on Vercel + Supabase work with zero external object-storage setup.
- **Rate Limiting:** Login rate limiting uses an in-memory sliding window per `IP + email` (10 failures / 15 min) suitable for single-region serverless instances; for multi-region scale, swap the store in `src/lib/rate-limit.ts` to Redis/Upstash.

---

## 3. AI-Assisted Development & Verification Process

- **Phased Execution:** Built incrementally (`phase-0` foundation → `phase-1` core inventory/billing → `phase-2` supervision/facilities → `phase-3` analytics/community → hardening).
- **Guardrails & Verification:**
  - Every mutation is wrapped in `prisma.$transaction` with `recordAuditLog(..., tx)` and Zod validation (`src/lib/validations.ts`).
  - Critical invariants (concurrency, idempotency, cross-tenant isolation, RBAC) are verified with automated Vitest integration tests (`tests/*.test.ts`) against live PostgreSQL, plus `npm run lint` and `npx next build`.
