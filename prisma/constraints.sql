-- PostgreSQL partial unique indexes to guarantee atomic bed allocation
-- and prevent overlapping active stays at the database engine level.

CREATE UNIQUE INDEX IF NOT EXISTS "stay_one_active_bed"
ON "StayAllocation" ("bedId")
WHERE status IN ('RESERVED', 'ACTIVE');

CREATE UNIQUE INDEX IF NOT EXISTS "stay_one_active_resident"
ON "StayAllocation" ("residentId")
WHERE status IN ('RESERVED', 'ACTIVE');
