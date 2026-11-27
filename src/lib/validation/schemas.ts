import { z } from "zod";
import { isValidIsoDate } from "@/lib/utils/dates";

export const isoDateSchema = z
  .string()
  .refine(isValidIsoDate, { message: "Must be a valid YYYY-MM-DD date" });

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Valid email address is required").toLowerCase(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[1-9]\d{7,14}$/, "Enter a valid mobile number with country code (e.g. +919876543210)")
    .optional()
    .or(z.literal("")),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
  marketingConsent: z.boolean().optional().default(false),
  privacyAccepted: z
    .boolean()
    .refine((v) => v === true, { message: "You must accept the Privacy Policy and Terms" }),
});

export const loginSchema = z.object({
  identifier: z.string().trim().min(3, "Email or mobile number is required"),
  password: z.string().min(1, "Password is required"),
});

export const otpRequestSchema = z.object({
  channel: z.enum(["EMAIL", "MOBILE"]),
  target: z.string().trim().min(4),
  purpose: z.enum(["LOGIN", "VERIFY_CONTACT", "PASSWORD_RESET"]),
});

export const otpVerifySchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit OTP code"),
  newPassword: z.string().min(8).max(128).optional(),
});

export const hotelSearchSchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  checkIn: isoDateSchema.optional(),
  checkOut: isoDateSchema.optional(),
  rooms: z.coerce.number().int().min(1).max(10).default(1),
  adults: z.coerce.number().int().min(1).max(20).default(2),
  children: z.coerce.number().int().min(0).max(12).default(0),
  childAges: z.array(z.coerce.number().int().min(0).max(17)).optional().default([]),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  stars: z.array(z.coerce.number().int().min(1).max(5)).optional().default([]),
  propertyTypes: z.array(z.string()).optional().default([]),
  minRating: z.coerce.number().min(0).max(5).optional(),
  amenities: z.array(z.string()).optional().default([]),
  freeCancellation: z.coerce.boolean().optional().default(false),
  payAtProperty: z.coerce.boolean().optional().default(false),
  instantConfirmation: z.coerce.boolean().optional().default(false),
  sort: z
    .enum([
      "recommended",
      "price_asc",
      "price_desc",
      "rating_desc",
      "reviews_desc",
      "distance_asc",
    ])
    .optional()
    .default("recommended"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(40).default(12),
});

export const createHoldSchema = z.object({
  propertyId: z.string().uuid(),
  roomTypeId: z.string().uuid(),
  ratePlanId: z.string().uuid(),
  checkIn: isoDateSchema,
  checkOut: isoDateSchema,
  roomsCount: z.number().int().min(1).max(10),
  adultsCount: z.number().int().min(1).max(20),
  childrenCount: z.number().int().min(0).max(12).default(0),
  childAges: z.array(z.number().int().min(0).max(17)).default([]),
  idempotencyKey: z.string().min(8).max(120),
});

export const checkoutConfirmSchema = z.object({
  holdId: z.string().uuid(),
  couponCode: z.string().trim().max(40).optional().nullable(),
  paymentMethod: z.enum([
    "UPI",
    "UPI_QR",
    "CARD",
    "NET_BANKING",
    "WALLET",
    "PAY_AT_PROPERTY",
  ]),
  guestFullName: z.string().trim().min(2).max(120),
  guestEmail: z.string().trim().email(),
  guestPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/, "Valid mobile number required"),
  specialRequests: z.string().trim().max(500).optional().default(""),
  additionalGuests: z
    .array(
      z.object({
        fullName: z.string().trim().min(2).max(120),
        isChild: z.boolean().default(false),
        age: z.number().int().min(0).max(120).optional(),
      })
    )
    .optional()
    .default([]),
  idempotencyKey: z.string().min(8).max(120),
});

export const bookingModificationSchema = z.object({
  newCheckIn: isoDateSchema.optional(),
  newCheckOut: isoDateSchema.optional(),
  newRoomTypeId: z.string().uuid().optional(),
  newRatePlanId: z.string().uuid().optional(),
  newRoomsCount: z.number().int().min(1).max(10).optional(),
  newAdultsCount: z.number().int().min(1).max(20).optional(),
  newChildrenCount: z.number().int().min(0).max(12).optional(),
  reason: z.string().trim().min(3).max(400),
});

export const cancellationSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const reviewCreateSchema = z.object({
  reservationId: z.string().uuid(),
  cleanlinessRating: z.number().int().min(1).max(5),
  locationRating: z.number().int().min(1).max(5),
  facilitiesRating: z.number().int().min(1).max(5),
  staffRating: z.number().int().min(1).max(5),
  valueRating: z.number().int().min(1).max(5),
  title: z.string().trim().min(3).max(120),
  comment: z.string().trim().min(15).max(2000),
});

export const partnerOnboardingSchema = z.object({
  legalBusinessName: z.string().trim().min(2).max(160),
  brandName: z.string().trim().min(2).max(160),
  contactPersonName: z.string().trim().min(2).max(120),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/),
  gstin: z
    .string()
    .trim()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/, "Enter valid 15-character GSTIN")
    .optional()
    .or(z.literal("")),
  businessRegistrationNumber: z.string().trim().max(80).optional().default(""),
  panNumber: z
    .string()
    .trim()
    .regex(/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, "Enter valid 10-character PAN")
    .optional()
    .or(z.literal("")),
  bankAccountHolder: z.string().trim().min(2).max(120),
  bankAccountLast4: z.string().trim().regex(/^\d{4}$/, "Provide last 4 digits of settlement account"),
  bankIfsc: z.string().trim().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Valid 11-char IFSC required"),
  bankName: z.string().trim().min(2).max(100),
  partnerAgreementAccepted: z
    .boolean()
    .refine((v) => v === true, { message: "You must accept the Partner Agreement" }),
});

