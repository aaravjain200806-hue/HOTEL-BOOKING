import { and, asc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import {
  db,
  DbTransaction,
  inventoryHolds,
  platformSettings,
  properties,
  rateCalendar,
  ratePlans,
  roomInventory,
  roomTypes,
} from "@/server/db";
import { PLATFORM_TAX_DEFAULTS } from "@/lib/constants/catalog";
import { enumerateStayNights, nightsBetween } from "@/lib/utils/dates";
import { calculateStayQuote } from "@/server/services/pricing.service";
import { AppError } from "@/server/security/errors";

async function getHoldExpiryMinutes(): Promise<number> {
  const [setting] = await db
    .select()
    .from(platformSettings)
    .where(eq(platformSettings.key, "booking_rules"))
    .limit(1);
  const v = (setting?.valueJson ?? {}) as { holdExpiryMinutes?: number };
  return v.holdExpiryMinutes ?? PLATFORM_TAX_DEFAULTS.holdExpiryMinutes;
}

/**
 * Atomically expires overdue inventory holds inside a transaction (or standalone tx)
 * and releases `held_rooms` back to `room_inventory`.
 */
export async function releaseExpiredHoldsTx(tx: DbTransaction): Promise<number> {
  const now = new Date();
  const expired = await tx.execute<{
    id: string;
    room_type_id: string;
    check_in: string;
    check_out: string;
    rooms_count: number;
  }>(sql`
    SELECT id, room_type_id, check_in::text, check_out::text, rooms_count
    FROM inventory_holds
    WHERE status = 'ACTIVE' AND expires_at <= ${now}
    ORDER BY room_type_id ASC, check_in ASC
    FOR UPDATE SKIP LOCKED
  `);

  if (expired.rows.length === 0) return 0;

  for (const hold of expired.rows) {
    const nights = enumerateStayNights(hold.check_in, hold.check_out);
    if (nights.length > 0) {
      await tx.execute(sql`
        UPDATE room_inventory
        SET held_rooms = GREATEST(0, held_rooms - ${hold.rooms_count}),
            updated_at = NOW()
        WHERE room_type_id = ${hold.room_type_id}
          AND stay_date = ANY(${sql.raw(`ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`)})
      `);
    }
    await tx
      .update(inventoryHolds)
      .set({ status: "EXPIRED", releasedAt: now })
      .where(eq(inventoryHolds.id, hold.id));
  }

  return expired.rows.length;
}

export async function releaseExpiredHolds(): Promise<number> {
  return db.transaction(async (tx) => releaseExpiredHoldsTx(tx));
}

export function validateRoomOccupancy(params: {
  roomsCount: number;
  adultsCount: number;
  childrenCount: number;
  childAges: number[];
  maxAdultsPerRoom: number;
  maxChildrenPerRoom: number;
  maxOccupancyPerRoom: number;
}): { ok: boolean; reason?: string } {
  if (params.childrenCount > 0 && params.childAges.length !== params.childrenCount) {
    return {
      ok: false,
      reason: "Please provide the age for each child guest.",
    };
  }
  const totalGuests = params.adultsCount + params.childrenCount;
  if (params.adultsCount > params.roomsCount * params.maxAdultsPerRoom) {
    return {
      ok: false,
      reason: `Selected room configuration accommodates up to ${params.roomsCount * params.maxAdultsPerRoom} adults.`,
    };
  }
  if (params.childrenCount > params.roomsCount * params.maxChildrenPerRoom) {
    return {
      ok: false,
      reason: `Selected room configuration accommodates up to ${params.roomsCount * params.maxChildrenPerRoom} children.`,
    };
  }
  if (totalGuests > params.roomsCount * params.maxOccupancyPerRoom) {
    return {
      ok: false,
      reason: `Maximum combined occupancy for ${params.roomsCount} room(s) is ${params.roomsCount * params.maxOccupancyPerRoom} guests.`,
    };
  }
  return { ok: true };
}

export interface RoomAvailabilitySnapshot {
  available: boolean;
  availableUnits: number;
  unavailableReason?: string;
}

/**
 * Checks real-time room availability across all nights [checkIn, checkOut),
 * including releasing expired holds first so results reflect live inventory.
 */
export async function checkRoomAvailability(params: {
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  adultsCount: number;
  childrenCount: number;
  childAges: number[];
}): Promise<RoomAvailabilitySnapshot> {
  await releaseExpiredHolds();

  const nights = enumerateStayNights(params.checkIn, params.checkOut);
  const nightsCount = nights.length;

  const [room] = await db
    .select()
    .from(roomTypes)
    .where(and(eq(roomTypes.id, params.roomTypeId), isNull(roomTypes.deletedAt)))
    .limit(1);

  if (!room || !room.isActive) {
    return { available: false, availableUnits: 0, unavailableReason: "Room category inactive" };
  }

  const occ = validateRoomOccupancy({
    roomsCount: params.roomsCount,
    adultsCount: params.adultsCount,
    childrenCount: params.childrenCount,
    childAges: params.childAges,
    maxAdultsPerRoom: room.maxAdults,
    maxChildrenPerRoom: room.maxChildren,
    maxOccupancyPerRoom: room.maxOccupancy,
  });

  if (!occ.ok) {
    return { available: false, availableUnits: 0, unavailableReason: occ.reason };
  }

  const [invRows, calRows] = await Promise.all([
    db
      .select()
      .from(roomInventory)
      .where(
        and(
          eq(roomInventory.roomTypeId, params.roomTypeId),
          inArray(roomInventory.stayDate, nights)
        )
      )
      .orderBy(asc(roomInventory.stayDate)),
    db
      .select()
      .from(rateCalendar)
      .where(
        and(
          eq(rateCalendar.roomTypeId, params.roomTypeId),
          eq(rateCalendar.ratePlanId, params.ratePlanId),
          inArray(rateCalendar.stayDate, nights)
        )
      ),
  ]);

  const invMap = new Map(invRows.map((r) => [r.stayDate, r]));
  const calMap = new Map(calRows.map((c) => [c.stayDate, c]));

  let minRemaining = Number.POSITIVE_INFINITY;

  for (const stayDate of nights) {
    const inv = invMap.get(stayDate);
    const cal = calMap.get(stayDate);
    if (!inv) {
      return {
        available: false,
        availableUnits: 0,
        unavailableReason: `Inventory not released for ${stayDate}`,
      };
    }
    if (inv.isClosed || cal?.isClosed) {
      return {
        available: false,
        availableUnits: 0,
        unavailableReason: `Closed for arrival/stay on ${stayDate}`,
      };
    }
    const minStay = Math.max(inv.minStay, cal?.minStay ?? 1);
    const maxStay = Math.min(inv.maxStay, cal?.maxStay ?? 90);
    if (nightsCount < minStay) {
      return {
        available: false,
        availableUnits: 0,
        unavailableReason: `Minimum stay of ${minStay} nights applies`,
      };
    }
    if (nightsCount > maxStay) {
      return {
        available: false,
        availableUnits: 0,
        unavailableReason: `Maximum stay of ${maxStay} nights applies`,
      };
    }
    const remaining = inv.totalRooms - inv.bookedRooms - inv.heldRooms;
    if (remaining < minRemaining) minRemaining = remaining;
  }

  const finalRemaining = Number.isFinite(minRemaining) ? Math.max(0, minRemaining) : 0;
  if (finalRemaining < params.roomsCount) {
    return {
      available: false,
      availableUnits: finalRemaining,
      unavailableReason:
        finalRemaining === 0
          ? "Sold out for selected dates"
          : `Only ${finalRemaining} room(s) left`,
    };
  }

  return { available: true, availableUnits: finalRemaining };
}

/**
 * Atomically acquires row locks (`FOR UPDATE` in sorted stay_date order),
 * verifies availability, increments `held_rooms`, and creates an expiring InventoryHold.
 */
export async function createAtomicInventoryHold(input: {
  idempotencyKey: string;
  userId?: string | null;
  customerId?: string | null;
  propertyId: string;
  roomTypeId: string;
  ratePlanId: string;
  checkIn: string;
  checkOut: string;
  roomsCount: number;
  adultsCount: number;
  childrenCount: number;
  childAges: number[];
}) {
  const nights = enumerateStayNights(input.checkIn, input.checkOut);
  const nightsCount = nightsBetween(input.checkIn, input.checkOut);
  const holdMinutes = await getHoldExpiryMinutes();

  // Check idempotency before acquiring locks
  const [existing] = await db
    .select()
    .from(inventoryHolds)
    .where(eq(inventoryHolds.idempotencyKey, input.idempotencyKey))
    .limit(1);

  if (existing && existing.status === "ACTIVE" && existing.expiresAt > new Date()) {
    return existing;
  }

  // Verify property is approved & active
  const [prop] = await db
    .select()
    .from(properties)
    .where(and(eq(properties.id, input.propertyId), isNull(properties.deletedAt)))
    .limit(1);

  if (!prop || prop.status !== "APPROVED" || !prop.isVerified) {
    throw new AppError(
      "This property is not currently open for bookings.",
      400,
      "PROPERTY_NOT_BOOKABLE"
    );
  }

  const [room] = await db
    .select()
    .from(roomTypes)
    .where(
      and(
        eq(roomTypes.id, input.roomTypeId),
        eq(roomTypes.propertyId, input.propertyId),
        isNull(roomTypes.deletedAt)
      )
    )
    .limit(1);

  if (!room || !room.isActive) {
    throw new AppError("Selected room category is unavailable.", 404, "ROOM_NOT_FOUND");
  }

  const occ = validateRoomOccupancy({
    roomsCount: input.roomsCount,
    adultsCount: input.adultsCount,
    childrenCount: input.childrenCount,
    childAges: input.childAges,
    maxAdultsPerRoom: room.maxAdults,
    maxChildrenPerRoom: room.maxChildren,
    maxOccupancyPerRoom: room.maxOccupancy,
  });
  if (!occ.ok) {
    throw new AppError(occ.reason || "Occupancy invalid.", 400, "OCCUPANCY_EXCEEDED");
  }

  const [plan] = await db
    .select()
    .from(ratePlans)
    .where(
      and(
        eq(ratePlans.id, input.ratePlanId),
        eq(ratePlans.roomTypeId, input.roomTypeId),
        eq(ratePlans.isActive, true)
      )
    )
    .limit(1);

  if (!plan) {
    throw new AppError("Selected rate plan is unavailable.", 404, "RATE_PLAN_NOT_FOUND");
  }

  const quote = await calculateStayQuote({
    roomTypeId: input.roomTypeId,
    ratePlanId: input.ratePlanId,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    roomsCount: input.roomsCount,
  });

  const dateArraySql = sql.raw(
    `ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`
  );

  return db.transaction(async (tx) => {
    await releaseExpiredHoldsTx(tx);

    // Re-check idempotency inside transaction
    const [txExisting] = await tx
      .select()
      .from(inventoryHolds)
      .where(eq(inventoryHolds.idempotencyKey, input.idempotencyKey))
      .limit(1);
    if (txExisting && txExisting.status === "ACTIVE" && txExisting.expiresAt > new Date()) {
      return txExisting;
    }

    // Lock all inventory rows for this room & date range in deterministic sorted order
    const locked = await tx.execute<{
      id: string;
      stay_date: string;
      total_rooms: number;
      booked_rooms: number;
      held_rooms: number;
      is_closed: boolean;
      min_stay: number;
      max_stay: number;
    }>(sql`
      SELECT id, stay_date::text, total_rooms, booked_rooms, held_rooms, is_closed, min_stay, max_stay
      FROM room_inventory
      WHERE room_type_id = ${input.roomTypeId}
        AND stay_date = ANY(${dateArraySql})
      ORDER BY stay_date ASC
      FOR UPDATE
    `);

    if (locked.rows.length !== nights.length) {
      throw new AppError(
        "Inventory has not been released for one or more selected dates.",
        409,
        "INVENTORY_MISSING"
      );
    }

    const calRows = await tx
      .select()
      .from(rateCalendar)
      .where(
        and(
          eq(rateCalendar.roomTypeId, input.roomTypeId),
          eq(rateCalendar.ratePlanId, input.ratePlanId),
          inArray(rateCalendar.stayDate, nights)
        )
      );
    const calMap = new Map(calRows.map((c) => [c.stayDate, c]));

    for (const row of locked.rows) {
      const cal = calMap.get(row.stay_date);
      if (row.is_closed || cal?.isClosed) {
        throw new AppError(
          `Inventory is closed on ${row.stay_date}.`,
          409,
          "DATE_CLOSED"
        );
      }
      const minStay = Math.max(row.min_stay, cal?.minStay ?? 1);
      const maxStay = Math.min(row.max_stay, cal?.maxStay ?? 90);
      if (nightsCount < minStay || nightsCount > maxStay) {
        throw new AppError(
          `Stay length must be between ${minStay} and ${maxStay} nights.`,
          400,
          "STAY_RESTRICTION"
        );
      }
      const available = row.total_rooms - row.booked_rooms - row.held_rooms;
      if (available < input.roomsCount) {
        throw new AppError(
          `Insufficient room availability on ${row.stay_date}. Only ${Math.max(0, available)} left.`,
          409,
          "INSUFFICIENT_INVENTORY"
        );
      }
    }

    // Increment held_rooms atomically
    await tx.execute(sql`
      UPDATE room_inventory
      SET held_rooms = held_rooms + ${input.roomsCount},
          updated_at = NOW()
      WHERE room_type_id = ${input.roomTypeId}
        AND stay_date = ANY(${dateArraySql})
    `);

    const expiresAt = new Date(Date.now() + holdMinutes * 60_000);
    const [hold] = await tx
      .insert(inventoryHolds)
      .values({
        idempotencyKey: input.idempotencyKey,
        userId: input.userId ?? null,
        customerId: input.customerId ?? null,
        propertyId: input.propertyId,
        roomTypeId: input.roomTypeId,
        ratePlanId: input.ratePlanId,
        checkIn: input.checkIn,
        checkOut: input.checkOut,
        nightsCount,
        roomsCount: input.roomsCount,
        adultsCount: input.adultsCount,
        childrenCount: input.childrenCount,
        childAgesJson: input.childAges,
        nightlyBreakdownJson: quote.nightlyBreakdown,
        quotedSubtotalMinor: quote.roomSubtotalMinor,
        quotedTaxesMinor: quote.taxesMinor,
        quotedChargesMinor: quote.mandatoryChargesMinor,
        quotedTotalMinor: quote.totalBeforeDiscountMinor,
        currencyCode: prop.currencyCode,
        status: "ACTIVE",
        expiresAt,
      })
      .returning();

    return hold;
  });
}

export async function releaseHoldById(holdId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const locked = await tx.execute<{
      id: string;
      room_type_id: string;
      check_in: string;
      check_out: string;
      rooms_count: number;
      status: string;
    }>(sql`
      SELECT id, room_type_id, check_in::text, check_out::text, rooms_count, status
      FROM inventory_holds
      WHERE id = ${holdId}
      FOR UPDATE
    `);

    const hold = locked.rows[0];
    if (!hold || hold.status !== "ACTIVE") return;

    const nights = enumerateStayNights(hold.check_in, hold.check_out);
    if (nights.length > 0) {
      const dateArraySql = sql.raw(
        `ARRAY[${nights.map((d) => `'${d}'::date`).join(",")}]`
      );
      await tx.execute(sql`
        UPDATE room_inventory
        SET held_rooms = GREATEST(0, held_rooms - ${hold.rooms_count}),
            updated_at = NOW()
        WHERE room_type_id = ${hold.room_type_id}
          AND stay_date = ANY(${dateArraySql})
      `);
    }

    await tx
      .update(inventoryHolds)
      .set({ status: "RELEASED", releasedAt: new Date() })
      .where(eq(inventoryHolds.id, holdId));
  });
}
