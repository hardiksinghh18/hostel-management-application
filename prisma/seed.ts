import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

if (fs.existsSync(".env")) {
  process.loadEnvFile(".env");
}

const prisma = new PrismaClient();

async function main() {
  const existing = await prisma.organization.findUnique({
    where: { slug: "sunrise-hostels" },
  });

  if (existing) {
    console.log("Phase 1 seed data already exists. Ensuring Phase 2 demo data...");
    await seedPhase2(existing.id);
    return;
  }

  const passwordHash = await bcrypt.hash("Password123!", 10);

  const org = await prisma.organization.create({
    data: {
      name: "Sunrise Hostels & PG",
      slug: "sunrise-hostels",
      mode: "PRIVATE_HOSTEL",
    },
  });

  const [propA, propB] = await Promise.all([
    prisma.property.create({
      data: {
        organizationId: org.id,
        name: "Sunrise Koramangala",
        address: "4th Block, 80 Feet Road",
        city: "Bengaluru",
        totalFloors: 3,
      },
    }),
    prisma.property.create({
      data: {
        organizationId: org.id,
        name: "Sunrise HSR Layout",
        address: "Sector 2, 27th Main",
        city: "Bengaluru",
        totalFloors: 2,
      },
    }),
  ]);

  const owner = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: "owner@sunrisehostels.in",
      passwordHash,
      name: "Vikram Mehta",
      phone: "9800000001",
      role: "OWNER",
    },
  });

  const admin = await prisma.user.create({
    data: {
      organizationId: org.id,
      email: "admin@sunrisehostels.in",
      passwordHash,
      name: "Priya Nair",
      phone: "9800000002",
      role: "ADMIN",
    },
  });

  await prisma.user.create({
    data: {
      organizationId: org.id,
      email: "accounts@sunrisehostels.in",
      passwordHash,
      name: "Ramesh Kulkarni",
      phone: "9800000003",
      role: "ACCOUNTANT",
    },
  });

  const maint = await prisma.user.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      email: "maintenance@sunrisehostels.in",
      passwordHash,
      name: "Suresh Babu",
      phone: "9800000004",
      role: "MAINTENANCE",
    },
  });

  // Rooms & Beds for Property A
  const room101 = await prisma.room.create({
    data: {
      propertyId: propA.id,
      roomNumber: "101",
      floor: 1,
      roomType: "DOUBLE",
      capacity: 2,
      defaultRentPaise: 950000, // ₹9,500
    },
  });

  const room102 = await prisma.room.create({
    data: {
      propertyId: propA.id,
      roomNumber: "102",
      floor: 1,
      roomType: "TRIPLE",
      capacity: 3,
      defaultRentPaise: 750000, // ₹7,500
    },
  });

  const room201 = await prisma.room.create({
    data: {
      propertyId: propB.id,
      roomNumber: "201",
      floor: 2,
      roomType: "SINGLE",
      capacity: 1,
      defaultRentPaise: 1400000, // ₹14,000
    },
  });

  const [bed101A, bed101B, bed102A, bed102B, bed102C, bed201A] = await Promise.all([
    prisma.bed.create({
      data: {
        propertyId: propA.id,
        roomId: room101.id,
        bedCode: "101-A",
        status: "OCCUPIED",
        monthlyRentPaise: 950000,
        depositPaise: 1000000,
      },
    }),
    prisma.bed.create({
      data: {
        propertyId: propA.id,
        roomId: room101.id,
        bedCode: "101-B",
        status: "OCCUPIED",
        monthlyRentPaise: 950000,
        depositPaise: 1000000,
      },
    }),
    prisma.bed.create({
      data: {
        propertyId: propA.id,
        roomId: room102.id,
        bedCode: "102-A",
        status: "VACANT",
        monthlyRentPaise: 750000,
        depositPaise: 1000000,
      },
    }),
    prisma.bed.create({
      data: {
        propertyId: propA.id,
        roomId: room102.id,
        bedCode: "102-B",
        status: "CLEANING",
        monthlyRentPaise: 750000,
        depositPaise: 1000000,
      },
    }),
    prisma.bed.create({
      data: {
        propertyId: propA.id,
        roomId: room102.id,
        bedCode: "102-C",
        status: "MAINTENANCE",
        monthlyRentPaise: 750000,
        depositPaise: 1000000,
      },
    }),
    prisma.bed.create({
      data: {
        propertyId: propB.id,
        roomId: room201.id,
        bedCode: "201-A",
        status: "VACANT",
        monthlyRentPaise: 1400000,
        depositPaise: 1500000,
      },
    }),
  ]);

  // Resident 1 (with Portal Login)
  const aaravUser = await prisma.user.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      email: "aarav.sharma@student.in",
      passwordHash,
      name: "Aarav Sharma",
      phone: "9876543210",
      role: "RESIDENT",
    },
  });

  const aarav = await prisma.resident.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      userId: aaravUser.id,
      fullName: "Aarav Sharma",
      phone: "9876543210",
      email: "aarav.sharma@student.in",
      emergencyContactName: "Rajesh Sharma",
      emergencyContactPhone: "9876543200",
      idDocType: "College ID",
      idDocNumberMasked: "XXXX-4821",
      kycStatus: "VERIFIED",
      agreementSigned: true,
      status: "ACTIVE",
    },
  });

  const diya = await prisma.resident.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      fullName: "Diya Patel",
      phone: "9876543211",
      email: "diya.patel@student.in",
      emergencyContactName: "Kiran Patel",
      emergencyContactPhone: "9876543201",
      idDocType: "Passport",
      idDocNumberMasked: "XXXX-9102",
      kycStatus: "VERIFIED",
      agreementSigned: true,
      status: "ACTIVE",
    },
  });

  const stayAarav = await prisma.stayAllocation.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      residentId: aarav.id,
      bedId: bed101A.id,
      status: "ACTIVE",
      monthlyRentPaise: bed101A.monthlyRentPaise,
      depositPaise: bed101A.depositPaise,
    },
  });

  const stayDiya = await prisma.stayAllocation.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      residentId: diya.id,
      bedId: bed101B.id,
      status: "ACTIVE",
      monthlyRentPaise: bed101B.monthlyRentPaise,
      depositPaise: bed101B.depositPaise,
    },
  });

  // Invoices & Payments
  const invAarav = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      residentId: aarav.id,
      stayId: stayAarav.id,
      billingPeriod: "2026-12",
      dueDate: new Date("2026-12-10"),
      amountPaise: 950000,
      paidPaise: 500000,
      status: "PARTIAL",
      idempotencyKey: `INV:${stayAarav.id}:2026-12`,
      description: "Monthly Rent (2026-12) - Bed 101-A",
    },
  });

  const invDiya = await prisma.invoice.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      residentId: diya.id,
      stayId: stayDiya.id,
      billingPeriod: "2026-12",
      dueDate: new Date("2026-12-10"),
      amountPaise: 950000,
      paidPaise: 950000,
      status: "PAID",
      idempotencyKey: `INV:${stayDiya.id}:2026-12`,
      description: "Monthly Rent (2026-12) - Bed 101-B",
    },
  });

  await prisma.payment.createMany({
    data: [
      {
        organizationId: org.id,
        propertyId: propA.id,
        residentId: aarav.id,
        invoiceId: invAarav.id,
        amountPaise: 500000,
        method: "UPI",
        referenceNo: "UTR41928371",
        idempotencyKey: "SEED-PAY-AARAV-1",
        recordedById: admin.id,
      },
      {
        organizationId: org.id,
        propertyId: propA.id,
        residentId: diya.id,
        invoiceId: invDiya.id,
        amountPaise: 950000,
        method: "BANK_TRANSFER",
        referenceNo: "NEFT9928172",
        idempotencyKey: "SEED-PAY-DIYA-1",
        recordedById: admin.id,
      },
    ],
  });

  await prisma.ledgerEntry.createMany({
    data: [
      {
        organizationId: org.id,
        propertyId: propA.id,
        residentId: aarav.id,
        stayId: stayAarav.id,
        entryType: "DEPOSIT_HELD",
        direction: "CREDIT",
        amountPaise: 1000000,
        description: "Security deposit held for bed 101-A",
      },
      {
        organizationId: org.id,
        propertyId: propA.id,
        residentId: aarav.id,
        stayId: stayAarav.id,
        entryType: "RENT_CHARGE",
        direction: "DEBIT",
        amountPaise: 950000,
        description: "Monthly Rent (2026-12) - Bed 101-A",
      },
      {
        organizationId: org.id,
        propertyId: propA.id,
        residentId: aarav.id,
        stayId: stayAarav.id,
        entryType: "PAYMENT",
        direction: "CREDIT",
        amountPaise: 500000,
        description: "Payment via UPI (UTR41928371)",
      },
    ],
  });

  await prisma.expense.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      category: "Electricity",
      vendor: "BESCOM",
      amountPaise: 1850000,
      description: "November electricity bill - Koramangala",
      recordedById: owner.id,
    },
  });

  await prisma.maintenanceTicket.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      roomId: room101.id,
      residentId: aarav.id,
      title: "Geyser thermostat not heating",
      description: "Hot water stops after 2 minutes in Room 101 bathroom.",
      category: "Electrical",
      priority: "HIGH",
      status: "IN_PROGRESS",
      assignedToId: maint.id,
    },
  });

  await prisma.announcement.create({
    data: {
      organizationId: org.id,
      propertyId: propA.id,
      title: "Monthly Rent Due Reminder",
      body: "December rent invoices are live. Please clear dues before 10th Dec via UPI or Bank Transfer.",
      createdById: admin.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      organizationId: org.id,
      actorId: owner.id,
      action: "SYSTEM_SEEDED",
      entityType: "Organization",
      entityId: org.id,
      metadata: { properties: 2, vacantBeds: [bed102A.bedCode, bed201A.bedCode] },
    },
  });

  await seedPhase2(org.id);
  console.log("Seed completed successfully! Demo password: Password123!");
}