export const partnerPropertySchema = z.object({
  name: z.string().trim().min(3).max(160),
  propertyType: z.enum([
    "HOTEL",
    "RESORT",
    "BOUTIQUE_HOTEL",
    "HERITAGE_HAVELI",
    "VILLA",
    "SERVICED_APARTMENT",
    "HOMESTAY",
  ]),
  destinationId: z.string().uuid(),
  starRating: z.number().int().min(1).max(5).optional().nullable(),
  tagline: z.string().trim().min(5).max(180),
  description: z.string().trim().min(30).max(4000),
  addressLine1: z.string().trim().min(5).max(200),
  areaLocality: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  countryCode: z.string().trim().length(2).default("IN"),
  postalCode: z.string().trim().min(4).max(16),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  checkInTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Use HH:MM format").default("14:00"),
  checkOutTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Use HH:MM format").default("11:00"),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/),
  payAtPropertyEnabled: z.boolean().default(false),
  instantConfirmation: z.boolean().default(true),
  cancellationPolicyCode: z.enum(["FREE_48H", "FREE_24H", "PARTIAL_7D", "NON_REFUNDABLE"]),
  childPolicy: z.string().trim().min(5).max(500),
  petPolicy: z.string().trim().min(5).max(500),
  smokingPolicy: z.string().trim().min(5).max(300),
  idRequirementPolicy: z.string().trim().min(5).max(400),
  depositPolicy: z.string().trim().min(3).max(400),
  amenityCodes: z.array(z.string()).min(1, "Select at least one verified amenity"),
});

export const roomTypeSchema = z.object({
  propertyId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().min(10).max(2000),
  bedType: z.string().trim().min(2).max(60),
  bedsCount: z.number().int().min(1).max(10),
  maxAdults: z.number().int().min(1).max(12),
  maxChildren: z.number().int().min(0).max(8),
  maxOccupancy: z.number().int().min(1).max(16),
  sizeSqMeters: z.number().int().min(8).max(1000).optional().nullable(),
  totalUnits: z.number().int().min(1).max(500),
  basePriceMinor: z.number().int().min(10000), // >= Rs 100
  weekendPriceMinor: z.number().int().min(10000).optional().nullable(),
  amenityCodes: z.array(z.string()).default([]),
  mealPlanCode: z.enum(["ROOM_ONLY", "BREAKFAST_INCLUDED", "HALF_BOARD", "FULL_BOARD"]),
  cancellationPolicyCode: z.enum(["FREE_48H", "FREE_24H", "PARTIAL_7D", "NON_REFUNDABLE"]),
});

export const rateCalendarUpdateSchema = z.object({
  roomTypeId: z.string().uuid(),
  ratePlanId: z.string().uuid(),
  startDate: isoDateSchema,
  endDate: isoDateSchema, // inclusive date range for calendar batch edit
  priceMinor: z.number().int().min(10000).optional(),
  availableUnitsOverride: z.number().int().min(0).max(500).optional(),
  isClosed: z.boolean().optional(),
  minStay: z.number().int().min(1).max(30).optional(),
  maxStay: z.number().int().min(1).max(90).optional(),
  reason: z.string().trim().max(240).optional(),
});

export const supportTicketSchema = z.object({
  category: z.enum([
    "CUSTOMER_BOOKING",
    "PAYMENT_REFUND",
    "PROPERTY_DISPUTE",
    "PARTNER_SUPPORT",
    "GRIEVANCE_ESCALATION",
    "PRIVACY_DATA_REQUEST",
  ]),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  reservationId: z.string().uuid().optional().nullable(),
  propertyId: z.string().uuid().optional().nullable(),
  subject: z.string().trim().min(5).max(160),
  description: z.string().trim().min(15).max(3000),
});

export const couponCreateSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{4,24}$/),
  title: z.string().trim().min(3).max(120),
  discountType: z.enum(["PERCENTAGE", "FIXED"]),
  discountValue: z.number().int().min(1), // percent (1..80) or minor units
  minBookingMinor: z.number().int().min(0).default(0),
  maxDiscountMinor: z.number().int().min(0).optional().nullable(),
  startsAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  usageLimitTotal: z.number().int().min(1).optional().nullable(),
  usageLimitPerUser: z.number().int().min(1).default(1),
  eligiblePropertyId: z.string().uuid().optional().nullable(),
  isActive: z.boolean().default(true),
});

export const commissionRuleSchema = z.object({
  name: z.string().trim().min(3).max(120),
  scope: z.enum(["GLOBAL_DEFAULT", "PARTNER", "PROPERTY", "PROMOTIONAL"]),
  partnerId: z.string().uuid().optional().nullable(),
  propertyId: z.string().uuid().optional().nullable(),
  ruleType: z.enum(["PERCENTAGE", "FIXED"]),
  basisPoints: z.number().int().min(0).max(5000).default(1500),
  fixedMinor: z.number().int().min(0).default(0),
  effectiveFrom: isoDateSchema,
  effectiveTo: isoDateSchema.optional().nullable(),
  isActive: z.boolean().default(true),
});
