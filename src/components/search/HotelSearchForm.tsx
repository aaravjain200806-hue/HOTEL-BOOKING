"use client";
import { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  MapPin,
  Calendar,
  Users,
  Search,
  ChevronDown,
  Plus,
  Minus,
} from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { todayIsoUtc, addDaysIso, formatDisplayDate } from "@/lib/utils/dates";

interface GuestCounts {
  rooms: number;
  adults: number;
  children: number;
}

interface SearchFormProps {
  className?: string;
  compact?: boolean;
  defaultValues?: Partial<{
    q: string;
    checkIn: string;
    checkOut: string;
    rooms: number;
    adults: number;
    children: number;
  }>;
}

export function HotelSearchForm({ className, compact, defaultValues }: SearchFormProps) {
  const router = useRouter();
  const today = todayIsoUtc();
  const tomorrow = addDaysIso(today, 1);
  const dayAfter = addDaysIso(today, 2);

  const [destination, setDestination] = useState(defaultValues?.q || "");
  const [checkIn, setCheckIn] = useState(defaultValues?.checkIn || tomorrow);
  const [checkOut, setCheckOut] = useState(defaultValues?.checkOut || dayAfter);
  const [guests, setGuests] = useState<GuestCounts>({
    rooms: defaultValues?.rooms || 1,
    adults: defaultValues?.adults || 2,
    children: defaultValues?.children || 0,
  });
  const [guestMenuOpen, setGuestMenuOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestOpen, setSuggestOpen] = useState(false);

  const fetchSuggestions = useCallback(async (q: string) => {
    if (q.length < 2) { setSuggestions([]); return; }
    try {
      const r = await fetch(`/api/search/suggestions?q=${encodeURIComponent(q)}`);
      const data = await r.json();
      setSuggestions(data.suggestions?.map((s: { label: string }) => s.label) || []);
    } catch {}
  }, []);

  const handleSearch = () => {
    if (!destination.trim()) return;
    const params = new URLSearchParams({
      q: destination,
      checkIn,
      checkOut,
      rooms: String(guests.rooms),
      adults: String(guests.adults),
      children: String(guests.children),
    });
    router.push(`/hotels?${params.toString()}`);
  };

  const adjust = (key: keyof GuestCounts, delta: number) => {
    setGuests((prev) => {
      const min = key === "rooms" ? 1 : key === "adults" ? 1 : 0;
      const max = key === "rooms" ? 10 : key === "adults" ? 20 : 12;
      return { ...prev, [key]: Math.min(max, Math.max(min, prev[key] + delta)) };
    });
  };

  const guestSummary = `${guests.adults} adult${guests.adults !== 1 ? "s" : ""}${guests.children ? `, ${guests.children} child${guests.children !== 1 ? "ren" : ""}` : ""}, ${guests.rooms} room${guests.rooms !== 1 ? "s" : ""}`;

  return (
    <div className={cn("bg-white rounded-lg border border-border shadow-elevated", className)}>
      <div className={cn("grid gap-0", compact ? "grid-cols-1 md:grid-cols-4" : "grid-cols-1 md:grid-cols-4")}>
        {/* Destination */}
        <div className="relative border-b md:border-b-0 md:border-r border-border">
          <div className="p-4">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1">
              Destination
            </label>
            <div className="flex items-center gap-2">
              <MapPin size={15} className="text-muted shrink-0" />
              <input
                type="text"
                placeholder="City, hotel, landmark..."
                value={destination}
                onChange={(e) => {
                  setDestination(e.target.value);
                  fetchSuggestions(e.target.value);
                  setSuggestOpen(true);
                }}
                onFocus={() => setSuggestOpen(true)}
                onBlur={() => setTimeout(() => setSuggestOpen(false), 200)}
                className="w-full text-sm text-charcoal placeholder:text-muted outline-none bg-transparent"
              />
            </div>
            {suggestOpen && suggestions.length > 0 && (
              <div className="absolute left-0 top-full mt-1 w-full bg-white border border-border rounded-lg shadow-elevated z-30 py-1 max-h-48 overflow-y-auto">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onMouseDown={() => { setDestination(s); setSuggestOpen(false); setSuggestions([]); }}
                    className="w-full text-left px-4 py-2.5 text-sm text-charcoal hover:bg-ivory flex items-center gap-2"
                  >
                    <MapPin size={13} className="text-muted shrink-0" />
                    {s}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Check-in */}
        <div className="border-b md:border-b-0 md:border-r border-border">
          <div className="p-4">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1">
              Check-in
            </label>
            <div className="flex items-center gap-2">
              <Calendar size={15} className="text-muted shrink-0" />
              <div className="flex-1">
                <input
                  type="date"
                  value={checkIn}
                  min={today}
                  onChange={(e) => {
                    setCheckIn(e.target.value);
                    if (e.target.value >= checkOut) setCheckOut(addDaysIso(e.target.value, 1));
                  }}
                  className="w-full text-sm text-charcoal outline-none bg-transparent"
                />
                <p className="text-xs text-muted mt-0.5">{formatDisplayDate(checkIn)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Check-out */}
        <div className="border-b md:border-b-0 md:border-r border-border">
          <div className="p-4">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider mb-1">
              Check-out
            </label>
            <div className="flex items-center gap-2">
              <Calendar size={15} className="text-muted shrink-0" />
              <div className="flex-1">
                <input
                  type="date"
                  value={checkOut}
                  min={addDaysIso(checkIn, 1)}
                  onChange={(e) => setCheckOut(e.target.value)}
                  className="w-full text-sm text-charcoal outline-none bg-transparent"
                />
                <p className="text-xs text-muted mt-0.5">{formatDisplayDate(checkOut)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Guests + Search */}
        <div className="flex flex-col md:flex-row">
          {/* Guests */}
          <div className="relative flex-1 border-b md:border-b-0 md:border-r border-border">
            <button
              onClick={() => setGuestMenuOpen(!guestMenuOpen)}
              className="w-full text-left p-4 hover:bg-ivory/50 transition-colors rounded-none"
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-1">Guests & Rooms</p>
                  <div className="flex items-center gap-2">
                    <Users size={15} className="text-muted shrink-0" />
                    <p className="text-sm text-charcoal truncate">{guestSummary}</p>
                  </div>
                </div>
                <ChevronDown size={14} className={cn("text-muted transition-transform shrink-0", guestMenuOpen && "rotate-180")} />
              </div>
            </button>
            {guestMenuOpen && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setGuestMenuOpen(false)} />
                <div className="absolute left-0 top-full mt-1 w-72 bg-white border border-border rounded-lg shadow-elevated z-20 p-4">
                  {(["rooms", "adults", "children"] as const).map((key) => (
                    <div key={key} className="flex items-center justify-between py-3 border-b border-border last:border-0">
                      <div>
                        <p className="text-sm font-semibold text-charcoal capitalize">{key}</p>
                        {key === "children" && <p className="text-xs text-muted">Ages 0–17</p>}
                      </div>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => adjust(key, -1)}
                          className="w-8 h-8 rounded border border-border flex items-center justify-center hover:bg-ivory text-charcoal transition-colors disabled:opacity-30"
                          disabled={guests[key] <= (key === "children" ? 0 : 1)}
                        >
                          <Minus size={14} />
                        </button>
                        <span className="text-sm font-semibold text-charcoal w-5 text-center">
                          {guests[key]}
                        </span>
                        <button
                          onClick={() => adjust(key, 1)}
                          className="w-8 h-8 rounded border border-border flex items-center justify-center hover:bg-ivory text-charcoal transition-colors"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Search button */}
          <div className="flex items-center p-3">
            <button
              onClick={handleSearch}
              className="w-full md:w-auto btn-forest flex items-center justify-center gap-2 px-6 py-3 rounded"
            >
              <Search size={16} />
              <span>Search Hotels</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
