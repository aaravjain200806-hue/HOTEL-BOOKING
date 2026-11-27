import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import {
  db,
  pool,
  amenities,
  bookingPolicySnapshots,
  commissionRules,
  coupons,
  customers,
  destinations,
  invoices,
  notificationPreferences,
  partnerSettlements,
  partners,
  partnerUsers,
  payments,
  permissions,
  platformSettings,
  properties,
  propertyAmenities,
  propertyDocuments,
  propertyImages,
  propertyLandmarks,
  ratePlans,
  reservationGuests,
  reservationRooms,
  reservations,
  reviews,
  rolePermissions,
  roles,
  roomAmenities,
  roomImages,
  roomInventory,
  roomTypes,
  settlementItems,
  supportTicketMessages,
  supportTickets,
  userProfiles,
  userRoles,
  users,
} from "./index";
import {
  CANONICAL_AMENITIES,
  CANCELLATION_POLICIES,
  GRIEVANCE_OFFICER_DEFAULT,
  PLATFORM_TAX_DEFAULTS,
} from "@/lib/constants/catalog";
import { addDaysIso, todayIsoUtc } from "@/lib/utils/dates";
import { haversineDistanceKm } from "@/lib/utils/geo";
import { hashPassword } from "@/server/security/crypto";

export async function runSeed() {
  console.log("[db:seed] Seeding Meridian Stays demonstration marketplace...");

  // 1. Roles & Permissions
  const roleDefs = [
    { code: "CUSTOMER", name: "Customer", description: "Traveller discovering and booking stays" },
    { code: "PARTNER_OWNER", name: "Partner Owner", description: "Hotel organization owner" },
    { code: "PARTNER_MANAGER", name: "Partner Manager", description: "Authorized property manager" },
    { code: "SUPER_ADMIN", name: "Super Administrator", description: "Marketplace governance & operations" },
    { code: "SUPPORT_AGENT", name: "Support Specialist", description: "Customer & partner grievance resolution" },
  ];

  for (const r of roleDefs) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoUpdate({
        target: roles.code,
        set: { name: r.name, description: r.description },
      });
  }

  const permDefs = [
    { code: "BOOKING_CREATE", description: "Create inventory holds and bookings" },
    { code: "PARTNER_MANAGE_PROPERTY", description: "Create and edit partner properties & rooms" },
    { code: "PARTNER_MANAGE_RATES", description: "Update rate calendar and inventory" },
    { code: "ADMIN_APPROVE_PROPERTY", description: "Approve or suspend marketplace properties" },
    { code: "ADMIN_MANAGE_FINANCIALS", description: "Configure commissions and settle partner payouts" },
  ];
  for (const p of permDefs) {
    await db.insert(permissions).values(p).onConflictDoNothing();
  }

  const allRoles = await db.select().from(roles);
  const allPerms = await db.select().from(permissions);
  const roleMap = new Map(allRoles.map((r) => [r.code, r.id]));
  const permMap = new Map(allPerms.map((p) => [p.code, p.id]));

  const rpLinks: Array<[string, string]> = [
    ["CUSTOMER", "BOOKING_CREATE"],
    ["PARTNER_OWNER", "PARTNER_MANAGE_PROPERTY"],
    ["PARTNER_OWNER", "PARTNER_MANAGE_RATES"],
    ["PARTNER_MANAGER", "PARTNER_MANAGE_RATES"],
    ["SUPER_ADMIN", "ADMIN_APPROVE_PROPERTY"],
    ["SUPER_ADMIN", "ADMIN_MANAGE_FINANCIALS"],
  ];
  for (const [rCode, pCode] of rpLinks) {
    const rId = roleMap.get(rCode);
    const pId = permMap.get(pCode);
    if (rId && pId) {
      await db
        .insert(rolePermissions)
        .values({ roleId: rId, permissionId: pId })
        .onConflictDoNothing();
    }
  }

  // 2. Canonical Amenities
  for (const a of CANONICAL_AMENITIES) {
    await db
      .insert(amenities)
      .values({
        code: a.code,
        label: a.label,
        category: a.category,
        iconName: a.iconName,
        filterKey: a.filterKey ?? null,
      })
      .onConflictDoUpdate({
        target: amenities.code,
        set: {
          label: a.label,
          category: a.category,
          iconName: a.iconName,
          filterKey: a.filterKey ?? null,
        },
      });
  }

  // 3. Platform Settings
  const settingsData = [
    {
      key: "tax_settings",
      description: "Configurable Indian GST accommodation slab rules",
      valueJson: {
        lowTierMaxNightlyInrMinor: PLATFORM_TAX_DEFAULTS.lowTierMaxNightlyInrMinor,
        midTierMaxNightlyInrMinor: PLATFORM_TAX_DEFAULTS.midTierMaxNightlyInrMinor,
        midTierGstBasisPoints: PLATFORM_TAX_DEFAULTS.midTierGstBasisPoints,
        highTierGstBasisPoints: PLATFORM_TAX_DEFAULTS.highTierGstBasisPoints,
        mandatoryFeePerNightMinor: 0,
      },
    },
    {
      key: "booking_rules",
      description: "Checkout hold expiry and operational rules",
      valueJson: { holdExpiryMinutes: PLATFORM_TAX_DEFAULTS.holdExpiryMinutes },
    },
    {
      key: "platform_profile",
      description: "Marketplace legal & grievance officer disclosures",
      valueJson: {
        brandName: "Meridian Stays",
        legalEntity: "Meridian Travel Technologies Pvt. Ltd.",
        supportEmail: "support@meridianstays.in",
        supportPhone: "+91 80 4120 8800",
        grievanceOfficer: GRIEVANCE_OFFICER_DEFAULT,
        currency: "INR",
      },
    },
  ];
  for (const s of settingsData) {
    await db
      .insert(platformSettings)
      .values(s)
      .onConflictDoUpdate({
        target: platformSettings.key,
        set: { valueJson: s.valueJson, description: s.description },
      });
  }

  // Check if demo users already exist (idempotent seed)
  const existingAdmin = await db
    .select()
    .from(users)
    .where(eq(users.email, "admin@meridianstays.in"))
    .limit(1);

  if (existingAdmin.length > 0) {
    console.log("[db:seed] Seed data already present; skipping duplicate seed.");
    return;
  }

  // 4. Demo Users (clearly marked demonstration accounts)
  const demoPasswordHash = await hashPassword("MeridianDemo@2026");

  const createSeedUser = async (opts: {
    email: string;
    phone: string;
    fullName: string;
    city: string;
    state: string;
    roleCodes: string[];
    isCustomer?: boolean;
  }) => {
    const [u] = await db
      .insert(users)
      .values({
        email: opts.email,
        phone: opts.phone,
        passwordHash: demoPasswordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      })
      .returning();

    await db.insert(userProfiles).values({
      userId: u.id,
      fullName: opts.fullName,
      city: opts.city,
      state: opts.state,
      countryCode: "IN",
      preferredCurrency: "INR",
    });

    for (const rc of opts.roleCodes) {
      const rId = roleMap.get(rc);
      if (rId) await db.insert(userRoles).values({ userId: u.id, roleId: rId });
    }

    await db.insert(notificationPreferences).values({
      userId: u.id,
      bookingEmail: true,
      bookingSms: true,
      promotionalEmail: false,
      promotionalSms: false,
      whatsappTransactional: false,
    });

    let customerId: string | null = null;
    if (opts.isCustomer) {
      const [cust] = await db
        .insert(customers)
        .values({
          userId: u.id,
          fullName: opts.fullName,
          email: opts.email,
          phone: opts.phone,
        })
        .returning();
      customerId = cust.id;
    }

    return { user: u, customerId };
  };

  const adminAcct = await createSeedUser({
    email: "admin@meridianstays.in",
    phone: "+918041208801",
    fullName: "Vikramaditya Rao",
    city: "Bengaluru",
    state: "Karnataka",
    roleCodes: ["SUPER_ADMIN", "SUPPORT_AGENT"],
  });

  const partner1Acct = await createSeedUser({
    email: "partner.heritage@meridianstays.in",
    phone: "+919829011223",
    fullName: "Devendra Rathore",
    city: "Jaipur",
    state: "Rajasthan",
    roleCodes: ["PARTNER_OWNER", "CUSTOMER"],
    isCustomer: true,
  });

  const partner2Acct = await createSeedUser({
    email: "partner.coastal@meridianstays.in",
    phone: "+919822044556",
    fullName: "Nandini Kamat",
    city: "Panaji",
    state: "Goa",
    roleCodes: ["PARTNER_OWNER", "CUSTOMER"],
    isCustomer: true,
  });

  const customer1Acct = await createSeedUser({
    email: "aarav.mehta@example.com",
    phone: "+919811122334",
    fullName: "Aarav Mehta",
    city: "Mumbai",
    state: "Maharashtra",
    roleCodes: ["CUSTOMER"],
    isCustomer: true,
  });

  const customer2Acct = await createSeedUser({
    email: "priya.nair@example.com",
    phone: "+919845099887",
    fullName: "Priya Nair",
    city: "Kochi",
    state: "Kerala",
    roleCodes: ["CUSTOMER"],
    isCustomer: true,
  });

  // 5. Partners
  const [partnerHeritage] = await db
    .insert(partners)
    .values({
      legalBusinessName: "Rathore Heritage Hospitality Pvt. Ltd. [Demo]",
      brandName: "Rathore Heritage Collection",
      contactPersonName: "Devendra Rathore",
      contactEmail: "partner.heritage@meridianstays.in",
      contactPhone: "+919829011223",
      gstin: "08AABCR1234F1Z5",
      businessRegistrationNumber: "CIN-U55101RJ2018PTC061102",
      panNumber: "AABCR1234F",
      bankAccountHolder: "Rathore Heritage Hospitality Pvt Ltd",
      bankAccountLast4: "4821",
      bankIfsc: "HDFC0000142",
      bankName: "HDFC Bank, MI Road Jaipur",
      status: "APPROVED",
      verifiedBy: adminAcct.user.id,
      verifiedAt: new Date(),
    })
    .returning();

  const [partnerCoastal] = await db
    .insert(partners)
    .values({
      legalBusinessName: "Sahyadri & Coastal Retreats LLP [Demo]",
      brandName: "Sahyadri Retreats",
      contactPersonName: "Nandini Kamat",
      contactEmail: "partner.coastal@meridianstays.in",
      contactPhone: "+919822044556",
      gstin: "30AAKFS4567D1Z2",
      businessRegistrationNumber: "LLPIN-AAK-4920",
      panNumber: "AAKFS4567D",
      bankAccountHolder: "Sahyadri & Coastal Retreats LLP",
      bankAccountLast4: "9104",
      bankIfsc: "ICIC0000315",
      bankName: "ICICI Bank, Panaji",
      status: "APPROVED",
      verifiedBy: adminAcct.user.id,
      verifiedAt: new Date(),
    })
    .returning();

  await db.insert(partnerUsers).values([
    { partnerId: partnerHeritage.id, userId: partner1Acct.user.id, roleTitle: "OWNER" },
    { partnerId: partnerCoastal.id, userId: partner2Acct.user.id, roleTitle: "OWNER" },
  ]);

  // 6. Destinations (real coordinates)
  const destSeeds = [
    {
      name: "Jaipur",
      slug: "jaipur",
      state: "Rajasthan",
      description: "Pink City courtyard havelis, Aravalli forts, and sandstone architecture.",
      heroImageUrl: "/images/demo/jaipur-haveli.jpg",
      latitude: "26.912400",
      longitude: "75.787300",
      isPopular: true,
      searchKeywords: "jaipur pink city rajasthan haveli amber fort jai airport JAI",
    },
    {
      name: "Udaipur",
      slug: "udaipur",
      state: "Rajasthan",
      description: "Tranquil Lake Pichola pavilions framed by the Aravalli hills.",
      heroImageUrl: "/images/demo/udaipur-lake.jpg",
      latitude: "24.585400",
      longitude: "73.712500",
      isPopular: true,
      searchKeywords: "udaipur lake pichola rajasthan city palace UDR",
    },
    {
      name: "Goa",
      slug: "goa",
      state: "Goa",
      description: "Palm-lined Arabian Sea beaches, Latin quarters, and coastal sanctuaries.",
      heroImageUrl: "/images/demo/goa-beach-resort.jpg",
      latitude: "15.490900",
      longitude: "73.827800",
      isPopular: true,
      searchKeywords: "goa morjim palolem beach resort panaji dabolim mopa GOI GOX",
    },
    {
      name: "Coorg",
      slug: "coorg",
      state: "Karnataka",
      description: "Misty coffee-estate bungalows nestled across Kodagu rainforests.",
      heroImageUrl: "/images/demo/coorg-estate.jpg",
      latitude: "12.424400",
      longitude: "75.738200",
      isPopular: true,
      searchKeywords: "coorg kodagu madikeri coffee estate hills karnataka weekend",
    },
    {
      name: "Mumbai",
      slug: "mumbai",
      state: "Maharashtra",
      description: "Historic Colaba waterfront, art-deco facades, and Bandra neighbourhoods.",
      heroImageUrl: "/images/demo/mumbai-hotel.jpg",
      latitude: "18.922000",
      longitude: "72.834700",
      isPopular: true,
      searchKeywords: "mumbai colaba bandra gateway of india BOM CSMIA maharashtra",
    },
    {
      name: "Rishikesh",
      slug: "rishikesh",
      state: "Uttarakhand",
      description: "Himalayan foothills overlooking clear emerald Ganges waters.",
      heroImageUrl: "/images/demo/rishikesh-sanctuary.jpg",
      latitude: "30.108700",
      longitude: "78.293200",
      isPopular: true,
      searchKeywords: "rishikesh himalayas ganga uttarakhand wellness yoga dehradun DED",
    },
  ];

  const insertedDests = await db.insert(destinations).values(destSeeds).returning();
  const destBySlug = new Map(insertedDests.map((d) => [d.slug, d]));

  // 7. Demonstration Properties (8 Approved + 1 Submitted Pending Review)
  const today = todayIsoUtc();

  interface DemoPropInput {
    partnerId: string;
    destSlug: string;
    name: string;
    slug: string;
    propertyType: string;
    status: string;
    isVerified: boolean;
    isWeekendGetaway: boolean;
    isBeachProperty: boolean;
    starRating: number;
    starClassificationVerified: boolean;
    tagline: string;
    description: string;
    addressLine1: string;
    areaLocality: string;
    city: string;
    state: string;
    postalCode: string;
    latitude: number;
    longitude: number;
    payAtPropertyEnabled: boolean;
    cancellationPolicyCode: string;
    amenities: string[];
    images: Array<{ url: string; category: string; altText: string; isPrimary?: boolean }>;
    landmarks: Array<{ name: string; category: string; lat: number; lon: number }>;
    rooms: Array<{
      name: string;
      category: string;
      description: string;
      bedType: string;
      bedsCount: number;
      maxAdults: number;
      maxChildren: number;
      maxOccupancy: number;
      sizeSqMeters: number;
      totalUnits: number;
      basePriceMinor: number;
      weekendPriceMinor: number;
      imageUrl: string;
      amenities: string[];
      mealPlans: Array<{ name: string; mealPlanCode: string; cancellationPolicyCode: string; modifierBps: number; payAtProp: boolean }>;
    }>;
  }

  const demoProps: DemoPropInput[] = [
    {
      partnerId: partnerHeritage.id,
      destSlug: "jaipur",
      name: "The Suryagarh Courtyard [Demo]",
      slug: "the-suryagarh-courtyard-jaipur",
      propertyType: "HERITAGE_HAVELI",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: true,
      isBeachProperty: false,
      starRating: 5,
      starClassificationVerified: true,
      tagline: "Sandstone colonnades and quiet reflection pools in Civil Lines",
      description:
        "Demonstration Heritage Property: Set behind quiet bougainvillea-draped sandstone walls in Jaipur's Civil Lines, The Suryagarh Courtyard combines traditional Rajasthani jharokha masonry with calm contemporary suites, an all-day courtyard dining room, and a heated limestone lap pool.",
      addressLine1: "14 Bhawani Singh Marg, Civil Lines",
      areaLocality: "Civil Lines",
      city: "Jaipur",
      state: "Rajasthan",
      postalCode: "302006",
      latitude: 26.9045,
      longitude: 75.7896,
      payAtPropertyEnabled: true,
      cancellationPolicyCode: "FREE_48H",
      amenities: [
        "FREE_WIFI",
        "POOL",
        "PARKING",
        "RESTAURANT",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "AIRPORT_TRANSFER",
        "SPA",
        "ROOM_SERVICE",
        "WHEELCHAIR_ACCESS",
      ],
      images: [
        { url: "/images/demo/hero-courtyard.jpg", category: "EXTERIOR", altText: "Sandstone courtyard pool at The Suryagarh Courtyard", isPrimary: true },
        { url: "/images/demo/jaipur-haveli.jpg", category: "EXTERIOR", altText: "Heritage Rajasthan facade in Jaipur" },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Canopy king bed in Courtyard Suite" },
        { url: "/images/demo/bathroom-spa.jpg", category: "BATHROOM", altText: "Limestone soaking tub in suite bathroom" },
        { url: "/images/demo/restaurant-dining.jpg", category: "RESTAURANT", altText: "Evening heritage dining hall" },
      ],
      landmarks: [
        { name: "Jaipur International Airport (JAI)", category: "AIRPORT", lat: 26.8242, lon: 75.8122 },
        { name: "Jaipur Junction Railway Station", category: "RAILWAY_STATION", lat: 26.9197, lon: 75.7878 },
        { name: "Hawa Mahal & Old City", category: "ATTRACTION", lat: 26.9239, lon: 75.8267 },
      ],
      rooms: [
        {
          name: "Courtyard Deluxe King",
          category: "Deluxe Room",
          description: "Hand-chiseled sandstone walls overlooking the inner citrus courtyard with solid teak desk and rainfall shower.",
          bedType: "KING",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 38,
          totalUnits: 6,
          basePriceMinor: 1180000, // Rs 11,800
          weekendPriceMinor: 1340000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "WORKSPACE", "SAFE", "TEA_COFFEE"],
          mealPlans: [
            { name: "Room Only (Flexible)", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: true },
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_48H", modifierBps: 1200, payAtProp: false },
          ],
        },
        {
          name: "Royal Jharokha Suite",
          category: "Presidential Suite",
          description: "Private arched sitting verandah, freestanding limestone soaking tub, and curated Jaipur textile finishes.",
          bedType: "KING_SOFA",
          bedsCount: 2,
          maxAdults: 3,
          maxChildren: 2,
          maxOccupancy: 4,
          sizeSqMeters: 68,
          totalUnits: 1, // Single top-tier suite ideal for concurrent contention testing
          basePriceMinor: 1850000,
          weekendPriceMinor: 2100000,
          imageUrl: "/images/demo/bathroom-spa.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "BALCONY", "SAFE", "TEA_COFFEE"],
          mealPlans: [
            { name: "Breakfast & Heritage Afternoon Tea", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerHeritage.id,
      destSlug: "udaipur",
      name: "Aravalli Lakeview Pavilion [Demo]",
      slug: "aravalli-lakeview-pavilion-udaipur",
      propertyType: "BOUTIQUE_HOTEL",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: true,
      isBeachProperty: false,
      starRating: 5,
      starClassificationVerified: true,
      tagline: "Quiet lake-facing terraces along Fateh Sagar & Pichola corridor",
      description:
        "Demonstration Boutique Property: Perched along a calm bend overlooking Lake Pichola and the Aravalli ridge, Aravalli Lakeview Pavilion offers 22 lakefront rooms, rooftop dining, and bespoke boat transfers.",
      addressLine1: "27 Ambavgarh Waterfront",
      areaLocality: "Ambavgarh",
      city: "Udaipur",
      state: "Rajasthan",
      postalCode: "313001",
      latitude: 24.5812,
      longitude: 73.6795,
      payAtPropertyEnabled: false,
      cancellationPolicyCode: "FREE_48H",
      amenities: [
        "FREE_WIFI",
        "POOL",
        "RESTAURANT",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "AIRPORT_TRANSFER",
        "SPA",
        "ELEVATOR",
      ],
      images: [
        { url: "/images/demo/udaipur-lake.jpg", category: "EXTERIOR", altText: "Udaipur lakefront view from terrace", isPrimary: true },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Lakeview Pavilion suite bedroom" },
        { url: "/images/demo/resort-pool.jpg", category: "POOL", altText: "Terrace swimming pool" },
      ],
      landmarks: [
        { name: "Maharana Pratap Airport (UDR)", category: "AIRPORT", lat: 24.6177, lon: 73.8961 },
        { name: "Udaipur City Palace", category: "ATTRACTION", lat: 24.5764, lon: 73.6835 },
        { name: "Udaipur City Railway Station", category: "RAILWAY_STATION", lat: 24.5686, lon: 73.7023 },
      ],
      rooms: [
        {
          name: "Lakefront Superior King",
          category: "Superior Room",
          description: "Floor-to-ceiling arched windows framing sunrise views across the lake.",
          bedType: "KING",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 42,
          totalUnits: 5,
          basePriceMinor: 1520000,
          weekendPriceMinor: 1750000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "BALCONY", "SAFE"],
          mealPlans: [
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: false },
            { name: "Advance Saver (Non-Refundable)", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "NON_REFUNDABLE", modifierBps: -1200, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerCoastal.id,
      destSlug: "goa",
      name: "Morjim Saltwater Retreat [Demo]",
      slug: "morjim-saltwater-retreat-goa",
      propertyType: "RESORT",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: true,
      isBeachProperty: true,
      starRating: 4,
      starClassificationVerified: true,
      tagline: "Shaded coconut grove cabanas steps from Morjim shoreline",
      description:
        "Demonstration Beach Resort: Tucked behind a quiet cashew and palm grove on North Goa's Morjim stretch, featuring a saltwater lap pool, coastal Goan kitchen, and breezy verandah rooms.",
      addressLine1: "Survey 88/4 Vithaldas Waddo, Morjim",
      areaLocality: "Morjim",
      city: "Goa",
      state: "Goa",
      postalCode: "403512",
      latitude: 15.6305,
      longitude: 73.7336,
      payAtPropertyEnabled: true,
      cancellationPolicyCode: "FREE_24H",
      amenities: [
        "FREE_WIFI",
        "POOL",
        "PARKING",
        "RESTAURANT",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "FAMILY_FRIENDLY",
        "AIRPORT_TRANSFER",
      ],
      images: [
        { url: "/images/demo/goa-beach-resort.jpg", category: "EXTERIOR", altText: "Morjim coastline at sunset", isPrimary: true },
        { url: "/images/demo/resort-pool.jpg", category: "POOL", altText: "Saltwater courtyard swimming pool" },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Coastal pavilion room" },
      ],
      landmarks: [
        { name: "Manohar International Airport Mopa (GOX)", category: "AIRPORT", lat: 15.7311, lon: 73.8689 },
        { name: "Morjim Beach Access", category: "ATTRACTION", lat: 15.6295, lon: 73.7311 },
        { name: "Chapora Fort", category: "LANDMARK", lat: 15.6054, lon: 73.7365 },
      ],
      rooms: [
        {
          name: "Palm Verandah Room",
          category: "Deluxe Room",
          description: "Private shaded verandah overlooking tropical palms with natural laterite accents.",
          bedType: "QUEEN",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 34,
          totalUnits: 8,
          basePriceMinor: 680000,
          weekendPriceMinor: 790000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "BALCONY"],
          mealPlans: [
            { name: "Room Only", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_24H", modifierBps: 0, payAtProp: true },
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_24H", modifierBps: 1000, payAtProp: false },
          ],
        },
        {
          name: "Two-Bedroom Family Villa",
          category: "Family Room",
          description: "Interconnected bedrooms with garden lounge deck ideal for families travelling together.",
          bedType: "DOUBLE_DOUBLE",
          bedsCount: 2,
          maxAdults: 4,
          maxChildren: 2,
          maxOccupancy: 6,
          sizeSqMeters: 74,
          totalUnits: 3,
          basePriceMinor: 1120000,
          weekendPriceMinor: 1290000,
          imageUrl: "/images/demo/resort-pool.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "BALCONY", "TEA_COFFEE"],
          mealPlans: [
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerCoastal.id,
      destSlug: "goa",
      name: "Palolem Palms Cottages [Demo]",
      slug: "palolem-palms-cottages-goa",
      propertyType: "HOMESTAY",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: false,
      isBeachProperty: true,
      starRating: 3,
      starClassificationVerified: true,
      tagline: "Clean, quiet whitewashed garden cottages 200m from Palolem Bay",
      description:
        "Demonstration Budget Beach Stay: Family-run garden cottages offering spotless rooms, high-speed fiber Wi-Fi, home-cooked Konkan breakfasts, and easy walking access to Palolem's calm crescent bay.",
      addressLine1: "H.No. 142 Ourem Road, Palolem",
      areaLocality: "Palolem",
      city: "Goa",
      state: "Goa",
      postalCode: "403702",
      latitude: 15.0101,
      longitude: 74.0232,
      payAtPropertyEnabled: true,
      cancellationPolicyCode: "FREE_24H",
      amenities: [
        "FREE_WIFI",
        "PARKING",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "PET_FRIENDLY",
        "FAMILY_FRIENDLY",
      ],
      images: [
        { url: "/images/demo/goa-beach-resort.jpg", category: "EXTERIOR", altText: "Palolem bay coastline near cottages", isPrimary: true },
        { url: "/images/demo/deluxe-room.jpg", category: "ROOM", altText: "Clean garden cottage interior" },
      ],
      landmarks: [
        { name: "Canacona Railway Station", category: "RAILWAY_STATION", lat: 15.0099, lon: 74.0414 },
        { name: "Goa Dabolim Airport (GOI)", category: "AIRPORT", lat: 15.3808, lon: 73.8314 },
        { name: "Palolem Beach Crescent", category: "ATTRACTION", lat: 15.0099, lon: 74.0234 },
      ],
      rooms: [
        {
          name: "Garden Standard Cottage",
          category: "Standard Room",
          description: "Bright whitewashed cottage with split AC, workspace table, and private porch.",
          bedType: "QUEEN",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 24,
          totalUnits: 10,
          basePriceMinor: 280000, // Rs 2,800 budget friendly
          weekendPriceMinor: 330000,
          imageUrl: "/images/demo/deluxe-room.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "WORKSPACE"],
          mealPlans: [
            { name: "Room Only (Pay at Property)", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_24H", modifierBps: 0, payAtProp: true },
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_24H", modifierBps: 1500, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerCoastal.id,
      destSlug: "coorg",
      name: "Mercara Estate Bungalow [Demo]",
      slug: "mercara-estate-bungalow-coorg",
      propertyType: "VILLA",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: true,
      isBeachProperty: false,
      starRating: 4,
      starClassificationVerified: true,
      tagline: "1940s planter's bungalow surrounded by Arabica coffee slopes",
      description:
        "Demonstration Estate Villa: Set inside an active 40-acre shade-grown coffee plantation outside Madikeri, featuring deep rosewood verandahs, Kodava estate meals, and pet-friendly forest walking trails.",
      addressLine1: "Makkandur Estate Road, Madikeri",
      areaLocality: "Madikeri Hills",
      city: "Coorg",
      state: "Karnataka",
      postalCode: "571201",
      latitude: 12.4567,
      longitude: 75.7419,
      payAtPropertyEnabled: false,
      cancellationPolicyCode: "PARTIAL_7D",
      amenities: [
        "FREE_WIFI",
        "PARKING",
        "RESTAURANT",
        "BREAKFAST",
        "PET_FRIENDLY",
        "FAMILY_FRIENDLY",
      ],
      images: [
        { url: "/images/demo/coorg-estate.jpg", category: "EXTERIOR", altText: "Coorg estate plantation hills", isPrimary: true },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Estate heritage timber bedroom" },
      ],
      landmarks: [
        { name: "Kannur International Airport (CNN)", category: "AIRPORT", lat: 11.9186, lon: 75.5472 },
        { name: "Raja's Seat Viewpoint", category: "ATTRACTION", lat: 12.4163, lon: 75.7366 },
        { name: "Abbey Falls", category: "ATTRACTION", lat: 12.4573, lon: 75.7164 },
      ],
      rooms: [
        {
          name: "Planter's Verandah Suite",
          category: "Suite",
          description: "High timber ceilings, wood-burning hearth, and panoramic coffee-valley sit-out.",
          bedType: "KING",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 2,
          maxOccupancy: 4,
          sizeSqMeters: 48,
          totalUnits: 4,
          basePriceMinor: 640000,
          weekendPriceMinor: 760000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "BALCONY", "TEA_COFFEE"],
          mealPlans: [
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "PARTIAL_7D", modifierBps: 0, payAtProp: false },
            { name: "Half Board (Breakfast & Dinner)", mealPlanCode: "HALF_BOARD", cancellationPolicyCode: "PARTIAL_7D", modifierBps: 2200, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerHeritage.id,
      destSlug: "mumbai",
      name: "Apollo Pier Residence [Demo]",
      slug: "apollo-pier-residence-mumbai",
      propertyType: "HOTEL",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: false,
      isBeachProperty: false,
      starRating: 5,
      starClassificationVerified: true,
      tagline: "Refined Colaba business & leisure hotel near Mumbai Harbour",
      description:
        "Demonstration City Luxury Hotel: Minutes from Horniman Circle and Kala Ghoda galleries, Apollo Pier Residence pairs soundproofed travertine suites with a 24-hour dining room and dedicated executive work lounges.",
      addressLine1: "19 Mereweather Road, Colaba",
      areaLocality: "Colaba",
      city: "Mumbai",
      state: "Maharashtra",
      postalCode: "400001",
      latitude: 18.9217,
      longitude: 72.8318,
      payAtPropertyEnabled: true,
      cancellationPolicyCode: "FREE_24H",
      amenities: [
        "FREE_WIFI",
        "PARKING",
        "RESTAURANT",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "GYM",
        "ELEVATOR",
        "ROOM_SERVICE",
        "AIRPORT_TRANSFER",
        "WHEELCHAIR_ACCESS",
      ],
      images: [
        { url: "/images/demo/mumbai-hotel.jpg", category: "EXTERIOR", altText: "Colaba heritage architectural balconies", isPrimary: true },
        { url: "/images/demo/restaurant-dining.jpg", category: "RESTAURANT", altText: "All-day Mumbai dining lounge" },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Executive suite room" },
      ],
      landmarks: [
        { name: "Chhatrapati Shivaji Maharaj International Airport (BOM)", category: "AIRPORT", lat: 19.0896, lon: 72.8656 },
        { name: "Chhatrapati Shivaji Maharaj Terminus (CSMT)", category: "RAILWAY_STATION", lat: 18.9398, lon: 72.8355 },
        { name: "Gateway of India", category: "ATTRACTION", lat: 18.922, lon: 72.8347 },
      ],
      rooms: [
        {
          name: "Colaba Executive Room",
          category: "Executive Room",
          description: "Quiet high-floor room with ergonomic workspace, espresso bar, and double-glazed city windows.",
          bedType: "KING",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 36,
          totalUnits: 8,
          basePriceMinor: 1150000,
          weekendPriceMinor: 1220000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "WORKSPACE", "SAFE"],
          mealPlans: [
            { name: "Flexible Room Only (Pay at Property)", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_24H", modifierBps: 0, payAtProp: true },
            { name: "Business Breakfast Rate", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_24H", modifierBps: 1000, payAtProp: false },
          ],
        },
      ],
    },
    {
      partnerId: partnerCoastal.id,
      destSlug: "mumbai",
      name: "Bandra West Townhouse [Demo]",
      slug: "bandra-west-townhouse-mumbai",
      propertyType: "SERVICED_APARTMENT",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: false,
      isBeachProperty: false,
      starRating: 3,
      starClassificationVerified: true,
      tagline: "Bright, well-priced serviced studios on tree-lined Pali Hill",
      description:
        "Demonstration Urban Studio Stay: Designed for solo travellers, consultants, and short city stays in Bandra West with reliable fiber internet, kitchenette facilities, and self-service laundry access.",
      addressLine1: "41 Chapel Road, Bandra West",
      areaLocality: "Bandra West",
      city: "Mumbai",
      state: "Maharashtra",
      postalCode: "400050",
      latitude: 19.0544,
      longitude: 72.8286,
      payAtPropertyEnabled: true,
      cancellationPolicyCode: "FREE_24H",
      amenities: ["FREE_WIFI", "AIR_CONDITIONING", "ELEVATOR", "FAMILY_FRIENDLY"],
      images: [
        { url: "/images/demo/deluxe-room.jpg", category: "ROOM", altText: "Bandra Townhouse interior", isPrimary: true },
        { url: "/images/demo/bathroom-spa.jpg", category: "BATHROOM", altText: "Modern limestone bath" },
      ],
      landmarks: [
        { name: "Mumbai International Airport (BOM)", category: "AIRPORT", lat: 19.0896, lon: 72.8656 },
        { name: "Bandra Terminus", category: "RAILWAY_STATION", lat: 19.0626, lon: 72.8414 },
        { name: "Carter Road Promenade", category: "ATTRACTION", lat: 19.0669, lon: 72.8221 },
      ],
      rooms: [
        {
          name: "Pali Studio Queen",
          category: "Standard Room",
          description: "Compact urban studio with queen bed, work desk, and smart climate control.",
          bedType: "QUEEN",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 0,
          maxOccupancy: 2,
          sizeSqMeters: 22,
          totalUnits: 9,
          basePriceMinor: 360000,
          weekendPriceMinor: 410000,
          imageUrl: "/images/demo/deluxe-room.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "WORKSPACE"],
          mealPlans: [
            { name: "Room Only", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_24H", modifierBps: 0, payAtProp: true },
          ],
        },
      ],
    },
    {
      partnerId: partnerHeritage.id,
      destSlug: "rishikesh",
      name: "Alaknanda Cedar Sanctuary [Demo]",
      slug: "alaknanda-cedar-sanctuary-rishikesh",
      propertyType: "RESORT",
      status: "APPROVED",
      isVerified: true,
      isWeekendGetaway: true,
      isBeachProperty: false,
      starRating: 4,
      starClassificationVerified: true,
      tagline: "Stone and cedar riverside cottages upstream of Tapovan",
      description:
        "Demonstration Himalayan Sanctuary: Quiet riverbank pavilions surrounded by sal forests 15 minutes upstream of Laxman Jhula, offering morning breathwork decks, Sattvic & regional dining, and guided trails.",
      addressLine1: "Milestone 12, Badrinath Road, Shivpuri",
      areaLocality: "Shivpuri",
      city: "Rishikesh",
      state: "Uttarakhand",
      postalCode: "249192",
      latitude: 30.1381,
      longitude: 78.3879,
      payAtPropertyEnabled: false,
      cancellationPolicyCode: "FREE_48H",
      amenities: [
        "FREE_WIFI",
        "PARKING",
        "RESTAURANT",
        "AIR_CONDITIONING",
        "BREAKFAST",
        "SPA",
        "FAMILY_FRIENDLY",
      ],
      images: [
        { url: "/images/demo/rishikesh-sanctuary.jpg", category: "EXTERIOR", altText: "Himalayan foothills and river beside sanctuary", isPrimary: true },
        { url: "/images/demo/suite-interior.jpg", category: "ROOM", altText: "Cedar pavilion suite" },
      ],
      landmarks: [
        { name: "Jolly Grant Airport Dehradun (DED)", category: "AIRPORT", lat: 30.1897, lon: 78.1803 },
        { name: "Yog Nagari Rishikesh Railway Station", category: "RAILWAY_STATION", lat: 30.1045, lon: 78.2886 },
        { name: "Laxman Jhula", category: "ATTRACTION", lat: 30.1264, lon: 78.3298 },
      ],
      rooms: [
        {
          name: "Riverstone Cedar Cottage",
          category: "Deluxe Room",
          description: "Private cedar deck overlooking forested river bends with natural stone bath.",
          bedType: "KING",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 1,
          maxOccupancy: 3,
          sizeSqMeters: 36,
          totalUnits: 6,
          basePriceMinor: 590000,
          weekendPriceMinor: 690000,
          imageUrl: "/images/demo/suite-interior.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING", "BALCONY", "TEA_COFFEE"],
          mealPlans: [
            { name: "Breakfast Included", mealPlanCode: "BREAKFAST_INCLUDED", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: false },
          ],
        },
      ],
    },
    // Pending property submission (NOT publicly visible until Super Admin approves)
    {
      partnerId: partnerHeritage.id,
      destSlug: "jaipur",
      name: "Haveli Mandawa House [Demo Pending]",
      slug: "haveli-mandawa-house-jaipur",
      propertyType: "HERITAGE_HAVELI",
      status: "SUBMITTED",
      isVerified: false,
      isWeekendGetaway: true,
      isBeachProperty: false,
      starRating: 4,
      starClassificationVerified: false,
      tagline: "Restored 19th-century merchant courtyard awaiting marketplace approval",
      description:
        "Demonstration Pending Listing: Submitted by Rathore Heritage Collection for administrative compliance verification before public marketplace launch.",
      addressLine1: "8 Station Road, Bani Park",
      areaLocality: "Bani Park",
      city: "Jaipur",
      state: "Rajasthan",
      postalCode: "302016",
      latitude: 26.9278,
      longitude: 75.7921,
      payAtPropertyEnabled: false,
      cancellationPolicyCode: "FREE_48H",
      amenities: ["FREE_WIFI", "PARKING", "RESTAURANT", "AIR_CONDITIONING"],
      images: [
        { url: "/images/demo/jaipur-haveli.jpg", category: "EXTERIOR", altText: "Haveli Mandawa facade", isPrimary: true },
      ],
      landmarks: [
        { name: "Jaipur Junction Railway Station", category: "RAILWAY_STATION", lat: 26.9197, lon: 75.7878 },
      ],
      rooms: [
        {
          name: "Bani Courtyard Room",
          category: "Standard Room",
          description: "Restored frescoed courtyard room.",
          bedType: "QUEEN",
          bedsCount: 1,
          maxAdults: 2,
          maxChildren: 0,
          maxOccupancy: 2,
          sizeSqMeters: 28,
          totalUnits: 4,
          basePriceMinor: 490000,
          weekendPriceMinor: 550000,
          imageUrl: "/images/demo/deluxe-room.jpg",
          amenities: ["FREE_WIFI", "AIR_CONDITIONING"],
          mealPlans: [
            { name: "Room Only", mealPlanCode: "ROOM_ONLY", cancellationPolicyCode: "FREE_48H", modifierBps: 0, payAtProp: false },
          ],
        },
      ],
    },
  ];

  const propBySlug = new Map<string, typeof properties.$inferSelect>();
  const roomByPropSlug = new Map<string, Array<{ room: typeof roomTypes.$inferSelect; plan: typeof ratePlans.$inferSelect }>>();

  for (const p of demoProps) {
    const dest = destBySlug.get(p.destSlug)!;
    const [prop] = await db
      .insert(properties)
      .values({
        partnerId: p.partnerId,
        destinationId: dest.id,
        name: p.name,
        slug: p.slug,
        propertyType: p.propertyType,
        status: p.status,
        isVerified: p.isVerified,
        isWeekendGetaway: p.isWeekendGetaway,
        isBeachProperty: p.isBeachProperty,
        starRating: p.starRating,
        starClassificationVerified: p.starClassificationVerified,
        tagline: p.tagline,
        description: p.description,
        addressLine1: p.addressLine1,
        areaLocality: p.areaLocality,
        city: p.city,
        state: p.state,
        countryCode: "IN",
        postalCode: p.postalCode,
        latitude: p.latitude.toFixed(6),
        longitude: p.longitude.toFixed(6),
        checkInTime: "14:00",
        checkOutTime: "11:00",
        contactEmail: `concierge.${p.destSlug}@meridianstays.in`,
        contactPhone: "+918041208899",
        payAtPropertyEnabled: p.payAtPropertyEnabled,
        instantConfirmation: true,
        cancellationPolicyCode: p.cancellationPolicyCode,
        childPolicy: "Children of all ages are welcome. Children under 6 stay complimentary using existing bedding.",
        petPolicy: p.amenities.includes("PET_FRIENDLY")
          ? "Well-behaved pets welcome with advance notice; ₹1,000 cleaning surcharge per stay."
          : "Pets are not permitted at this property, with the exception of certified assistance animals.",
        smokingPolicy: "All indoor suites and public interiors are strictly non-smoking. Designated outdoor zones provided.",
        idRequirementPolicy: "Valid government-issued photo ID (Passport, Aadhaar, Driving Licence, or Voter ID) required at check-in for all adult guests.",
        depositPolicy: "No upfront security deposit required for confirmed prepaid reservations.",
        currencyCode: "INR",
        approvedAt: p.isVerified ? new Date() : null,
        approvedBy: p.isVerified ? adminAcct.user.id : null,
      })
      .returning();

    propBySlug.set(p.slug, prop);

    await db.insert(propertyImages).values(
      p.images.map((img, idx) => ({
        propertyId: prop.id,
        category: img.category,
        url: img.url,
        altText: img.altText,
        sortOrder: idx,
        isPrimary: Boolean(img.isPrimary),
        status: "APPROVED",
      }))
    );

    await db.insert(propertyAmenities).values(
      p.amenities.map((code) => ({
        propertyId: prop.id,
        amenityCode: code,
        verifiedByPartner: true,
      }))
    );

    if (p.landmarks.length > 0) {
      await db.insert(propertyLandmarks).values(
        p.landmarks.map((lm) => ({
          propertyId: prop.id,
          name: lm.name,
          category: lm.category,
          latitude: lm.lat.toFixed(6),
          longitude: lm.lon.toFixed(6),
          distanceKm: haversineDistanceKm(p.latitude, p.longitude, lm.lat, lm.lon).toFixed(2),
        }))
      );
    }

    await db.insert(propertyDocuments).values({
      partnerId: p.partnerId,
      propertyId: prop.id,
      documentType: "TRADE_LICENSE",
      fileName: `${p.slug}-hospitality-license.pdf`,
      storageKey: `demo/licenses/${p.slug}.pdf`,
      mimeType: "application/pdf",
      fileSizeBytes: 248000,
      status: p.isVerified ? "VERIFIED" : "PENDING",
      uploadedBy: p.partnerId === partnerHeritage.id ? partner1Acct.user.id : partner2Acct.user.id,
      reviewedBy: p.isVerified ? adminAcct.user.id : null,
      reviewedAt: p.isVerified ? new Date() : null,
    });

    const createdRoomPairs: Array<{ room: typeof roomTypes.$inferSelect; plan: typeof ratePlans.$inferSelect }> = [];
    for (const r of p.rooms) {
      const [room] = await db
        .insert(roomTypes)
        .values({
          propertyId: prop.id,
          name: r.name,
          slug: `${p.slug}-${r.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          category: r.category,
          description: r.description,
          bedType: r.bedType,
          bedsCount: r.bedsCount,
          maxAdults: r.maxAdults,
          maxChildren: r.maxChildren,
          maxOccupancy: r.maxOccupancy,
          sizeSqMeters: r.sizeSqMeters,
          totalUnits: r.totalUnits,
          basePriceMinor: r.basePriceMinor,
          weekendPriceMinor: r.weekendPriceMinor,
          currencyCode: "INR",
          isActive: true,
        })
        .returning();

      await db.insert(roomImages).values({
        roomTypeId: room.id,
        url: r.imageUrl,
        altText: `${r.name} at ${p.name}`,
        sortOrder: 0,
      });

      if (r.amenities.length > 0) {
        await db.insert(roomAmenities).values(
          r.amenities.map((code) => ({ roomTypeId: room.id, amenityCode: code }))
        );
      }

      let primaryPlan: typeof ratePlans.$inferSelect | null = null;
      for (const mp of r.mealPlans) {
        const [pl] = await db
          .insert(ratePlans)
          .values({
            propertyId: prop.id,
            roomTypeId: room.id,
            name: mp.name,
            mealPlanCode: mp.mealPlanCode,
            cancellationPolicyCode: mp.cancellationPolicyCode,
            isPayAtProperty: mp.payAtProp,
            isInstantConfirmation: true,
            priceModifierBasisPoints: mp.modifierBps,
          })
          .returning();
        if (!primaryPlan) primaryPlan = pl;
      }

      // Seed 120 days of room_inventory (-7 to +113)
      const invBatch = [];
      for (let offset = -7; offset < 113; offset += 1) {
        invBatch.push({
          roomTypeId: room.id,
          stayDate: addDaysIso(today, offset),
          totalRooms: r.totalUnits,
          bookedRooms: 0,
          heldRooms: 0,
          isClosed: false,
          minStay: 1,
          maxStay: 30,
        });
      }
      await db.insert(roomInventory).values(invBatch);
      if (primaryPlan) createdRoomPairs.push({ room, plan: primaryPlan });
    }
    roomByPropSlug.set(p.slug, createdRoomPairs);
  }

  // 8. Commission Rules & Coupons
  await db.insert(commissionRules).values([
    {
      name: "Standard Marketplace Commission (15%)",
      scope: "GLOBAL_DEFAULT",
      ruleType: "PERCENTAGE",
      basisPoints: 1500,
      effectiveFrom: addDaysIso(today, -60),
      isActive: true,
      createdBy: adminAcct.user.id,
    },
    {
      name: "Coastal Launch Partner Rate (12%)",
      scope: "PARTNER",
      partnerId: partnerCoastal.id,
      ruleType: "PERCENTAGE",
      basisPoints: 1200,
      effectiveFrom: addDaysIso(today, -30),
      isActive: true,
      createdBy: adminAcct.user.id,
    },
  ]);

  await db.insert(coupons).values([
    {
      code: "MERIDIAN10",
      title: "10% Seasonal Privilege (up to ₹2,000)",
      discountType: "PERCENTAGE",
      discountValue: 10,
      minBookingMinor: 400000, // Rs 4,000
      maxDiscountMinor: 200000, // Rs 2,000
      startsAt: new Date(Date.now() - 86_400_000 * 30),
      expiresAt: new Date(Date.now() + 86_400_000 * 180),
      usageLimitTotal: 500,
      usageLimitPerUser: 2,
      isActive: true,
      createdBy: adminAcct.user.id,
    },
    {
      code: "STAY1500",
      title: "Flat ₹1,500 off stays above ₹10,000",
      discountType: "FIXED",
      discountValue: 150000,
      minBookingMinor: 1000000,
      maxDiscountMinor: 150000,
      startsAt: new Date(Date.now() - 86_400_000 * 15),
      expiresAt: new Date(Date.now() + 86_400_000 * 120),
      usageLimitTotal: 250,
      usageLimitPerUser: 1,
      isActive: true,
      createdBy: adminAcct.user.id,
    },
  ]);

  // 9. Completed Reservations + Authentic Verified-Stay Reviews (never fabricated without real stays)
  const completedFixtures = [
    {
      propSlug: "the-suryagarh-courtyard-jaipur",
      user: customer1Acct,
      ref: "MS-2610-DEMO01",
      daysAgoStart: 22,
      nights: 2,
      clean: 5,
      loc: 5,
      fac: 5,
      staff: 5,
      val: 4,
      title: "Quiet sandstone sanctuary in Civil Lines",
      comment:
        "Immaculate courtyard, warm and unobtrusive hospitality, and crisp linen in the Courtyard Deluxe room. Check-in took two minutes and breakfast in the verandah was memorable.",
    },
    {
      propSlug: "morjim-saltwater-retreat-goa",
      user: customer2Acct,
      ref: "MS-2610-DEMO02",
      daysAgoStart: 15,
      nights: 3,
      clean: 5,
      loc: 5,
      fac: 4,
      staff: 5,
      val: 5,
      title: "Breezy palms and genuine coastal calm",
      comment:
        "Walked straight out to Morjim beach at sunrise every morning. Saltwater lap pool is spotless and the kitchen's Konkan fish curry is outstanding.",
    },
    {
      propSlug: "apollo-pier-residence-mumbai",
      user: customer1Acct,
      ref: "MS-2611-DEMO03",
      daysAgoStart: 9,
      nights: 2,
      clean: 5,
      loc: 5,
      fac: 4,
      staff: 5,
      val: 4,
      title: "Effortless Colaba base for client meetings",
      comment:
        "Soundproofing against street traffic works remarkably well, Wi-Fi bandwidth handled back-to-back video calls, and CSMT is 10 minutes away.",
    },
    {
      propSlug: "mercara-estate-bungalow-coorg",
      user: customer2Acct,
      ref: "MS-2611-DEMO04",
      daysAgoStart: 12,
      nights: 2,
      clean: 5,
      loc: 5,
      fac: 4,
      staff: 5,
      val: 5,
      title: "Morning mist over coffee slopes",
      comment:
        "Woke up to birdsong and estate-roasted filter coffee on the timber verandah. Our dog loved the marked plantation trails.",
    },
  ];

  for (const fx of completedFixtures) {
    const prop = propBySlug.get(fx.propSlug)!;
    const roomPair = roomByPropSlug.get(fx.propSlug)![0];
    const checkIn = addDaysIso(today, -fx.daysAgoStart);
    const checkOut = addDaysIso(checkIn, fx.nights);
    const subtotal = roomPair.room.basePriceMinor * fx.nights;
    const taxes = Math.round(subtotal * 0.18);
    const total = subtotal + taxes;
    const commission = Math.round(subtotal * 0.15);
    const netPartner = total - commission;

    const [res] = await db
      .insert(reservations)
      .values({
        bookingReference: fx.ref,
        idempotencyKey: `seed_${fx.ref}`,
        customerId: fx.user.customerId,
        userId: fx.user.user.id,
        partnerId: prop.partnerId,
        propertyId: prop.id,
        status: "COMPLETED",
        paymentMode: "ONLINE",
        guestFullName: fx.user.user.email!.startsWith("aarav") ? "Aarav Mehta" : "Priya Nair",
        guestEmail: fx.user.user.email!,
        guestPhone: fx.user.user.phone!,
        checkIn,
        checkOut,
        nightsCount: fx.nights,
        roomsCount: 1,
        adultsCount: 2,
        childrenCount: 0,
        currencyCode: "INR",
        roomSubtotalMinor: subtotal,
        taxesMinor: taxes,
        mandatoryChargesMinor: 0,
        discountMinor: 0,
        totalPayableMinor: total,
        commissionMinor: commission,
        netPartnerSettlementMinor: netPartner,
      })
      .returning();

    await db.insert(reservationRooms).values({
      reservationId: res.id,
      roomTypeId: roomPair.room.id,
      ratePlanId: roomPair.plan.id,
      roomTypeName: roomPair.room.name,
      ratePlanName: roomPair.plan.name,
      roomsCount: 1,
      nightlyBreakdownJson: Array.from({ length: fx.nights }, (_, i) => ({
        stayDate: addDaysIso(checkIn, i),
        unitPriceMinor: roomPair.room.basePriceMinor,
        taxMinor: Math.round(roomPair.room.basePriceMinor * 0.18),
      })),
      subtotalMinor: subtotal,
    });

    await db.insert(reservationGuests).values({
      reservationId: res.id,
      fullName: res.guestFullName,
      isPrimary: true,
      isChild: false,
    });

    const policyMeta = CANCELLATION_POLICIES[0];
    await db.insert(bookingPolicySnapshots).values({
      reservationId: res.id,
      cancellationPolicyCode: prop.cancellationPolicyCode,
      cancellationPolicyText: policyMeta.description,
      checkInTime: prop.checkInTime,
      checkOutTime: prop.checkOutTime,
      mealPlanCode: roomPair.plan.mealPlanCode,
      childPolicy: prop.childPolicy,
      petPolicy: prop.petPolicy,
      smokingPolicy: prop.smokingPolicy,
      idRequirementPolicy: prop.idRequirementPolicy,
      depositPolicy: prop.depositPolicy,
      propertyAddressSnapshot: `${prop.addressLine1}, ${prop.city}`,
      gstRateInfoJson: { effectiveRatePercent: 18, taxRuleNote: "Standard GST slab" },
      partnerLegalNameSnapshot:
        prop.partnerId === partnerHeritage.id
          ? partnerHeritage.legalBusinessName
          : partnerCoastal.legalBusinessName,
      partnerGstinSnapshot:
        prop.partnerId === partnerHeritage.id
          ? partnerHeritage.gstin
          : partnerCoastal.gstin,
    });

    await db.insert(payments).values({
      reservationId: res.id,
      idempotencyKey: `seed_pay_${fx.ref}`,
      provider: "SANDBOX",
      providerOrderId: `order_seed_${fx.ref}`,
      providerPaymentId: `pay_seed_${fx.ref}`,
      method: "UPI",
      amountMinor: total,
      currencyCode: "INR",
      status: "SUCCESSFUL",
      signatureVerified: true,
      paidAt: new Date(Date.now() - fx.daysAgoStart * 86_400_000),
    });

    await db.insert(invoices).values({
      invoiceNumber: `INV-2026-${fx.ref.replace("MS-", "")}`,
      reservationId: res.id,
      customerName: res.guestFullName,
      customerEmail: res.guestEmail,
      partnerLegalName:
        prop.partnerId === partnerHeritage.id
          ? partnerHeritage.legalBusinessName
          : partnerCoastal.legalBusinessName,
      taxableAmountMinor: subtotal,
      cgstMinor: Math.floor(taxes / 2),
      sgstMinor: taxes - Math.floor(taxes / 2),
      igstMinor: 0,
      totalMinor: total,
      currencyCode: "INR",
    });

    const avgScore = (fx.clean + fx.loc + fx.fac + fx.staff + fx.val) / 5;
    await db.insert(reviews).values({
      reservationId: res.id,
      propertyId: prop.id,
      customerId: fx.user.customerId!,
      userId: fx.user.user.id,
      cleanlinessRating: fx.clean,
      locationRating: fx.loc,
      facilitiesRating: fx.fac,
      staffRating: fx.staff,
      valueRating: fx.val,
      overallRating: avgScore.toFixed(2),
      title: fx.title,
      comment: fx.comment,
      status: "PUBLISHED",
      isVerifiedStay: true,
    });

    await db
      .update(properties)
      .set({
        avgRating: avgScore.toFixed(2),
        reviewCount: 1,
      })
      .where(eq(properties.id, prop.id));
  }

  // Create 1 settled payout batch for Heritage Partner so financial ledger shows real reconciled history
  const completedHeritageRes = await db
    .select()
    .from(reservations)
    .where(eq(reservations.partnerId, partnerHeritage.id));

  if (completedHeritageRes.length > 0) {
    const gross = completedHeritageRes.reduce((s, r) => s + r.totalPayableMinor, 0);
    const comm = completedHeritageRes.reduce((s, r) => s + r.commissionMinor, 0);
    const net = completedHeritageRes.reduce((s, r) => s + r.netPartnerSettlementMinor, 0);
    const [stl] = await db
      .insert(partnerSettlements)
      .values({
        settlementReference: "STL-2026-DEMO01",
        partnerId: partnerHeritage.id,
        periodStart: addDaysIso(today, -30),
        periodEnd: today,
        grossBookingMinor: gross,
        commissionMinor: comm,
        refundsDeductedMinor: 0,
        netPayableMinor: net,
        status: "PAID",
        payoutBankReference: "UTR-HDFC-202611-88412",
        paidAt: new Date(),
        reconciledBy: adminAcct.user.id,
      })
      .returning();

    await db.insert(settlementItems).values(
      completedHeritageRes.map((r) => ({
        settlementId: stl.id,
        reservationId: r.id,
        grossMinor: r.totalPayableMinor,
        commissionMinor: r.commissionMinor,
        refundMinor: 0,
        netMinor: r.netPartnerSettlementMinor,
      }))
    );
  }

  // Seed 1 sample support ticket for Admin triage demonstration
  const [ticket] = await db
    .insert(supportTickets)
    .values({
      ticketNumber: "TKT-2026-DEMO1",
      userId: customer1Acct.user.id,
      category: "CUSTOMER_BOOKING",
      priority: "LOW",
      status: "OPEN",
      subject: "GSTIN billing addition inquiry for corporate stay",
      description:
        "Hello, can I attach our company GSTIN to future invoices from my profile preferences?",
    })
    .returning();

  await db.insert(supportTicketMessages).values({
    ticketId: ticket.id,
    senderUserId: customer1Acct.user.id,
    senderRole: "CUSTOMER",
    message:
      "Hello, can I attach our company GSTIN to future invoices from my profile preferences?",
  });

  // Update SQL sequence/stats safety
  await db.execute(sql`SELECT 1`);
  console.log("[db:seed] Seed completed successfully.");
}

if (require.main === module) {
  runSeed()
    .then(() => pool.end())
    .catch(async (err) => {
      console.error("[db:seed] Seed error:", err);
      await pool.end().catch(() => {});
      process.exit(1);
    });
}
