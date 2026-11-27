import { and, asc, desc, eq, gte, ilike, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
  db,
  amenities,
  destinations,
  properties,
  propertyAmenities,
  propertyImages,
  propertyLandmarks,
  rateCalendar,
  ratePlans,
  reviewResponses,
  reviews,
  roomAmenities,
  roomImages,
  roomInventory,
  roomTypes,
  userProfiles,
} from "@/server/db";
import { addDaysIso, enumerateStayNights, todayIsoUtc } from "@/lib/utils/dates";
import { haversineDistanceKm } from "@/lib/utils/geo";
import { calculateStayQuote } from "@/server/services/pricing.service";
import { releaseExpiredHolds } from "@/server/services/availability.service";

export interface SearchQueryInput {
  q?: string;
  checkIn?: string;
  checkOut?: string;
  rooms: number;
  adults: number;
  children: number;
  childAges: number[];
  minPrice?: number;
  maxPrice?: number;
  stars: number[];
  propertyTypes: string[];
  minRating?: number;
  amenities: string[];
  freeCancellation?: boolean;
  payAtProperty?: boolean;
  instantConfirmation?: boolean;
  sort: "recommended" | "price_asc" | "price_desc" | "rating_desc" | "reviews_desc" | "distance_asc";
  page: number;
  pageSize: number;
}

export interface SearchPropertyCard {
  id: string;
  slug: string;
  name: string;
  propertyType: string;
  starRating: number | null;
  starClassificationVerified: boolean;
  isVerified: boolean;
  tagline: string;
  city: string;
  state: string;
  areaLocality: string;
  latitude: number;
  longitude: number;
  avgRating: number;
  reviewCount: number;
  payAtPropertyEnabled: boolean;
  instantConfirmation: boolean;
  cancellationPolicyCode: string;
  primaryImageUrl: string;
  primaryImageAlt: string;
  amenityCodes: string[];
  startingNightlyMinor: number;
  totalStaySubtotalMinor: number;
  nightsCount: number;
  availableUnits: number;
  distanceKm: number | null;
  nearestLandmark: string | null;
}

export async function getLocationSuggestions(query: string) {
  const term = query.trim();
  if (!term) {
    const popular = await db
      .select()
      .from(destinations)
      .where(eq(destinations.isPopular, true))
      .orderBy(asc(destinations.name))
      .limit(6);
    return {
      destinations: popular,
      properties: [],
      landmarks: [],
    };
  }

  const pattern = `%${term}%`;
  const [destRows, propRows, landmarkRows] = await Promise.all([
    db
      .select()
      .from(destinations)
      .where(
        or(
          ilike(destinations.name, pattern),
          ilike(destinations.state, pattern),
          ilike(destinations.searchKeywords, pattern)
        )
      )
      .limit(6),
    db
      .select({
        id: properties.id,
        slug: properties.slug,
        name: properties.name,
        city: properties.city,
        areaLocality: properties.areaLocality,
      })
      .from(properties)
      .where(
        and(
          eq(properties.status, "APPROVED"),
          eq(properties.isVerified, true),
          isNull(properties.deletedAt),
          or(
            ilike(properties.name, pattern),
            ilike(properties.city, pattern),
            ilike(properties.areaLocality, pattern),
            ilike(properties.postalCode, pattern)
          )
        )
      )
      .limit(6),
    db
      .select({
        id: propertyLandmarks.id,
        name: propertyLandmarks.name,
        category: propertyLandmarks.category,
        propertyCity: properties.city,
      })
      .from(propertyLandmarks)
      .innerJoin(properties, eq(propertyLandmarks.propertyId, properties.id))
      .where(
        and(
          eq(properties.status, "APPROVED"),
          ilike(propertyLandmarks.name, pattern)
        )
      )
      .limit(5),
  ]);

  return {
    destinations: destRows,
    properties: propRows,
    landmarks: landmarkRows,
  };
}

