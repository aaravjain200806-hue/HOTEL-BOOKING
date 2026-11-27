export const PROPERTY_TYPES = [
  { code: "HOTEL", label: "Hotel" },
  { code: "RESORT", label: "Resort" },
  { code: "BOUTIQUE_HOTEL", label: "Boutique Hotel" },
  { code: "HERITAGE_HAVELI", label: "Heritage Haveli" },
  { code: "VILLA", label: "Villa" },
  { code: "SERVICED_APARTMENT", label: "Serviced Apartment" },
  { code: "HOMESTAY", label: "Homestay" },
] as const;

export const BED_TYPES = [
  { code: "KING", label: "1 King Bed" },
  { code: "QUEEN", label: "1 Queen Bed" },
  { code: "TWIN", label: "2 Twin Beds" },
  { code: "DOUBLE_DOUBLE", label: "2 Double Beds" },
  { code: "KING_SOFA", label: "1 King Bed + Sofa Bed" },
  { code: "SUITE_MULTI", label: "Multi-Bedroom Suite" },
] as const;

export const MEAL_PLANS = [
  { code: "ROOM_ONLY", label: "Room Only" },
  { code: "BREAKFAST_INCLUDED", label: "Breakfast Included" },
  { code: "HALF_BOARD", label: "Breakfast & Dinner" },
  { code: "FULL_BOARD", label: "All Meals Included" },
] as const;

export const CANCELLATION_POLICIES = [
  {
    code: "FREE_48H",
    label: "Free cancellation up to 48 hours before check-in",
    description:
      "Full refund if cancelled at least 48 hours prior to local check-in time. Cancellations within 48 hours incur a 1-night stay charge.",
    freeCancelHoursBeforeCheckIn: 48,
    penaltyType: "FIRST_NIGHT",
    penaltyPercent: 0,
  },
  {
    code: "FREE_24H",
    label: "Free cancellation up to 24 hours before check-in",
    description:
      "Full refund if cancelled at least 24 hours prior to local check-in time. Cancellations within 24 hours incur a 50% stay charge.",
    freeCancelHoursBeforeCheckIn: 24,
    penaltyType: "PERCENTAGE",
    penaltyPercent: 50,
  },
  {
    code: "PARTIAL_7D",
    label: "Free cancellation up to 7 days before check-in; 50% thereafter",
    description:
      "Full refund up to 7 days before check-in; 50% refund between 7 days and 48 hours; non-refundable inside 48 hours.",
    freeCancelHoursBeforeCheckIn: 168,
    penaltyType: "PERCENTAGE",
    penaltyPercent: 50,
  },
  {
    code: "NON_REFUNDABLE",
    label: "Non-refundable special rate",
    description:
      "This discounted rate is non-refundable upon confirmation. Modifications are subject to property approval.",
    freeCancelHoursBeforeCheckIn: 0,
    penaltyType: "FULL",
    penaltyPercent: 100,
  },
] as const;

export interface AmenityDefinition {
  code: string;
  label: string;
  category: "CONNECTIVITY" | "WELLNESS" | "DINING" | "CONVENIENCE" | "FAMILY" | "ACCESSIBILITY" | "ROOM";
  iconName: string;
  filterKey?: string;
}

export const CANONICAL_AMENITIES: AmenityDefinition[] = [
  { code: "FREE_WIFI", label: "Free Wi-Fi", category: "CONNECTIVITY", iconName: "Wifi", filterKey: "wifi" },
  { code: "POOL", label: "Swimming Pool", category: "WELLNESS", iconName: "Waves", filterKey: "pool" },
  { code: "PARKING", label: "On-site Parking", category: "CONVENIENCE", iconName: "Car", filterKey: "parking" },
  { code: "RESTAURANT", label: "Restaurant", category: "DINING", iconName: "Utensils", filterKey: "restaurant" },
  { code: "AIR_CONDITIONING", label: "Air Conditioning", category: "ROOM", iconName: "Wind", filterKey: "ac" },
  { code: "BREAKFAST", label: "Breakfast Available", category: "DINING", iconName: "Coffee", filterKey: "breakfast" },
  { code: "AIRPORT_TRANSFER", label: "Airport Transfer", category: "CONVENIENCE", iconName: "Plane", filterKey: "airportTransfer" },
  { code: "PET_FRIENDLY", label: "Pet Friendly", category: "CONVENIENCE", iconName: "PawPrint", filterKey: "petFriendly" },
  { code: "FAMILY_FRIENDLY", label: "Family Friendly", category: "FAMILY", iconName: "Users", filterKey: "familyFriendly" },
  { code: "WHEELCHAIR_ACCESS", label: "Wheelchair Accessible", category: "ACCESSIBILITY", iconName: "Accessibility", filterKey: "accessible" },
  { code: "GYM", label: "Fitness Centre", category: "WELLNESS", iconName: "Dumbbell" },
  { code: "SPA", label: "Spa & Wellness", category: "WELLNESS", iconName: "Sparkles" },
  { code: "ROOM_SERVICE", label: "24-hour Room Service", category: "DINING", iconName: "BellRing" },
  { code: "ELEVATOR", label: "Elevator", category: "ACCESSIBILITY", iconName: "ArrowUpDown" },
  { code: "WORKSPACE", label: "Dedicated Workspace", category: "ROOM", iconName: "Laptop" },
  { code: "BALCONY", label: "Private Balcony", category: "ROOM", iconName: "Sun" },
  { code: "SAFE", label: "In-room Safe", category: "ROOM", iconName: "ShieldCheck" },
  { code: "TEA_COFFEE", label: "Tea & Coffee Maker", category: "ROOM", iconName: "CupSoda" },
];

export const PLATFORM_TAX_DEFAULTS = {
  // Configurable via Admin Settings (not hard-coded legally; Indian accommodation GST tier structure reference)
  lowTierMaxNightlyInrMinor: 100_000, // <= Rs 1,000 -> 0%
  midTierMaxNightlyInrMinor: 750_000, // <= Rs 7,500 -> 12%
  midTierGstBasisPoints: 1200, // 12%
  highTierGstBasisPoints: 1800, // > Rs 7,500 -> 18%
  defaultPlatformFeeBasisPoints: 0,
  defaultPartnerCommissionBasisPoints: 1500, // 15%
  holdExpiryMinutes: 15,
};

export const GRIEVANCE_OFFICER_DEFAULT = {
  name: "Ananya Deshmukh",
  designation: "Grievance & Nodal Compliance Officer",
  email: "grievance@meridianstays.in",
  phone: "+91 80 4120 8900",
  address: "Meridian Travel Technologies Pvt. Ltd., 42 Lavelle Road, Bengaluru 560001, Karnataka, India",
  acknowledgementSlaHours: 48,
  resolutionSlaDays: 30,
};
