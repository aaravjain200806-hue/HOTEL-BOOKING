"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar, MapPin, Users, ChevronRight, Tag,
  Clock, AlertCircle, Loader2, CheckCircle2
} from "lucide-react";
import { addDaysIso, todayIsoUtc, nightsBetween } from "@/lib/utils/dates";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils/cn";

type RatePlan = {
  id: string; name: string; priceMinor: number;
  mealPlanCode: string; cancellationPolicyCode: string; availableUnits: number;
};

type RoomType = {
  id: string; name: string; description: string; bedType: string; bedsCount: number;
  maxAdults: number; maxChildren: number; maxOccupancy: number; sizeSqMeters: number | null;
  totalUnits: number; amenityCodes: string[]; mealPlanCode: string; cancellationPolicyCode: string;
  ratePlans: RatePlan[];
};

interface Props {
  propertyId: string;
  roomTypes: RoomType[];
  defaultCheckIn?: string;
  defaultCheckOut?: string;
  defaultRooms?: number;
  defaultAdults?: number;
}

const MEAL_LABELS: Record<string, string> = {
  ROOM_ONLY: "Room Only",
  BREAKFAST_INCLUDED: "Breakfast Included",
  HALF_BOARD: "Half Board (Breakfast + Dinner)",
  FULL_BOARD: "Full Board (All Meals)",
};

const CANCEL_LABELS: Record<string, { label: string; color: string }> = {
  FREE_48H: { label: "Free cancellation up to 48h before check-in", color: "text-forest" },
  FREE_24H: { label: "Free cancellation up to 24h before check-in", color: "text-forest" },
  PARTIAL_7D: { label: "Partial refund if cancelled 7+ days before", color: "text-amber-accent" },
  NON_REFUNDABLE: { label: "Non-refundable", color: "text-danger" },
};

