import {
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  date,
  numeric,
  jsonb,
  primaryKey,
  uniqueIndex,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ============================================================================
// 1. IDENTITY, RBAC, SESSIONS & DPDP COMPLIANCE
// ============================================================================

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    email: text("email"),
    phone: text("phone"),
    passwordHash: text("password_hash"),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | SUSPENDED | DELETION_PENDING | DELETED
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    phoneVerifiedAt: timestamp("phone_verified_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_unique_idx").on(table.email),
    uniqueIndex("users_phone_unique_idx").on(table.phone),
  ]
);

export const userProfiles = pgTable("user_profiles", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  preferredCurrency: text("preferred_currency").notNull().default("INR"),
  preferredLocale: text("preferred_locale").notNull().default("en-IN"),
  city: text("city"),
  state: text("state"),
  countryCode: text("country_code").notNull().default("IN"),
  avatarUrl: text("avatar_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const roles = pgTable("roles", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(), // CUSTOMER | PARTNER_OWNER | PARTNER_MANAGER | SUPER_ADMIN | SUPPORT_AGENT
  name: text("name").notNull(),
  description: text("description").notNull(),
});

export const permissions = pgTable("permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description").notNull(),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    permissionId: uuid("permission_id")
      .notNull()
      .references(() => permissions.id, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.roleId, table.permissionId] })]
);

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    assignedBy: uuid("assigned_by"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })]
);

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("user_sessions_user_idx").on(table.userId)]
);

