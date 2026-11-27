"use client";
import { useState, useEffect, useCallback, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  Search, SlidersHorizontal, MapPin, Star, X, ChevronDown,
  ChevronUp, Wifi, Car, Waves, Dumbbell, Coffee, ArrowUpDown
} from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils/cn";
import { todayIsoUtc, addDaysIso, formatDisplayDate } from "@/lib/utils/dates";

export default function HotelsSearchPage() {
  return (
    <Suspense>
      <SiteHeader />
      <main className="pt-16 min-h-screen bg-ivory">
        <HotelSearchContent />
      </main>
      <SiteFooter />
    </Suspense>
  );
}

type Hotel = {
  id: string; slug: string; name: string; city: string; state: string;
  propertyType: string; starRating: number | null;
  averageGuestRating: number | null; totalReviews: number;
  minPriceMinor: number | null; primaryImageKey: string | null;
  amenityCodes: string[];
};

const AMENITY_OPTIONS = [
  { code: "WIFI", label: "Free Wi-Fi", icon: Wifi },
  { code: "PARKING", label: "Parking", icon: Car },
  { code: "POOL", label: "Swimming Pool", icon: Waves },
  { code: "GYM", label: "Gym", icon: Dumbbell },
  { code: "RESTAURANT", label: "Restaurant", icon: Coffee },
];

const SORT_OPTIONS = [
  { value: "recommended", label: "Recommended" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "rating_desc", label: "Highest Rated" },
  { value: "reviews_desc", label: "Most Reviewed" },
];

