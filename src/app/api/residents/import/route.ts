import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { rupeesToPaise } from "@/lib/currency";

const importSchema = z.object({
  propertyId: z.string().min(1),
  dryRun: z.boolean().default(true),
  csvText: z.string().min(1),
});

interface ParsedRow {
  line: number;
  fullName: string;
  phone: string;
  email: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  openingBalanceRupees: number;
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const { propertyId, dryRun, csvText } = importSchema.parse(body);

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, property.organizationId);
    assertPropertyScope(user, property.id);

    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      throw new ApiError(400, "CSV must include a header row and at least one data row", "INVALID_CSV");
    }

    // Expected columns: fullName,phone,email,emergencyContactName,emergencyContactPhone,openingBalanceRupees
    const validRows: ParsedRow[] = [];
    const invalidRows: { line: number; raw: string; reason: string }[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(",").map((c) => c.trim());
      const [fullName, phone, email = "", emergencyContactName = "", emergencyContactPhone = "", balStr = "0"] = cols;

      if (!fullName || fullName.length < 2) {
        invalidRows.push({ line: i + 1, raw: lines[i], reason: "Missing fullName" });
        continue;
      }
      if (!phone || phone.length < 8) {
        invalidRows.push({ line: i + 1, raw: lines[i], reason: "Invalid or missing phone" });
        continue;
      }
      const openingBalanceRupees = Number(balStr || "0");
      if (Number.isNaN(openingBalanceRupees) || openingBalanceRupees < 0) {
        invalidRows.push({ line: i + 1, raw: lines[i], reason: "Invalid openingBalanceRupees" });
        continue;
      }

      validRows.push({
        line: i + 1,
        fullName,
        phone,
        email,
        emergencyContactName: emergencyContactName || "Guardian",
        emergencyContactPhone: emergencyContactPhone || phone,
        openingBalanceRupees,
      });
    }

    const existingResidents = await prisma.resident.findMany({
      where: {
        organizationId: user.organizationId,
        phone: { in: validRows.map((r) => r.phone) },
      },
      select: { phone: true },
    });
    const existingPhones = new Set(existingResidents.map((r) => r.phone));

    const toImport = validRows.filter((r) => !existingPhones.has(r.phone));
    const duplicates = validRows.filter((r) => existingPhones.has(r.phone));

    if (dryRun) {
      return NextResponse.json({
        dryRun: true,
        summary: {
          totalRows: lines.length - 1,
          readyToImport: toImport.length,
          duplicatesSkipped: duplicates.length,
          invalidCount: invalidRows.length,
        },
        toImport,
        duplicates,
        invalidRows,
      });
    }

    let importedCount = 0;
    await prisma.$transaction(async (tx) => {
      for (const row of toImport) {
        const res = await tx.resident.create({
          data: {
            organizationId: user.organizationId,
            propertyId,
            fullName: row.fullName,
            phone: row.phone,
            email: row.email || null,
            emergencyContactName: row.emergencyContactName,
            emergencyContactPhone: row.emergencyContactPhone,
            status: "PROSPECT",
          },
        });

        if (row.openingBalanceRupees > 0) {
          await tx.ledgerEntry.create({
            data: {
              organizationId: user.organizationId,
              propertyId,
              residentId: res.id,
              entryType: "ADJUSTMENT",
              direction: "DEBIT",
              amountPaise: rupeesToPaise(row.openingBalanceRupees),
              description: "Opening balance imported via CSV migration",
              createdById: user.userId,
            },
          });
        }
        importedCount++;
      }

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "RESIDENTS_CSV_IMPORTED",
          entityType: "Property",
          entityId: propertyId,
          metadata: { importedCount, duplicatesSkipped: duplicates.length, invalidCount: invalidRows.length },
        },
        tx
      );
    });

    return NextResponse.json({
      dryRun: false,
      importedCount,
      duplicatesSkipped: duplicates.length,
      invalidRows,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