export async function searchAvailableProperties(input: SearchQueryInput): Promise<{
  items: SearchPropertyCard[];
  totalCount: number;
  page: number;
  pageSize: number;
  checkIn: string;
  checkOut: string;
}> {
  await releaseExpiredHolds();

  const defaultCheckIn = addDaysIso(todayIsoUtc(), 7);
  const checkIn = input.checkIn || defaultCheckIn;
  const checkOut = input.checkOut || addDaysIso(checkIn, 2);
  const nights = enumerateStayNights(checkIn, checkOut);
  const nightsCount = nights.length;

  // 1. Base candidate properties (only APPROVED & VERIFIED & not soft-deleted)
  const qTerm = input.q?.trim();
  const baseWhere = [
    eq(properties.status, "APPROVED"),
    eq(properties.isVerified, true),
    isNull(properties.deletedAt),
  ];

  if (input.stars.length > 0) {
    baseWhere.push(inArray(properties.starRating, input.stars));
  }
  if (input.propertyTypes.length > 0) {
    baseWhere.push(inArray(properties.propertyType, input.propertyTypes));
  }
  if (input.minRating !== undefined && input.minRating > 0) {
    baseWhere.push(gte(properties.avgRating, String(input.minRating)));
  }
  if (input.payAtProperty) {
    baseWhere.push(eq(properties.payAtPropertyEnabled, true));
  }
  if (input.instantConfirmation) {
    baseWhere.push(eq(properties.instantConfirmation, true));
  }
  if (input.freeCancellation) {
    baseWhere.push(
      inArray(properties.cancellationPolicyCode, ["FREE_48H", "FREE_24H", "PARTIAL_7D"])
    );
  }

  let candidateProps = await db
    .select()
    .from(properties)
    .where(and(...baseWhere));

  // Filter by destination/city/area/hotel/landmark/postal query with gentle fuzzy/spelling support
  let referenceCoords: { lat: number; lon: number } | null = null;
  if (qTerm) {
    const qLower = qTerm.toLowerCase();
    const tokens = qLower.split(/[\s,]+/).filter((t) => t.length >= 2);
    const matchingDest = await db
      .select()
      .from(destinations)
      .where(
        or(
          ilike(destinations.name, `%${qTerm}%`),
          ilike(destinations.searchKeywords, `%${qTerm}%`),
          ilike(destinations.state, `%${qTerm}%`)
        )
      )
      .limit(1);

    if (matchingDest[0]) {
      referenceCoords = {
        lat: Number(matchingDest[0].latitude),
        lon: Number(matchingDest[0].longitude),
      };
    }

    const landmarkMatches = await db
      .select({ propertyId: propertyLandmarks.propertyId, name: propertyLandmarks.name })
      .from(propertyLandmarks)
      .where(ilike(propertyLandmarks.name, `%${qTerm}%`));
    const landmarkPropIds = new Set(landmarkMatches.map((l) => l.propertyId));

    candidateProps = candidateProps.filter((p) => {
      if (landmarkPropIds.has(p.id)) return true;
      if (matchingDest[0] && p.destinationId === matchingDest[0].id) return true;
      const haystack = `${p.name} ${p.city} ${p.state} ${p.areaLocality} ${p.postalCode} ${p.addressLine1}`.toLowerCase();
      if (haystack.includes(qLower)) return true;
      return tokens.some((tok) => haystack.includes(tok));
    });
  }

  if (candidateProps.length === 0) {
    return { items: [], totalCount: 0, page: input.page, pageSize: input.pageSize, checkIn, checkOut };
  }

  const propIds = candidateProps.map((p) => p.id);

  // Batch fetch images, amenities, landmarks, room types, rate plans
  const [imgRows, amenRows, lmRows, roomRows, planRows] = await Promise.all([
    db
      .select()
      .from(propertyImages)
      .where(and(inArray(propertyImages.propertyId, propIds), eq(propertyImages.status, "APPROVED")))
      .orderBy(asc(propertyImages.sortOrder)),
    db
      .select()
      .from(propertyAmenities)
      .where(inArray(propertyAmenities.propertyId, propIds)),
    db
      .select()
      .from(propertyLandmarks)
      .where(inArray(propertyLandmarks.propertyId, propIds))
      .orderBy(asc(propertyLandmarks.distanceKm)),
    db
      .select()
      .from(roomTypes)
      .where(
        and(
          inArray(roomTypes.propertyId, propIds),
          eq(roomTypes.isActive, true),
          isNull(roomTypes.deletedAt)
        )
      ),
    db
      .select()
      .from(ratePlans)
      .where(and(inArray(ratePlans.propertyId, propIds), eq(ratePlans.isActive, true))),
  ]);

  const amenMap = new Map<string, string[]>();
  for (const a of amenRows) {
    const arr = amenMap.get(a.propertyId) ?? [];
    arr.push(a.amenityCode);
    amenMap.set(a.propertyId, arr);
  }

  // Filter by required amenities
  if (input.amenities.length > 0) {
    candidateProps = candidateProps.filter((p) => {
      const codes = new Set(amenMap.get(p.id) ?? []);
      return input.amenities.every((reqCode) => codes.has(reqCode));
    });
  }

  const roomIds = roomRows.map((r) => r.id);
  const invRows =
    roomIds.length > 0
      ? await db
          .select()
          .from(roomInventory)
          .where(
            and(
              inArray(roomInventory.roomTypeId, roomIds),
              inArray(roomInventory.stayDate, nights)
            )
          )
      : [];

  const invByRoom = new Map<string, Map<string, typeof invRows[number]>>();
  for (const inv of invRows) {
    if (!invByRoom.has(inv.roomTypeId)) invByRoom.set(inv.roomTypeId, new Map());
    invByRoom.get(inv.roomTypeId)!.set(inv.stayDate, inv);
  }

  const imgByProp = new Map<string, typeof imgRows[number]>();
  for (const img of imgRows) {
    if (!imgByProp.has(img.propertyId) || img.isPrimary) {
      imgByProp.set(img.propertyId, img);
    }
  }

  const lmByProp = new Map<string, typeof lmRows[number]>();
  for (const lm of lmRows) {
    if (!lmByProp.has(lm.propertyId)) lmByProp.set(lm.propertyId, lm);
  }

  const results: SearchPropertyCard[] = [];

  for (const prop of candidateProps) {
    const propRooms = roomRows.filter((r) => r.propertyId === prop.id);
    let bestSubtotalMinor = Number.POSITIVE_INFINITY;
    let bestAvailableUnits = 0;

    for (const room of propRooms) {
      const totalGuests = input.adults + input.children;
      if (input.adults > input.rooms * room.maxAdults) continue;
      if (input.children > input.rooms * room.maxChildren) continue;
      if (totalGuests > input.rooms * room.maxOccupancy) continue;

      const roomInvMap = invByRoom.get(room.id);
      if (!roomInvMap) continue;

      let minAvail = Number.POSITIVE_INFINITY;
      let isOpen = true;
      for (const d of nights) {
        const inv = roomInvMap.get(d);
        if (!inv || inv.isClosed || nightsCount < inv.minStay || nightsCount > inv.maxStay) {
          isOpen = false;
          break;
        }
        const free = inv.totalRooms - inv.bookedRooms - inv.heldRooms;
        if (free < input.rooms) {
          isOpen = false;
          break;
        }
        if (free < minAvail) minAvail = free;
      }
      if (!isOpen) continue;

      const roomPlans = planRows.filter((pl) => pl.roomTypeId === room.id);
      for (const pl of roomPlans) {
        if (input.payAtProperty && !pl.isPayAtProperty) continue;
        if (input.freeCancellation && pl.cancellationPolicyCode === "NON_REFUNDABLE") continue;
        const quote = await calculateStayQuote({
          roomTypeId: room.id,
          ratePlanId: pl.id,
          checkIn,
          checkOut,
          roomsCount: input.rooms,
        });
        if (quote.roomSubtotalMinor < bestSubtotalMinor) {
          bestSubtotalMinor = quote.roomSubtotalMinor;
          bestAvailableUnits = Math.max(bestAvailableUnits, minAvail);
        }
      }
    }

    if (!Number.isFinite(bestSubtotalMinor)) continue;

    const startingNightlyMinor = Math.round(bestSubtotalMinor / (nightsCount * input.rooms));
    if (input.minPrice !== undefined && startingNightlyMinor < input.minPrice * 100) continue;
    if (input.maxPrice !== undefined && startingNightlyMinor > input.maxPrice * 100) continue;

    const primaryImg = imgByProp.get(prop.id);
    const nearestLm = lmByProp.get(prop.id);
    const lat = Number(prop.latitude);
    const lon = Number(prop.longitude);
    const distanceKm = referenceCoords
      ? haversineDistanceKm(referenceCoords.lat, referenceCoords.lon, lat, lon)
      : nearestLm
      ? Number(nearestLm.distanceKm)
      : null;

    results.push({
      id: prop.id,
      slug: prop.slug,
      name: prop.name,
      propertyType: prop.propertyType,
      starRating: prop.starRating,
      starClassificationVerified: prop.starClassificationVerified,
      isVerified: prop.isVerified,
      tagline: prop.tagline,
      city: prop.city,
      state: prop.state,
      areaLocality: prop.areaLocality,
      latitude: lat,
      longitude: lon,
      avgRating: Number(prop.avgRating),
      reviewCount: prop.reviewCount,
      payAtPropertyEnabled: prop.payAtPropertyEnabled,
      instantConfirmation: prop.instantConfirmation,
      cancellationPolicyCode: prop.cancellationPolicyCode,
      primaryImageUrl: primaryImg?.url || "/images/demo/hero-courtyard.jpg",
      primaryImageAlt: primaryImg?.altText || `${prop.name} exterior`,
      amenityCodes: amenMap.get(prop.id) ?? [],
      startingNightlyMinor,
      totalStaySubtotalMinor: bestSubtotalMinor,
      nightsCount,
      availableUnits: bestAvailableUnits,
      distanceKm,
      nearestLandmark: nearestLm ? `${nearestLm.name} (${nearestLm.distanceKm} km)` : null,
    });
  }

  // Sort results
  results.sort((a, b) => {
    switch (input.sort) {
      case "price_asc":
        return a.startingNightlyMinor - b.startingNightlyMinor;
      case "price_desc":
        return b.startingNightlyMinor - a.startingNightlyMinor;
      case "rating_desc":
        return b.avgRating - a.avgRating || b.reviewCount - a.reviewCount;
      case "reviews_desc":
        return b.reviewCount - a.reviewCount || b.avgRating - a.avgRating;
      case "distance_asc":
        return (a.distanceKm ?? 999) - (b.distanceKm ?? 999);
      case "recommended":
      default:
        // Transparent ranking: verified rating * log(reviews+1) weighted against affordability
        const scoreA = a.avgRating * 20 + Math.min(a.reviewCount, 50) * 0.4;
        const scoreB = b.avgRating * 20 + Math.min(b.reviewCount, 50) * 0.4;
        return scoreB - scoreA;
    }
  });

  const totalCount = results.length;
  const startIdx = (input.page - 1) * input.pageSize;
  const paged = results.slice(startIdx, startIdx + input.pageSize);

  return {
    items: paged,
    totalCount,
    page: input.page,
    pageSize: input.pageSize,
    checkIn,
    checkOut,
  };
}