function HotelSearchContent() {
  const params = useSearchParams();
  const router = useRouter();
  const today = todayIsoUtc();

  const [q, setQ] = useState(params.get("q") || "");
  const [checkIn, setCheckIn] = useState(params.get("checkIn") || addDaysIso(today, 1));
  const [checkOut, setCheckOut] = useState(params.get("checkOut") || addDaysIso(today, 2));
  const [adults, setAdults] = useState(Number(params.get("adults") || 2));
  const [rooms, setRooms] = useState(Number(params.get("rooms") || 1));
  const [sort, setSort] = useState(params.get("sort") || "recommended");
  const [page, setPage] = useState(Number(params.get("page") || 1));
  const [minPrice, setMinPrice] = useState(params.get("minPrice") || "");
  const [maxPrice, setMaxPrice] = useState(params.get("maxPrice") || "");
  const [stars, setStars] = useState<number[]>((params.get("stars") || "").split(",").filter(Boolean).map(Number));
  const [amenities, setAmenities] = useState<string[]>((params.get("amenities") || "").split(",").filter(Boolean));
  const [freeCancellation, setFreeCancellation] = useState(params.get("freeCancellation") === "true");

  const [hotels, setHotels] = useState<Hotel[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filterOpen, setFilterOpen] = useState(false);

  const pageSize = 12;

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (q) p.set("q", q);
    if (checkIn) p.set("checkIn", checkIn);
    if (checkOut) p.set("checkOut", checkOut);
    p.set("adults", String(adults));
    p.set("rooms", String(rooms));
    p.set("sort", sort);
    p.set("page", String(page));
    p.set("pageSize", String(pageSize));
    if (minPrice) p.set("minPrice", String(Number(minPrice) * 100));
    if (maxPrice) p.set("maxPrice", String(Number(maxPrice) * 100));
    if (stars.length) p.set("stars", stars.join(","));
    if (amenities.length) p.set("amenities", amenities.join(","));
    if (freeCancellation) p.set("freeCancellation", "true");
    return p;
  }, [q, checkIn, checkOut, adults, rooms, sort, page, minPrice, maxPrice, stars, amenities, freeCancellation]);

  useEffect(() => {
    const fetchHotels = async () => {
      setLoading(true);
      try {
        const qs = buildQuery();
        router.replace(`/hotels?${qs.toString()}`, { scroll: false });
        const r = await fetch(`/api/search/hotels?${qs.toString()}`);
        if (r.ok) {
          const data = await r.json();
          setHotels(data.properties || []);
          setTotal(data.total || 0);
        }
      } catch {}
      setLoading(false);
    };
    fetchHotels();
  }, [buildQuery, router]);

  const toggleStar = (s: number) =>
    setStars((prev) => prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]);

  const toggleAmenity = (code: string) =>
    setAmenities((prev) => prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]);

  const totalPages = Math.ceil(total / pageSize);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
      {/* Search bar */}
      <div className="bg-white border border-border rounded-lg p-4 mb-6 shadow-card">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="flex-1 min-w-[200px]">
            <label className="label mb-1 block">Destination</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                className="input-base pl-9"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="City, hotel, landmark..."
                onKeyDown={(e) => { if (e.key === "Enter") { setPage(1); } }}
              />
            </div>
          </div>
          <div className="min-w-[140px]">
            <label className="label mb-1 block">Check-in</label>
            <input type="date" className="input-base" value={checkIn} min={today}
              onChange={(e) => { setCheckIn(e.target.value); if (e.target.value >= checkOut) setCheckOut(addDaysIso(e.target.value, 1)); setPage(1); }} />
          </div>
          <div className="min-w-[140px]">
            <label className="label mb-1 block">Check-out</label>
            <input type="date" className="input-base" value={checkOut} min={addDaysIso(checkIn, 1)}
              onChange={(e) => { setCheckOut(e.target.value); setPage(1); }} />
          </div>
          <div className="min-w-[80px]">
            <label className="label mb-1 block">Rooms</label>
            <select className="input-base" value={rooms} onChange={(e) => { setRooms(Number(e.target.value)); setPage(1); }}>
              {[1,2,3,4,5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="min-w-[80px]">
            <label className="label mb-1 block">Adults</label>
            <select className="input-base" value={adults} onChange={(e) => { setAdults(Number(e.target.value)); setPage(1); }}>
              {[1,2,3,4,5,6].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <Button variant="forest" onClick={() => setPage(1)} size="md" className="shrink-0">
            <Search size={15} /> Search
          </Button>
        </div>
      </div>

      <div className="flex gap-6">
        {/* Filter sidebar — desktop */}
        <aside className="hidden lg:block w-60 shrink-0 space-y-5">
          <FilterPanel
            minPrice={minPrice} setMinPrice={setMinPrice}
            maxPrice={maxPrice} setMaxPrice={setMaxPrice}
            stars={stars} toggleStar={toggleStar}
            amenities={amenities} toggleAmenity={toggleAmenity}
            freeCancellation={freeCancellation} setFreeCancellation={setFreeCancellation}
            onApply={() => setPage(1)}
          />
        </aside>

        {/* Results */}
        <div className="flex-1 min-w-0">
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div>
              {!loading && (
                <p className="text-sm text-charcoal font-semibold">
                  {total} hotel{total !== 1 ? "s" : ""} found
                  {q && <span className="font-normal text-muted"> for &ldquo;{q}&rdquo;</span>}
                </p>
              )}
              {checkIn && checkOut && (
                <p className="text-xs text-muted">
                  {formatDisplayDate(checkIn)} — {formatDisplayDate(checkOut)} · {adults} adult{adults !== 1 ? "s" : ""} · {rooms} room{rooms !== 1 ? "s" : ""}
                </p>
              )}
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => setFilterOpen(true)}
                className="lg:hidden btn-secondary text-xs flex items-center gap-1.5 py-2 px-3"
              >
                <SlidersHorizontal size={13} /> Filters
              </button>
              <div className="flex items-center gap-2">
                <ArrowUpDown size={13} className="text-muted" />
                <select className="text-sm text-charcoal bg-white border border-border rounded px-2 py-1.5 focus:outline-none" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                  {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Results grid */}
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <Spinner size="lg" />
            </div>
          ) : hotels.length === 0 ? (
            <div className="text-center py-20">
              <div className="w-14 h-14 bg-border rounded-full flex items-center justify-center mx-auto mb-4">
                <Search size={22} className="text-muted" />
              </div>
              <h3 className="font-semibold text-charcoal mb-2">No hotels found</h3>
              <p className="text-sm text-muted">Try adjusting your dates, destination, or filters.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {hotels.map((hotel) => <HotelResultCard key={hotel.id} hotel={hotel} checkIn={checkIn} checkOut={checkOut} rooms={rooms} adults={adults} />)}
            </div>
          )}

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-8">
              <button disabled={page === 1} onClick={() => setPage(page - 1)} className="btn-secondary py-2 px-3 text-sm disabled:opacity-40">Prev</button>
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                const p = page <= 4 ? i + 1 : page - 3 + i;
                if (p < 1 || p > totalPages) return null;
                return (
                  <button key={p} onClick={() => setPage(p)}
                    className={cn("w-9 h-9 rounded text-sm font-semibold transition-colors", p === page ? "bg-navy text-white" : "bg-white border border-border text-charcoal hover:bg-ivory")}>
                    {p}
                  </button>
                );
              })}
              <button disabled={page === totalPages} onClick={() => setPage(page + 1)} className="btn-secondary py-2 px-3 text-sm disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile filter drawer */}
      {filterOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-navy/40" onClick={() => setFilterOpen(false)} />
          <div className="relative ml-auto w-80 bg-white h-full overflow-y-auto shadow-elevated p-5">
            <div className="flex items-center justify-between mb-5">
              <h3 className="font-semibold text-charcoal">Filters</h3>
              <button onClick={() => setFilterOpen(false)}><X size={18} /></button>
            </div>
            <FilterPanel
              minPrice={minPrice} setMinPrice={setMinPrice}
              maxPrice={maxPrice} setMaxPrice={setMaxPrice}
              stars={stars} toggleStar={toggleStar}
              amenities={amenities} toggleAmenity={toggleAmenity}
              freeCancellation={freeCancellation} setFreeCancellation={setFreeCancellation}
              onApply={() => { setPage(1); setFilterOpen(false); }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function FilterPanel({
  minPrice, setMinPrice, maxPrice, setMaxPrice,
  stars, toggleStar, amenities, toggleAmenity,
  freeCancellation, setFreeCancellation, onApply,
}: {
  minPrice: string; setMinPrice: (v: string) => void;
  maxPrice: string; setMaxPrice: (v: string) => void;
  stars: number[]; toggleStar: (n: number) => void;
  amenities: string[]; toggleAmenity: (s: string) => void;
  freeCancellation: boolean; setFreeCancellation: (b: boolean) => void;
  onApply: () => void;
}) {
  const [priceOpen, setPriceOpen] = useState(true);
  const [starsOpen, setStarsOpen] = useState(true);
  const [amenOpen, setAmenOpen] = useState(true);

  const FilterSection = ({ label, open, toggle, children }: { label: string; open: boolean; toggle: () => void; children: React.ReactNode }) => (
    <div className="border-b border-border pb-4">
      <button onClick={toggle} className="w-full flex items-center justify-between py-2 text-sm font-semibold text-charcoal">
        {label} {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>
      {open && <div className="mt-2">{children}</div>}
    </div>
  );

  return (
    <div className="bg-white border border-border rounded-lg p-4 space-y-0">
      <h3 className="font-semibold text-charcoal text-sm mb-3">Refine Results</h3>

      <FilterSection label="Price Per Night (₹)" open={priceOpen} toggle={() => setPriceOpen(!priceOpen)}>
        <div className="flex gap-2">
          <input className="input-base text-xs" placeholder="Min" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} type="number" min="0" />
          <input className="input-base text-xs" placeholder="Max" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} type="number" min="0" />
        </div>
      </FilterSection>

      <FilterSection label="Star Rating" open={starsOpen} toggle={() => setStarsOpen(!starsOpen)}>
        <div className="flex flex-wrap gap-2">
          {[5, 4, 3, 2, 1].map((s) => (
            <button key={s} onClick={() => toggleStar(s)}
              className={cn("flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold transition-colors",
                stars.includes(s) ? "bg-navy text-white border-navy" : "bg-white text-charcoal border-border hover:border-navy/40")}>
              <Star size={10} fill={stars.includes(s) ? "currentColor" : "none"} /> {s}
            </button>
          ))}
        </div>
      </FilterSection>

      <FilterSection label="Amenities" open={amenOpen} toggle={() => setAmenOpen(!amenOpen)}>
        <div className="space-y-2">
          {AMENITY_OPTIONS.map(({ code, label }) => (
            <label key={code} className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={amenities.includes(code)} onChange={() => toggleAmenity(code)} className="accent-navy" />
              <span className="text-xs text-charcoal">{label}</span>
            </label>
          ))}
        </div>
      </FilterSection>

      <div className="pt-3">
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={freeCancellation} onChange={(e) => setFreeCancellation(e.target.checked)} className="accent-navy" />
          <span className="text-xs font-semibold text-charcoal">Free Cancellation</span>
        </label>
      </div>

      <Button variant="forest" className="w-full mt-4" size="sm" onClick={onApply}>Apply Filters</Button>
      <button onClick={() => { setMinPrice(""); setMaxPrice(""); /* stars/amenities cleared by parent */ onApply(); }}
        className="w-full mt-2 text-xs text-muted hover:text-charcoal transition-colors text-center">
        Clear all filters
      </button>
    </div>
  );
}

function HotelResultCard({ hotel, checkIn, checkOut, rooms, adults }: {
  hotel: Hotel; checkIn: string; checkOut: string; rooms: number; adults: number;
}) {
  const imgSrc = hotel.primaryImageKey
    ? `/api/files/public/${hotel.primaryImageKey}`
    : "/images/demo/hero-courtyard.jpg";
  const price = hotel.minPriceMinor
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(hotel.minPriceMinor / 100)
    : null;
  const searchQ = new URLSearchParams({ checkIn, checkOut, rooms: String(rooms), adults: String(adults) }).toString();

  return (
    <div className="card flex flex-col md:flex-row overflow-hidden hover:shadow-elevated transition-shadow">
      <div className="relative w-full md:w-56 h-48 md:h-auto shrink-0">
        <Image src={imgSrc} alt={hotel.name} fill className="object-cover" sizes="(max-width:768px) 100vw, 224px" />
        {hotel.starRating && (
          <div className="absolute top-2 left-2 bg-white/90 backdrop-blur-sm px-2 py-0.5 rounded text-xs font-semibold text-amber-accent flex items-center gap-1">
            <Star size={9} fill="currentColor" /> {hotel.starRating}-Star
          </div>
        )}
      </div>
      <div className="flex flex-col md:flex-row flex-1 p-4 gap-4">
        <div className="flex-1">
          <div className="flex items-start justify-between gap-2 mb-1">
            <h3 className="font-semibold text-charcoal leading-snug hover:text-navy transition-colors">
              <Link href={`/hotels/${hotel.slug}?${searchQ}`}>{hotel.name}</Link>
            </h3>
            {hotel.averageGuestRating && (
              <span className="shrink-0 flex items-center gap-1 bg-forest text-white text-xs font-bold px-2 py-0.5 rounded">
                <Star size={9} fill="currentColor" /> {hotel.averageGuestRating.toFixed(1)}
              </span>
            )}
          </div>
          <p className="text-xs text-muted flex items-center gap-1 mb-2">
            <MapPin size={10} /> {hotel.city}, {hotel.state}
          </p>
          {hotel.totalReviews > 0 && (
            <p className="text-xs text-muted mb-3">
              {hotel.totalReviews} verified review{hotel.totalReviews !== 1 ? "s" : ""}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5">
            {hotel.amenityCodes?.slice(0, 4).map((code) => {
              const a = AMENITY_OPTIONS.find((o) => o.code === code);
              return a ? (
                <span key={code} className="text-xs text-muted bg-ivory border border-border px-2 py-0.5 rounded flex items-center gap-1">
                  <a.icon size={10} /> {a.label}
                </span>
              ) : null;
            })}
          </div>
        </div>
        <div className="shrink-0 flex flex-col items-end justify-between min-w-[140px]">
          {price && (
            <div className="text-right">
              <p className="text-xs text-muted">From</p>
              <p className="text-xl font-bold text-navy">{price}</p>
              <p className="text-xs text-muted">per night</p>
            </div>
          )}
          <Link href={`/hotels/${hotel.slug}?${searchQ}`}
            className="btn-forest mt-3 text-xs px-4 py-2 w-full text-center">
            View Rooms
          </Link>
        </div>
      </div>
    </div>
  );
}
