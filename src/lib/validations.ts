import { z } from "zod";

export type FieldErrors = Record<string, string>;

export function validateWithZod<T>(
  schema: z.ZodSchema<T>,
  data: unknown
): { success: true; data: T } | { success: false; fieldErrors: FieldErrors } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  const flattened = result.error.flatten().fieldErrors;
  const fieldErrors: FieldErrors = {};
  for (const [key, messages] of Object.entries(flattened)) {
    if (Array.isArray(messages) && messages.length > 0 && messages[0]) {
      fieldErrors[key] = messages[0];
    }
  }
  return { success: false, fieldErrors };
}

export const strongPasswordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(100, "Password is too long")
  .regex(/[A-Z]/, "Password must include at least 1 uppercase letter")
  .regex(/[a-z]/, "Password must include at least 1 lowercase letter")
  .regex(/[0-9]/, "Password must include at least 1 number")
  .regex(/[^A-Za-z0-9]/, "Password must include at least 1 special character");

export const loginFormSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
});

export const registerFormSchema = z.object({
  organizationName: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters")
    .max(100, "Organization name is too long"),
  mode: z.enum(["PG", "PRIVATE_HOSTEL", "COLLEGE", "CO_LIVING"]),
  name: z.string().trim().min(2, "Your name must be at least 2 characters").max(80),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || v.length >= 8, "Phone must be at least 8 digits")
    .optional(),
  email: z.string().trim().email("Enter a valid email address"),
  password: strongPasswordSchema,
});

export const propertyFormSchema = z.object({
  name: z.string().trim().min(2, "Property name must be at least 2 characters").max(100),
  address: z.string().trim().min(3, "Address must be at least 3 characters").max(200),
  city: z.string().trim().min(2, "City must be at least 2 characters").max(80),
  totalFloors: z.coerce
    .number()
    .int("Floors must be a whole number")
    .min(1, "At least 1 floor required")
    .max(50, "Maximum 50 floors"),
});

export const roomFormSchema = z.object({
  roomNumber: z.string().trim().min(1, "Room number is required").max(20),
  floor: z.coerce.number().int().min(0, "Floor cannot be negative").max(50),
  roomType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "DORMITORY"]),
  capacity: z.coerce
    .number()
    .int("Capacity must be a whole number")
    .min(1, "At least 1 bed required")
    .max(20, "Maximum 20 beds per room"),
  rentRupees: z.coerce
    .number()
    .min(100, "Monthly rent must be at least ₹100"),
});

export const residentOnboardFormSchema = z
  .object({
    propertyId: z.string().min(1, "Select a property"),
    fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
    phone: z.string().trim().min(8, "Phone must be at least 8 digits").max(20),
    email: z
      .string()
      .trim()
      .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address"),
    emergencyContactName: z
      .string()
      .trim()
      .min(2, "Emergency contact name is required")
      .max(100),
    emergencyContactPhone: z
      .string()
      .trim()
      .min(8, "Emergency phone must be at least 8 digits")
      .max(20),
    kycStatus: z.enum(["PENDING", "VERIFIED"]),
    createPortalLogin: z.boolean(),
    bedId: z.string().optional(),
  })
  .refine((d) => !d.createPortalLogin || d.email.length > 0, {
    message: "Email is required when creating a Resident Portal login",
    path: ["email"],
  });

export const residentEditFormSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  phone: z.string().trim().min(8, "Phone must be at least 8 digits").max(20),
  email: z
    .string()
    .trim()
    .refine((v) => v === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), "Enter a valid email address"),
  emergencyContactName: z
    .string()
    .trim()
    .min(2, "Emergency contact name is required")
    .max(100),
  emergencyContactPhone: z
    .string()
    .trim()
    .min(8, "Emergency phone must be at least 8 digits")
    .max(20),
  kycStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]),
  agreementSigned: z.boolean(),
});

export const allocateBedFormSchema = z.object({
  bedId: z.string().min(1, "Please select a vacant bed"),
});

export const transferBedFormSchema = z.object({
  targetBedId: z.string().min(1, "Please select a target vacant bed"),
  reason: z.string().trim().min(2, "Transfer reason must be at least 2 characters").max(200),
});

export const paymentFormSchema = z.object({
  amountRupees: z.coerce
    .number()
    .positive("Payment amount must be greater than ₹0"),
  method: z.enum(["UPI", "CASH", "BANK_TRANSFER", "CARD"]),
  referenceNo: z.string().trim().max(100).optional(),
});

export const checkoutFormSchema = z.object({
  stayId: z.string().min(1, "Please select an active resident stay"),
  deductionReason: z.string().trim().min(1, "Provide a reason or set deduction to ₹0").max(120),
  deductionRupees: z.coerce.number().min(0, "Deduction cannot be negative"),
});

export const expenseFormSchema = z.object({
  propertyId: z.string().min(1, "Select a property"),
  category: z.string().trim().min(2, "Category must be at least 2 characters").max(50),
  vendor: z.string().trim().min(2, "Vendor name must be at least 2 characters").max(80),
  amountRupees: z.coerce.number().positive("Amount must be greater than ₹0"),
  description: z.string().trim().min(2, "Description must be at least 2 characters").max(200),
});

export const ticketFormSchema = z.object({
  propertyId: z.string().min(1, "Select a property").optional(),
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120),
  category: z.string().trim().min(2, "Category must be at least 2 characters").max(50),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "EMERGENCY"]).default("MEDIUM"),
  description: z.string().trim().min(5, "Description must be at least 5 characters").max(1000),
});

export const staffInviteFormSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Enter a valid email address"),
  phone: z
    .string()
    .trim()
    .refine((v) => v === "" || v.length >= 8, "Phone must be at least 8 digits")
    .optional(),
  role: z.enum(["ADMIN", "ACCOUNTANT", "MAINTENANCE"]),
  propertyId: z.string().optional(),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
});

export const announcementFormSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120),
  body: z.string().trim().min(5, "Message must be at least 5 characters").max(1000),
});