export const otpChallenges = pgTable(
  "otp_challenges",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    channel: text("channel").notNull(), // EMAIL | MOBILE
    target: text("target").notNull(),
    purpose: text("purpose").notNull(), // LOGIN | VERIFY_CONTACT | PASSWORD_RESET
    codeHash: text("code_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(5),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("otp_challenges_target_idx").on(table.target, table.purpose)]
);

export const consentRecords = pgTable("consent_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  purpose: text("purpose").notNull(), // PRIVACY_TERMS | MARKETING_EMAIL | SMS_UPDATES | WHATSAPP_UPDATES | ANALYTICS_COOKIES
  granted: boolean("granted").notNull(),
  policyVersion: text("policy_version").notNull().default("2026.1"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dataSubjectRequests = pgTable("data_subject_requests", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  requestType: text("request_type").notNull(), // ACCESS_EXPORT | CORRECTION | ERASURE
  status: text("status").notNull().default("SUBMITTED"), // SUBMITTED | IN_REVIEW | COMPLETED | REJECTED
  notes: text("notes"),
  resolvedBy: uuid("resolved_by"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 2. CUSTOMERS & PERSONALIZATION
// ============================================================================

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    gstNumber: text("gst_number"),
    billingAddress: text("billing_address"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("customers_user_unique_idx").on(table.userId),
    index("customers_email_idx").on(table.email),
  ]
);

export const savedTravellers = pgTable("saved_travellers", {
  id: uuid("id").defaultRandom().primaryKey(),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  relation: text("relation").notNull().default("Family"),
  age: integer("age"),
  isChild: boolean("is_child").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ============================================================================
// 3. PARTNERS, DESTINATIONS & PROPERTIES
// ============================================================================

export const partners = pgTable("partners", {
  id: uuid("id").defaultRandom().primaryKey(),
  legalBusinessName: text("legal_business_name").notNull(),
  brandName: text("brand_name").notNull(),
  contactPersonName: text("contact_person_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  contactPhone: text("contact_phone").notNull(),
  gstin: text("gstin"),
  businessRegistrationNumber: text("business_registration_number"),
  panNumber: text("pan_number"),
  bankAccountHolder: text("bank_account_holder").notNull(),
  bankAccountLast4: text("bank_account_last4").notNull(),
  bankIfsc: text("bank_ifsc").notNull(),
  bankName: text("bank_name").notNull(),
  status: text("status").notNull().default("SUBMITTED"), // DRAFT | SUBMITTED | UNDER_REVIEW | APPROVED | REJECTED | SUSPENDED
  verificationNotes: text("verification_notes"),
  verifiedBy: uuid("verified_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const partnerUsers = pgTable(
  "partner_users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => partners.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    roleTitle: text("role_title").notNull().default("OWNER"), // OWNER | MANAGER | FINANCE
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("partner_users_unique_idx").on(table.partnerId, table.userId)]
);

export const destinations = pgTable("destinations", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  state: text("state").notNull(),
  countryCode: text("country_code").notNull().default("IN"),
  description: text("description").notNull(),
  heroImageUrl: text("hero_image_url").notNull(),
  latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
  longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
  isPopular: boolean("is_popular").notNull().default(false),
  searchKeywords: text("search_keywords").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const properties = pgTable(
  "properties",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => partners.id, { onDelete: "restrict" }),
    destinationId: uuid("destination_id")
      .notNull()
      .references(() => destinations.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    propertyType: text("property_type").notNull(), // HOTEL | RESORT | BOUTIQUE_HOTEL | HERITAGE_HAVELI | VILLA | SERVICED_APARTMENT | HOMESTAY
    status: text("status").notNull().default("DRAFT"), // DRAFT | SUBMITTED | UNDER_REVIEW | APPROVED | REJECTED | SUSPENDED
    isVerified: boolean("is_verified").notNull().default(false),
    isWeekendGetaway: boolean("is_weekend_getaway").notNull().default(false),
    isBeachProperty: boolean("is_beach_property").notNull().default(false),
    starRating: integer("star_rating"),
    starClassificationVerified: boolean("star_classification_verified").notNull().default(false),
    tagline: text("tagline").notNull(),
    description: text("description").notNull(),
    addressLine1: text("address_line1").notNull(),
    areaLocality: text("area_locality").notNull(),
    city: text("city").notNull(),
    state: text("state").notNull(),
    countryCode: text("country_code").notNull().default("IN"),
    postalCode: text("postal_code").notNull(),
    latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
    longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
    checkInTime: text("check_in_time").notNull().default("14:00"),
    checkOutTime: text("check_out_time").notNull().default("11:00"),
    contactEmail: text("contact_email").notNull(),
    contactPhone: text("contact_phone").notNull(),
    payAtPropertyEnabled: boolean("pay_at_property_enabled").notNull().default(false),
    instantConfirmation: boolean("instant_confirmation").notNull().default(true),
    cancellationPolicyCode: text("cancellation_policy_code").notNull().default("FREE_48H"),
    childPolicy: text("child_policy").notNull(),
    petPolicy: text("pet_policy").notNull(),
    smokingPolicy: text("smoking_policy").notNull(),
    idRequirementPolicy: text("id_requirement_policy").notNull(),
    depositPolicy: text("deposit_policy").notNull(),
    currencyCode: text("currency_code").notNull().default("INR"),
    avgRating: numeric("avg_rating", { precision: 3, scale: 2 }).notNull().default("0.00"),
    reviewCount: integer("review_count").notNull().default(0),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedBy: uuid("approved_by"),
    suspensionReason: text("suspension_reason"),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("properties_city_status_idx").on(table.city, table.status),
    index("properties_dest_status_idx").on(table.destinationId, table.status),
    index("properties_partner_idx").on(table.partnerId),
  ]
);

export const propertyDocuments = pgTable("property_documents", {
  id: uuid("id").defaultRandom().primaryKey(),
  partnerId: uuid("partner_id")
    .notNull()
    .references(() => partners.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "cascade" }),
  documentType: text("document_type").notNull(), // GST_CERTIFICATE | TRADE_LICENSE | PAN_CARD | BANK_PROOF | FIRE_NOC | STAR_CLASSIFICATION
  fileName: text("file_name").notNull(),
  storageKey: text("storage_key").notNull(),
  mimeType: text("mime_type").notNull(),
  fileSizeBytes: integer("file_size_bytes").notNull(),
  status: text("status").notNull().default("PENDING"), // PENDING | VERIFIED | REJECTED
  reviewNotes: text("review_notes"),
  uploadedBy: uuid("uploaded_by").notNull(),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const propertyImages = pgTable(
  "property_images",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    category: text("category").notNull().default("EXTERIOR"), // EXTERIOR | LOBBY | ROOM | BATHROOM | POOL | RESTAURANT | FACILITY
    url: text("url").notNull(),
    altText: text("alt_text").notNull(),
    caption: text("caption"),
    sortOrder: integer("sort_order").notNull().default(0),
    isPrimary: boolean("is_primary").notNull().default(false),
    status: text("status").notNull().default("APPROVED"), // APPROVED | PENDING | REJECTED
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("property_images_prop_idx").on(table.propertyId, table.sortOrder)]
);

export const amenities = pgTable("amenities", {
  code: text("code").primaryKey(),
  label: text("label").notNull(),
  category: text("category").notNull(),
  iconName: text("icon_name").notNull(),
  filterKey: text("filter_key"),
});

export const propertyAmenities = pgTable(
  "property_amenities",
  {
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    amenityCode: text("amenity_code")
      .notNull()
      .references(() => amenities.code, { onDelete: "cascade" }),
    verifiedByPartner: boolean("verified_by_partner").notNull().default(true),
  },
  (table) => [primaryKey({ columns: [table.propertyId, table.amenityCode] })]
);

export const propertyLandmarks = pgTable(
  "property_landmarks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").notNull(), // AIRPORT | RAILWAY_STATION | LANDMARK | ATTRACTION | TRANSIT
    latitude: numeric("latitude", { precision: 9, scale: 6 }).notNull(),
    longitude: numeric("longitude", { precision: 9, scale: 6 }).notNull(),
    distanceKm: numeric("distance_km", { precision: 6, scale: 2 }).notNull(),
  },
  (table) => [index("property_landmarks_prop_idx").on(table.propertyId)]
);

// ============================================================================
// 4. ROOMS, RATE PLANS, CALENDAR & ATOMIC INVENTORY
// ============================================================================

export const roomTypes = pgTable(
  "room_types",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    category: text("category").notNull(), // Standard Room | Deluxe Room | Executive Room | Suite | Family Room | Presidential Suite
    description: text("description").notNull(),
    bedType: text("bed_type").notNull(),
    bedsCount: integer("beds_count").notNull().default(1),
    maxAdults: integer("max_adults").notNull().default(2),
    maxChildren: integer("max_children").notNull().default(1),
    maxOccupancy: integer("max_occupancy").notNull().default(3),
    sizeSqMeters: integer("size_sq_meters"),
    totalUnits: integer("total_units").notNull(),
    basePriceMinor: bigint("base_price_minor", { mode: "number" }).notNull(),
    weekendPriceMinor: bigint("weekend_price_minor", { mode: "number" }),
    currencyCode: text("currency_code").notNull().default("INR"),
    isActive: boolean("is_active").notNull().default(true),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("room_types_prop_slug_idx").on(table.propertyId, table.slug),
    index("room_types_prop_active_idx").on(table.propertyId, table.isActive),
  ]
);

export const roomImages = pgTable("room_images", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomTypeId: uuid("room_type_id")
    .notNull()
    .references(() => roomTypes.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  altText: text("alt_text").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const roomAmenities = pgTable(
  "room_amenities",
  {
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    amenityCode: text("amenity_code")
      .notNull()
      .references(() => amenities.code, { onDelete: "cascade" }),
  },
  (table) => [primaryKey({ columns: [table.roomTypeId, table.amenityCode] })]
);

export const ratePlans = pgTable(
  "rate_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mealPlanCode: text("meal_plan_code").notNull().default("ROOM_ONLY"), // ROOM_ONLY | BREAKFAST_INCLUDED | HALF_BOARD | FULL_BOARD
    cancellationPolicyCode: text("cancellation_policy_code").notNull().default("FREE_48H"),
    isPayAtProperty: boolean("is_pay_at_property").notNull().default(false),
    isInstantConfirmation: boolean("is_instant_confirmation").notNull().default(true),
    priceModifierBasisPoints: integer("price_modifier_basis_points").notNull().default(0),
    fixedAdjustmentMinor: bigint("fixed_adjustment_minor", { mode: "number" }).notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("rate_plans_room_idx").on(table.roomTypeId, table.isActive)]
);

export const roomInventory = pgTable(
  "room_inventory",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    stayDate: date("stay_date", { mode: "string" }).notNull(),
    totalRooms: integer("total_rooms").notNull(),
    bookedRooms: integer("booked_rooms").notNull().default(0),
    heldRooms: integer("held_rooms").notNull().default(0),
    isClosed: boolean("is_closed").notNull().default(false),
    minStay: integer("min_stay").notNull().default(1),
    maxStay: integer("max_stay").notNull().default(30),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("room_inventory_room_date_idx").on(table.roomTypeId, table.stayDate),
    index("room_inventory_date_idx").on(table.stayDate),
    check("room_inventory_non_negative_total", sql`${table.totalRooms} >= 0`),
    check("room_inventory_non_negative_booked", sql`${table.bookedRooms} >= 0`),
    check("room_inventory_non_negative_held", sql`${table.heldRooms} >= 0`),
    check(
      "room_inventory_capacity_invariant",
      sql`${table.bookedRooms} + ${table.heldRooms} <= ${table.totalRooms}`
    ),
  ]
);

export const rateCalendar = pgTable(
  "rate_calendar",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    ratePlanId: uuid("rate_plan_id")
      .notNull()
      .references(() => ratePlans.id, { onDelete: "cascade" }),
    stayDate: date("stay_date", { mode: "string" }).notNull(),
    priceMinor: bigint("price_minor", { mode: "number" }).notNull(),
    isClosed: boolean("is_closed").notNull().default(false),
    minStay: integer("min_stay").notNull().default(1),
    maxStay: integer("max_stay").notNull().default(30),
    updatedBy: uuid("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("rate_calendar_room_plan_date_idx").on(
      table.roomTypeId,
      table.ratePlanId,
      table.stayDate
    ),
  ]
);

export const inventoryHolds = pgTable(
  "inventory_holds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    roomTypeId: uuid("room_type_id")
      .notNull()
      .references(() => roomTypes.id, { onDelete: "cascade" }),
    ratePlanId: uuid("rate_plan_id")
      .notNull()
      .references(() => ratePlans.id, { onDelete: "cascade" }),
    checkIn: date("check_in", { mode: "string" }).notNull(),
    checkOut: date("check_out", { mode: "string" }).notNull(),
    nightsCount: integer("nights_count").notNull(),
    roomsCount: integer("rooms_count").notNull(),
    adultsCount: integer("adults_count").notNull(),
    childrenCount: integer("children_count").notNull().default(0),
    childAgesJson: jsonb("child_ages_json").$type<number[]>().notNull().default([]),
    nightlyBreakdownJson: jsonb("nightly_breakdown_json")
      .$type<Array<{ stayDate: string; unitPriceMinor: number; taxMinor: number }>>()
      .notNull(),
    quotedSubtotalMinor: bigint("quoted_subtotal_minor", { mode: "number" }).notNull(),
    quotedTaxesMinor: bigint("quoted_taxes_minor", { mode: "number" }).notNull(),
    quotedChargesMinor: bigint("quoted_charges_minor", { mode: "number" }).notNull().default(0),
    quotedTotalMinor: bigint("quoted_total_minor", { mode: "number" }).notNull(),
    currencyCode: text("currency_code").notNull().default("INR"),
    status: text("status").notNull().default("ACTIVE"), // ACTIVE | CONVERTED | RELEASED | EXPIRED
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    releasedAt: timestamp("released_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("inventory_holds_active_exp_idx").on(table.status, table.expiresAt),
    index("inventory_holds_room_idx").on(table.roomTypeId, table.status),
  ]
);

// ============================================================================
// 5. COUPONS & RESERVATIONS
// ============================================================================

export const coupons = pgTable("coupons", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: text("code").notNull().unique(),
  title: text("title").notNull(),
  discountType: text("discount_type").notNull(), // PERCENTAGE | FIXED
  discountValue: integer("discount_value").notNull(),
  minBookingMinor: bigint("min_booking_minor", { mode: "number" }).notNull().default(0),
  maxDiscountMinor: bigint("max_discount_minor", { mode: "number" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usageLimitTotal: integer("usage_limit_total"),
  usageLimitPerUser: integer("usage_limit_per_user").notNull().default(1),
  timesUsed: integer("times_used").notNull().default(0),
  eligiblePropertyId: uuid("eligible_property_id").references(() => properties.id, {
    onDelete: "set null",
  }),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reservations = pgTable(
  "reservations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingReference: text("booking_reference").notNull().unique(),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => partners.id, { onDelete: "restrict" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "restrict" }),
    holdId: uuid("hold_id").references(() => inventoryHolds.id, { onDelete: "set null" }),
    status: text("status").notNull().default("PENDING_PAYMENT"), // PENDING_PAYMENT | CONFIRMED | MODIFIED | CANCELLED | COMPLETED | NO_SHOW | FAILED
    paymentMode: text("payment_mode").notNull().default("ONLINE"), // ONLINE | PAY_AT_PROPERTY
    guestFullName: text("guest_full_name").notNull(),
    guestEmail: text("guest_email").notNull(),
    guestPhone: text("guest_phone").notNull(),
    specialRequests: text("special_requests").notNull().default(""),
    checkIn: date("check_in", { mode: "string" }).notNull(),
    checkOut: date("check_out", { mode: "string" }).notNull(),
    nightsCount: integer("nights_count").notNull(),
    roomsCount: integer("rooms_count").notNull(),
    adultsCount: integer("adults_count").notNull(),
    childrenCount: integer("children_count").notNull().default(0),
    childAgesJson: jsonb("child_ages_json").$type<number[]>().notNull().default([]),
    currencyCode: text("currency_code").notNull().default("INR"),
    roomSubtotalMinor: bigint("room_subtotal_minor", { mode: "number" }).notNull(),
    taxesMinor: bigint("taxes_minor", { mode: "number" }).notNull(),
    mandatoryChargesMinor: bigint("mandatory_charges_minor", { mode: "number" })
      .notNull()
      .default(0),
    discountMinor: bigint("discount_minor", { mode: "number" }).notNull().default(0),
    totalPayableMinor: bigint("total_payable_minor", { mode: "number" }).notNull(),
    commissionMinor: bigint("commission_minor", { mode: "number" }).notNull().default(0),
    netPartnerSettlementMinor: bigint("net_partner_settlement_minor", { mode: "number" })
      .notNull()
      .default(0),
    couponId: uuid("coupon_id").references(() => coupons.id, { onDelete: "set null" }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    refundEligibleMinor: bigint("refund_eligible_minor", { mode: "number" }).notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("reservations_user_idx").on(table.userId, table.createdAt),
    index("reservations_property_dates_idx").on(table.propertyId, table.checkIn, table.checkOut),
    index("reservations_partner_status_idx").on(table.partnerId, table.status),
  ]
);

export const reservationRooms = pgTable("reservation_rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  reservationId: uuid("reservation_id")
    .notNull()
    .references(() => reservations.id, { onDelete: "cascade" }),
  roomTypeId: uuid("room_type_id")
    .notNull()
    .references(() => roomTypes.id, { onDelete: "restrict" }),
  ratePlanId: uuid("rate_plan_id")
    .notNull()
    .references(() => ratePlans.id, { onDelete: "restrict" }),
  roomTypeName: text("room_type_name").notNull(),
  ratePlanName: text("rate_plan_name").notNull(),
  roomsCount: integer("rooms_count").notNull(),
  nightlyBreakdownJson: jsonb("nightly_breakdown_json")
    .$type<Array<{ stayDate: string; unitPriceMinor: number; taxMinor: number }>>()
    .notNull(),
  subtotalMinor: bigint("subtotal_minor", { mode: "number" }).notNull(),
});

export const reservationGuests = pgTable("reservation_guests", {
  id: uuid("id").defaultRandom().primaryKey(),
  reservationId: uuid("reservation_id")
    .notNull()
    .references(() => reservations.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  isPrimary: boolean("is_primary").notNull().default(false),
  isChild: boolean("is_child").notNull().default(false),
  age: integer("age"),
});

export const reservationModifications = pgTable("reservation_modifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  reservationId: uuid("reservation_id")
    .notNull()
    .references(() => reservations.id, { onDelete: "cascade" }),
  requestedByUserId: uuid("requested_by_user_id"),
  previousCheckIn: date("previous_check_in", { mode: "string" }).notNull(),
  previousCheckOut: date("previous_check_out", { mode: "string" }).notNull(),
  previousRoomsCount: integer("previous_rooms_count").notNull(),
  previousTotalMinor: bigint("previous_total_minor", { mode: "number" }).notNull(),
  newCheckIn: date("new_check_in", { mode: "string" }).notNull(),
  newCheckOut: date("new_check_out", { mode: "string" }).notNull(),
  newRoomsCount: integer("new_rooms_count").notNull(),
  newRoomTypeId: uuid("new_room_type_id").notNull(),
  newRatePlanId: uuid("new_rate_plan_id").notNull(),
  newTotalMinor: bigint("new_total_minor", { mode: "number" }).notNull(),
  modificationFeeMinor: bigint("modification_fee_minor", { mode: "number" })
    .notNull()
    .default(0),
  priceDeltaMinor: bigint("price_delta_minor", { mode: "number" }).notNull().default(0),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("APPLIED"), // APPLIED | PENDING_REVIEW | REJECTED
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bookingPolicySnapshots = pgTable("booking_policy_snapshots", {
  id: uuid("id").defaultRandom().primaryKey(),
  reservationId: uuid("reservation_id")
    .notNull()
    .unique()
    .references(() => reservations.id, { onDelete: "cascade" }),
  cancellationPolicyCode: text("cancellation_policy_code").notNull(),
  cancellationPolicyText: text("cancellation_policy_text").notNull(),
  freeCancelDeadlineAt: timestamp("free_cancel_deadline_at", { withTimezone: true }),
  checkInTime: text("check_in_time").notNull(),
  checkOutTime: text("check_out_time").notNull(),
  mealPlanCode: text("meal_plan_code").notNull(),
  childPolicy: text("child_policy").notNull(),
  petPolicy: text("pet_policy").notNull(),
  smokingPolicy: text("smoking_policy").notNull(),
  idRequirementPolicy: text("id_requirement_policy").notNull(),
  depositPolicy: text("deposit_policy").notNull(),
  propertyAddressSnapshot: text("property_address_snapshot").notNull(),
  gstRateInfoJson: jsonb("gst_rate_info_json")
    .$type<{ effectiveRatePercent: number; taxRuleNote: string }>()
    .notNull(),
  partnerLegalNameSnapshot: text("partner_legal_name_snapshot").notNull(),
  partnerGstinSnapshot: text("partner_gstin_snapshot"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const couponRedemptions = pgTable(
  "coupon_redemptions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    couponId: uuid("coupon_id")
      .notNull()
      .references(() => coupons.id, { onDelete: "cascade" }),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    discountMinor: bigint("discount_minor", { mode: "number" }).notNull(),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("coupon_redemptions_res_unique_idx").on(table.reservationId)]
);

// ============================================================================
// 6. PAYMENTS, WEBHOOKS, REFUNDS, INVOICES, COMMISSIONS & SETTLEMENTS
// ============================================================================

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    provider: text("provider").notNull(), // SANDBOX | RAZORPAY
    providerOrderId: text("provider_order_id").notNull(),
    providerPaymentId: text("provider_payment_id"),
    method: text("method").notNull(), // UPI | UPI_QR | CARD | NET_BANKING | WALLET | PAY_AT_PROPERTY
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currencyCode: text("currency_code").notNull().default("INR"),
    status: text("status").notNull().default("INITIATED"), // INITIATED | PENDING | SUCCESSFUL | FAILED | REFUND_PENDING | PARTIALLY_REFUNDED | REFUNDED
    failureReason: text("failure_reason"),
    signatureVerified: boolean("signature_verified").notNull().default(false),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("payments_reservation_idx").on(table.reservationId),
    index("payments_order_idx").on(table.providerOrderId),
  ]
);

export const paymentWebhookEvents = pgTable("payment_webhook_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider").notNull(),
  providerEventId: text("provider_event_id").notNull().unique(),
  eventType: text("event_type").notNull(),
  paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "set null" }),
  payloadJson: jsonb("payload_json").$type<Record<string, unknown>>().notNull(),
  signatureValid: boolean("signature_valid").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const refunds = pgTable(
  "refunds",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => payments.id, { onDelete: "cascade" }),
    reservationId: uuid("reservation_id")
      .notNull()
      .references(() => reservations.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    currencyCode: text("currency_code").notNull().default("INR"),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("INITIATED"), // INITIATED | PENDING | PROCESSED | FAILED
    providerRefundId: text("provider_refund_id"),
    initiatedByUserId: uuid("initiated_by_user_id"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("refunds_reservation_idx").on(table.reservationId)]
);

export const invoices = pgTable("invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceNumber: text("invoice_number").notNull().unique(),
  reservationId: uuid("reservation_id")
    .notNull()
    .unique()
    .references(() => reservations.id, { onDelete: "cascade" }),
  customerName: text("customer_name").notNull(),
  customerEmail: text("customer_email").notNull(),
  customerGstin: text("customer_gstin"),
  partnerLegalName: text("partner_legal_name").notNull(),
  partnerGstin: text("partner_gstin"),
  hsnSacCode: text("hsn_sac_code").notNull().default("996311"), // SAC for hotel accommodation
  taxableAmountMinor: bigint("taxable_amount_minor", { mode: "number" }).notNull(),
  cgstMinor: bigint("cgst_minor", { mode: "number" }).notNull().default(0),
  sgstMinor: bigint("sgst_minor", { mode: "number" }).notNull().default(0),
  igstMinor: bigint("igst_minor", { mode: "number" }).notNull().default(0),
  totalMinor: bigint("total_minor", { mode: "number" }).notNull(),
  currencyCode: text("currency_code").notNull().default("INR"),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().defaultNow(),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
});

export const commissionRules = pgTable("commission_rules", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  scope: text("scope").notNull(), // GLOBAL_DEFAULT | PARTNER | PROPERTY | PROMOTIONAL
  partnerId: uuid("partner_id").references(() => partners.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "cascade" }),
  ruleType: text("rule_type").notNull().default("PERCENTAGE"), // PERCENTAGE | FIXED
  basisPoints: integer("basis_points").notNull().default(1500), // 15.00%
  fixedMinor: bigint("fixed_minor", { mode: "number" }).notNull().default(0),
  effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
  effectiveTo: date("effective_to", { mode: "string" }),
  isActive: boolean("is_active").notNull().default(true),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const partnerSettlements = pgTable("partner_settlements", {
  id: uuid("id").defaultRandom().primaryKey(),
  settlementReference: text("settlement_reference").notNull().unique(),
  partnerId: uuid("partner_id")
    .notNull()
    .references(() => partners.id, { onDelete: "restrict" }),
  periodStart: date("period_start", { mode: "string" }).notNull(),
  periodEnd: date("period_end", { mode: "string" }).notNull(),
  grossBookingMinor: bigint("gross_booking_minor", { mode: "number" }).notNull(),
  commissionMinor: bigint("commission_minor", { mode: "number" }).notNull(),
  refundsDeductedMinor: bigint("refunds_deducted_minor", { mode: "number" }).notNull().default(0),
  netPayableMinor: bigint("net_payable_minor", { mode: "number" }).notNull(),
  currencyCode: text("currency_code").notNull().default("INR"),
  status: text("status").notNull().default("PENDING"), // PENDING | PROCESSING | PAID | RECONCILED
  payoutBankReference: text("payout_bank_reference"),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  reconciledBy: uuid("reconciled_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const settlementItems = pgTable(
  "settlement_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    settlementId: uuid("settlement_id")
      .notNull()
      .references(() => partnerSettlements.id, { onDelete: "cascade" }),
    reservationId: uuid("reservation_id")
      .notNull()
      .unique()
      .references(() => reservations.id, { onDelete: "restrict" }),
    grossMinor: bigint("gross_minor", { mode: "number" }).notNull(),
    commissionMinor: bigint("commission_minor", { mode: "number" }).notNull(),
    refundMinor: bigint("refund_minor", { mode: "number" }).notNull().default(0),
    netMinor: bigint("net_minor", { mode: "number" }).notNull(),
  },
  (table) => [index("settlement_items_settlement_idx").on(table.settlementId)]
);

// ============================================================================
// 7. REVIEWS, WISHLISTS, NOTIFICATIONS, SUPPORT & GOVERNANCE
// ============================================================================

export const reviews = pgTable(
  "reviews",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    reservationId: uuid("reservation_id")
      .notNull()
      .unique()
      .references(() => reservations.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cleanlinessRating: integer("cleanliness_rating").notNull(),
    locationRating: integer("location_rating").notNull(),
    facilitiesRating: integer("facilities_rating").notNull(),
    staffRating: integer("staff_rating").notNull(),
    valueRating: integer("value_rating").notNull(),
    overallRating: numeric("overall_rating", { precision: 3, scale: 2 }).notNull(),
    title: text("title").notNull(),
    comment: text("comment").notNull(),
    status: text("status").notNull().default("PUBLISHED"), // PUBLISHED | UNDER_MODERATION | HIDDEN
    isVerifiedStay: boolean("is_verified_stay").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("reviews_property_status_idx").on(table.propertyId, table.status)]
);

export const reviewResponses = pgTable("review_responses", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id")
    .notNull()
    .unique()
    .references(() => reviews.id, { onDelete: "cascade" }),
  partnerUserId: uuid("partner_user_id")
    .notNull()
    .references(() => partnerUsers.id, { onDelete: "cascade" }),
  responseText: text("response_text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const reviewReports = pgTable("review_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  reviewId: uuid("review_id")
    .notNull()
    .references(() => reviews.id, { onDelete: "cascade" }),
  reportedByUserId: uuid("reported_by_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("OPEN"), // OPEN | RESOLVED | DISMISSED
  resolvedBy: uuid("resolved_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const wishlists = pgTable(
  "wishlists",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.propertyId] })]
);

export const recentlyViewed = pgTable(
  "recently_viewed",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    sessionKey: text("session_key"),
    propertyId: uuid("property_id")
      .notNull()
      .references(() => properties.id, { onDelete: "cascade" }),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("recently_viewed_user_idx").on(table.userId, table.viewedAt)]
);

export const searchHistory = pgTable("search_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  queryText: text("query_text").notNull(),
  checkIn: date("check_in", { mode: "string" }),
  checkOut: date("check_out", { mode: "string" }),
  guestsSummary: text("guests_summary").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // EMAIL | SMS | WHATSAPP | IN_APP
    eventType: text("event_type").notNull(),
    recipientAddress: text("recipient_address").notNull(),
    subject: text("subject").notNull(),
    bodyText: text("body_text").notNull(),
    metadataJson: jsonb("metadata_json").$type<Record<string, unknown>>().notNull().default({}),
    status: text("status").notNull().default("QUEUED"), // QUEUED | SENT | DELIVERED_SANDBOX | FAILED
    providerMessageId: text("provider_message_id"),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("notifications_user_idx").on(table.userId, table.createdAt)]
);

export const notificationPreferences = pgTable("notification_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  bookingEmail: boolean("booking_email").notNull().default(true),
  bookingSms: boolean("booking_sms").notNull().default(true),
  promotionalEmail: boolean("promotional_email").notNull().default(false),
  promotionalSms: boolean("promotional_sms").notNull().default(false),
  whatsappTransactional: boolean("whatsapp_transactional").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ticketNumber: text("ticket_number").notNull().unique(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    reservationId: uuid("reservation_id").references(() => reservations.id, {
      onDelete: "set null",
    }),
    propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
    partnerId: uuid("partner_id").references(() => partners.id, { onDelete: "set null" }),
    category: text("category").notNull(),
    priority: text("priority").notNull().default("MEDIUM"),
    status: text("status").notNull().default("OPEN"), // OPEN | IN_PROGRESS | WAITING_CUSTOMER | RESOLVED | CLOSED
    assignedAdminId: uuid("assigned_admin_id").references(() => users.id, {
      onDelete: "set null",
    }),
    subject: text("subject").notNull(),
    description: text("description").notNull(),
    resolutionSummary: text("resolution_summary"),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("support_tickets_status_idx").on(table.status, table.priority)]
);

export const supportTicketMessages = pgTable("support_ticket_messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  ticketId: uuid("ticket_id")
    .notNull()
    .references(() => supportTickets.id, { onDelete: "cascade" }),
  senderUserId: uuid("sender_user_id").references(() => users.id, { onDelete: "set null" }),
  senderRole: text("sender_role").notNull(),
  message: text("message").notNull(),
  isInternalNote: boolean("is_internal_note").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: uuid("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    actorRole: text("actor_role").notNull().default("SYSTEM"),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    action: text("action").notNull(),
    previousStateJson: jsonb("previous_state_json").$type<Record<string, unknown> | null>(),
    newStateJson: jsonb("new_state_json").$type<Record<string, unknown> | null>(),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("audit_logs_entity_idx").on(table.entityType, table.entityId),
    index("audit_logs_created_idx").on(table.createdAt),
  ]
);

export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").$type<Record<string, unknown>>().notNull(),
  description: text("description").notNull(),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