export async function getPropertyDetailBySlug(
  slug: string,
  params?: { checkIn?: string; checkOut?: string; rooms?: number; adults?: number; children?: number }
) {
  await releaseExpiredHolds();

  const [prop] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.slug, slug), isNull(properties.deletedAt)))
    .limit(1);

  if (!prop || prop.status !== "APPROVED" || !prop.isVerified) {
    return null;
  }

  const checkIn = params?.checkIn || addDaysIso(todayIsoUtc(), 7);
  const checkOut = params?.checkOut || addDaysIso(checkIn, 2);
  const roomsReq = params?.rooms ?? 1;
  const adultsReq = params?.adults ?? 2;
  const childrenReq = params?.children ?? 0;
  const nights = enumerateStayNights(checkIn, checkOut);

  const [images, propAmenRows, landmarks, roomsList, plansList, reviewRows] =
    await Promise.all([
      db
        .select()
        .from(propertyImages)
        .where(and(eq(propertyImages.propertyId, prop.id), eq(propertyImages.status, "APPROVED")))
        .orderBy(asc(propertyImages.sortOrder)),
      db
        .select({
          code: amenities.code,
          label: amenities.label,
          category: amenities.category,
          iconName: amenities.iconName,
        })
        .from(propertyAmenities)
        .innerJoin(amenities, eq(propertyAmenities.amenityCode, amenities.code))
        .where(eq(propertyAmenities.propertyId, prop.id)),
      db
        .select()
        .from(propertyLandmarks)
        .where(eq(propertyLandmarks.propertyId, prop.id))
        .orderBy(asc(propertyLandmarks.distanceKm)),
      db
        .select()
        .from(roomTypes)
        .where(
          and(
            eq(roomTypes.propertyId, prop.id),
            eq(roomTypes.isActive, true),
            isNull(roomTypes.deletedAt)
          )
        ),
      db
        .select()
        .from(ratePlans)
        .where(and(eq(ratePlans.propertyId, prop.id), eq(ratePlans.isActive, true))),
      db
        .select({
          id: reviews.id,
          overallRating: reviews.overallRating,
          cleanlinessRating: reviews.cleanlinessRating,
          locationRating: reviews.locationRating,
          facilitiesRating: reviews.facilitiesRating,
          staffRating: reviews.staffRating,
          valueRating: reviews.valueRating,
          title: reviews.title,
          comment: reviews.comment,
          isVerifiedStay: reviews.isVerifiedStay,
          createdAt: reviews.createdAt,
          reviewerName: userProfiles.fullName,
          responseText: reviewResponses.responseText,
          responseCreatedAt: reviewResponses.createdAt,
        })
        .from(reviews)
        .leftJoin(userProfiles, eq(reviews.userId, userProfiles.userId))
        .leftJoin(reviewResponses, eq(reviews.id, reviewResponses.reviewId))
        .where(and(eq(reviews.propertyId, prop.id), eq(reviews.status, "PUBLISHED")))
        .orderBy(desc(reviews.createdAt))
        .limit(30),
    ]);

  const roomIds = roomsList.map((r) => r.id);
  const [roomImgRows, roomAmenRows, invRows] =
    roomIds.length > 0
      ? await Promise.all([
          db
            .select()
            .from(roomImages)
            .where(inArray(roomImages.roomTypeId, roomIds))
            .orderBy(asc(roomImages.sortOrder)),
          db
            .select({
              roomTypeId: roomAmenities.roomTypeId,
              code: amenities.code,
              label: amenities.label,
              iconName: amenities.iconName,
            })
            .from(roomAmenities)
            .innerJoin(amenities, eq(roomAmenities.amenityCode, amenities.code))
            .where(inArray(roomAmenities.roomTypeId, roomIds)),
          db
            .select()
            .from(roomInventory)
            .where(
              and(
                inArray(roomInventory.roomTypeId, roomIds),
                inArray(roomInventory.stayDate, nights)
              )
            ),
        ])
      : [[], [], []];

  const enrichedRooms = await Promise.all(
    roomsList.map(async (room) => {
      const rInv = invRows.filter((i) => i.roomTypeId === room.id);
      const rInvMap = new Map(rInv.map((i) => [i.stayDate, i]));
      let minAvailable = Number.POSITIVE_INFINITY;
      let unavailableReason: string | null = null;

      if (adultsReq > roomsReq * room.maxAdults) {
        unavailableReason = `Max ${room.maxAdults} adults per room`;
      } else if (childrenReq > roomsReq * room.maxChildren) {
        unavailableReason = `Max ${room.maxChildren} children per room`;
      } else if (adultsReq + childrenReq > roomsReq * room.maxOccupancy) {
        unavailableReason = `Max ${room.maxOccupancy} total guests per room`;
      }

      if (!unavailableReason) {
        for (const d of nights) {
          const inv = rInvMap.get(d);
          if (!inv) {
            unavailableReason = "Dates not released";
            minAvailable = 0;
            break;
          }
          if (inv.isClosed) {
            unavailableReason = "Closed on selected dates";
            minAvailable = 0;
            break;
          }
          if (nights.length < inv.minStay || nights.length > inv.maxStay) {
            unavailableReason = `Requires ${inv.minStay}–${inv.maxStay} nights`;
            minAvailable = 0;
            break;
          }
          const free = Math.max(0, inv.totalRooms - inv.bookedRooms - inv.heldRooms);
          if (free < minAvailable) minAvailable = free;
        }
      }

      const availableUnits = Number.isFinite(minAvailable) ? minAvailable : 0;
      const roomPlans = await Promise.all(
        plansList
          .filter((p) => p.roomTypeId === room.id)
          .map(async (plan) => {
            const quote = await calculateStayQuote({
              roomTypeId: room.id,
              ratePlanId: plan.id,
              checkIn,
              checkOut,
              roomsCount: roomsReq,
            });
            return {
              ...plan,
              quote,
            };
          })
      );

      return {
        ...room,
        images: roomImgRows.filter((img) => img.roomTypeId === room.id),
        amenities: roomAmenRows.filter((a) => a.roomTypeId === room.id),
        availableUnits,
        isBookableForQuery: !unavailableReason && availableUnits >= roomsReq,
        unavailableReason,
        ratePlans: roomPlans,
      };
    })
  );

  return {
    property: prop,
    images,
    amenities: propAmenRows,
    landmarks,
    rooms: enrichedRooms,
    reviews: reviewRows,
    query: { checkIn, checkOut, rooms: roomsReq, adults: adultsReq, children: childrenReq },
  };
}