async function seedPhase2(organizationId: string) {
  const existingWarden = await prisma.user.findUnique({
    where: { email: "warden@sunrisehostels.in" },
  });
  if (existingWarden) {
    console.log("Phase 2 seed data already exists. Skipping.");
    return;
  }

  const passwordHash = await bcrypt.hash("Password123!", 10);
  const propA = await prisma.property.findFirst({ where: { organizationId } });
  const aarav = await prisma.resident.findFirst({
    where: { organizationId, email: "aarav.sharma@student.in" },
  });
  const room102 = propA
    ? await prisma.room.findFirst({ where: { propertyId: propA.id, roomNumber: "102" } })
    : null;
  const bed102B = propA
    ? await prisma.bed.findFirst({ where: { propertyId: propA.id, bedCode: "102-B" } })
    : null;

  await prisma.user.createMany({
    data: [
      {
        organizationId,
        propertyId: propA?.id ?? null,
        email: "warden@sunrisehostels.in",
        passwordHash,
        name: "Arjun Rao",
        phone: "9800000005",
        role: "WARDEN",
      },
      {
        organizationId,
        propertyId: propA?.id ?? null,
        email: "security@sunrisehostels.in",
        passwordHash,
        name: "Manoj Tiwari",
        phone: "9800000006",
        role: "SECURITY",
      },
    ],
  });

  const guardian = await prisma.user.create({
    data: {
      organizationId,
      email: "guardian@sunrisehostels.in",
      passwordHash,
      name: "Rajesh Sharma",
      phone: "9876543200",
      role: "GUARDIAN",
    },
  });

  if (propA && aarav) {
    await prisma.guardianLink.create({
      data: {
        organizationId,
        guardianUserId: guardian.id,
        residentId: aarav.id,
        relationship: "Father",
      },
    });

    await prisma.leavePass.create({
      data: {
        organizationId,
        propertyId: propA.id,
        residentId: aarav.id,
        destination: "Mysuru (Home)",
        reason: "Weekend family visit",
        departureTime: new Date(),
        expectedReturn: new Date(Date.now() + 48 * 3600000),
        expiresAt: new Date(Date.now() + 24 * 3600000),
        passCode: "GP-DEMO1",
        requiresGuardian: true,
        status: "PENDING_GUARDIAN",
      },
    });

    await prisma.visitorLog.create({
      data: {
        organizationId,
        propertyId: propA.id,
        residentId: aarav.id,
        visitorName: "Kiran Sharma",
        visitorPhone: "9876543299",
        purpose: "Delivering winter clothes",
        status: "CHECKED_IN",
        entryAt: new Date(),
      },
    });

    await prisma.messMenu.create({
      data: {
        organizationId,
        propertyId: propA.id,
        menuDate: new Date().toISOString().slice(0, 10),
        mealType: "DINNER",
        items: "Dal Makhani, Jeera Rice, Butter Roti, Gulab Jamun",
      },
    });

    await prisma.vacancyEnquiry.create({
      data: {
        organizationId,
        propertyId: propA.id,
        prospectName: "Karthik Nair",
        phone: "9845011223",
        email: "karthik.nair@student.in",
        preferredMoveIn: "2027-01-05",
        status: "NEW",
      },
    });
  }

  if (propA && bed102B && room102) {
    await prisma.housekeepingTask.create({
      data: {
        organizationId,
        propertyId: propA.id,
        roomId: room102.id,
        bedId: bed102B.id,
        taskType: "BED_TURNOVER",
        notes: "Sanitize mattress and change linen for 102-B",
      },
    });
  }

  console.log("Phase 2 demo data seeded!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