export function RoomSelectionPanel({ propertyId, roomTypes, defaultCheckIn, defaultCheckOut, defaultRooms = 1, defaultAdults = 2 }: Props) {
  const router = useRouter();
  const today = todayIsoUtc();
  const [checkIn, setCheckIn] = useState(defaultCheckIn || addDaysIso(today, 1));
  const [checkOut, setCheckOut] = useState(defaultCheckOut || addDaysIso(today, 2));
  const [roomsCount, setRoomsCount] = useState(defaultRooms);
  const [adults, setAdults] = useState(defaultAdults);
  const [holdLoading, setHoldLoading] = useState<string | null>(null);
  const [error, setError] = useState("");

  let nights = 0;
  try { nights = nightsBetween(checkIn, checkOut); } catch {}

  const handleBook = useCallback(async (roomType: RoomType, ratePlan: RatePlan) => {
    setError("");
    setHoldLoading(ratePlan.id);
    try {
      const idKey = `hold-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const r = await fetch("/api/holds", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-requested-with": "XMLHttpRequest" },
        body: JSON.stringify({
          propertyId,
          roomTypeId: roomType.id,
          ratePlanId: ratePlan.id,
          checkIn,
          checkOut,
          roomsCount,
          adultsCount: adults,
          childrenCount: 0,
          childAges: [],
          idempotencyKey: idKey,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        setError(data.error || "Failed to hold room. Please try again.");
        return;
      }
      router.push(`/checkout?holdId=${data.holdId}`);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setHoldLoading(null);
    }
  }, [propertyId, checkIn, checkOut, roomsCount, adults, router]);

  if (roomTypes.length === 0) {
    return (
      <div className="text-center py-10 bg-ivory rounded border border-border">
        <p className="text-sm text-muted">No rooms available for this property.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Date / occupancy picker */}
      <div className="bg-ivory border border-border rounded-lg p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div>
            <label className="label mb-1 block">Check-in</label>
            <input type="date" className="input-base text-sm" value={checkIn} min={today}
              onChange={(e) => { setCheckIn(e.target.value); if (e.target.value >= checkOut) setCheckOut(addDaysIso(e.target.value, 1)); }} />
          </div>
          <div>
            <label className="label mb-1 block">Check-out</label>
            <input type="date" className="input-base text-sm" value={checkOut} min={addDaysIso(checkIn, 1)}
              onChange={(e) => setCheckOut(e.target.value)} />
          </div>
          <div>
            <label className="label mb-1 block">Rooms</label>
            <select className="input-base text-sm" value={roomsCount} onChange={(e) => setRoomsCount(Number(e.target.value))}>
              {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label className="label mb-1 block">Adults</label>
            <select className="input-base text-sm" value={adults} onChange={(e) => setAdults(Number(e.target.value))}>
              {[1,2,3,4,5,6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
        </div>
        {nights > 0 && (
          <p className="text-xs text-muted mt-2 flex items-center gap-1">
            <Clock size={11} /> {nights} night{nights !== 1 ? "s" : ""} · {roomsCount} room{roomsCount !== 1 ? "s" : ""} · {adults} adult{adults !== 1 ? "s" : ""}
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-danger bg-danger-bg border border-danger/20 rounded p-3">
          <AlertCircle size={15} className="shrink-0" /> {error}
        </div>
      )}

      {/* Room cards */}
      {roomTypes.map((rt) => (
        <div key={rt.id} className="card overflow-hidden">
          <div className="p-4 border-b border-border">
            <div className="flex items-start justify-between gap-3 mb-1">
              <h3 className="font-semibold text-charcoal">{rt.name}</h3>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                <span className="text-xs text-muted bg-ivory border border-border px-2 py-0.5 rounded">{rt.bedType} bed</span>
                <span className="text-xs text-muted bg-ivory border border-border px-2 py-0.5 rounded flex items-center gap-1"><Users size={10} /> Max {rt.maxOccupancy}</span>
                {rt.sizeSqMeters && <span className="text-xs text-muted bg-ivory border border-border px-2 py-0.5 rounded">{rt.sizeSqMeters} m²</span>}
              </div>
            </div>
            <p className="text-xs text-muted leading-relaxed">{rt.description}</p>
          </div>

          {/* Rate plans */}
          <div className="divide-y divide-border">
            {rt.ratePlans.length === 0 ? (
              <div className="p-4 text-sm text-muted text-center">No availability for selected dates.</div>
            ) : (
              rt.ratePlans.map((rp) => {
                const totalMinor = rp.priceMinor * nights * roomsCount;
                const cancel = CANCEL_LABELS[rp.cancellationPolicyCode];
                const isAvailable = rp.availableUnits >= roomsCount;
                return (
                  <div key={rp.id} className={cn("p-4 flex flex-col md:flex-row md:items-center gap-4", !isAvailable && "opacity-60")}>
                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-charcoal">{rp.name}</span>
                        {isAvailable && rp.availableUnits <= 3 && (
                          <span className="text-xs text-danger font-medium">Only {rp.availableUnits} left!</span>
                        )}
                      </div>
                      <p className="text-xs text-muted flex items-center gap-1">
                        <Tag size={10} /> {MEAL_LABELS[rp.mealPlanCode] || rp.mealPlanCode}
                      </p>
                      {cancel && (
                        <p className={`text-xs flex items-center gap-1 ${cancel.color}`}>
                          <CheckCircle2 size={10} /> {cancel.label}
                        </p>
                      )}
                    </div>
                    <div className="shrink-0 flex flex-col items-end gap-2">
                      <div className="text-right">
                        <p className="font-bold text-navy text-lg">
                          {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(rp.priceMinor / 100)}
                        </p>
                        <p className="text-xs text-muted">per night / room</p>
                        {nights > 0 && totalMinor > 0 && (
                          <p className="text-xs text-muted">
                            Total: {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(totalMinor / 100)} + taxes
                          </p>
                        )}
                      </div>
                      <Button
                        variant="forest"
                        size="sm"
                        disabled={!isAvailable || nights <= 0}
                        loading={holdLoading === rp.id}
                        onClick={() => handleBook(rt, rp)}
                        className="flex items-center gap-1"
                      >
                        {isAvailable ? <>Select <ChevronRight size={13} /></> : "Unavailable"}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
