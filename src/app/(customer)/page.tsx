import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  MapPin,
  Star,
  Shield,
  Clock,
  Headphones,
  Award,
  ArrowRight,
  TrendingUp,
} from "lucide-react";
import { HotelSearchForm } from "@/components/search/HotelSearchForm";

export const metadata: Metadata = {
  title: "Meridian Stays — Discover & Book Your Perfect Hotel",
};

const DESTINATIONS = [
  { name: "Jaipur", state: "Rajasthan", image: "/images/demo/jaipur-haveli.jpg", slug: "jaipur" },
  { name: "Udaipur", state: "Rajasthan", image: "/images/demo/udaipur-lake.jpg", slug: "udaipur" },
  { name: "Goa", state: "Goa", image: "/images/demo/goa-beach-resort.jpg", slug: "goa" },
  { name: "Coorg", state: "Karnataka", image: "/images/demo/coorg-estate.jpg", slug: "coorg" },
  { name: "Mumbai", state: "Maharashtra", image: "/images/demo/mumbai-hotel.jpg", slug: "mumbai" },
  { name: "Rishikesh", state: "Uttarakhand", image: "/images/demo/rishikesh-sanctuary.jpg", slug: "rishikesh" },
];

const WHY_BOOK = [
  {
    icon: Shield,
    title: "Verified Properties",
    desc: "Every hotel on Meridian Stays is physically verified by our operations team before listing.",
  },
  {
    icon: Award,
    title: "Genuine Reviews",
    desc: "Only guests with completed, verified stays can publish a review. No fake ratings.",
  },
  {
    icon: Clock,
    title: "Instant Confirmation",
    desc: "Real-time availability engine with atomic inventory locking. No double bookings.",
  },
  {
    icon: Headphones,
    title: "24/7 Support",
    desc: "Round-the-clock assistance for any booking issue, pre or post stay.",
  },
];

export default function HomePage() {
  return (
    <>
      {/* ── HERO ─────────────────────────────────────────────────── */}
      <section className="relative min-h-[85vh] flex items-center overflow-hidden">
        <Image
          src="/images/demo/hero-courtyard.jpg"
          alt="Luxury hotel courtyard"
          fill
          priority
          className="object-cover"
          sizes="100vw"
        />
        {/* Gradient overlay */}
        <div className="absolute inset-0 bg-gradient-to-b from-navy/70 via-navy/50 to-navy/80" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 py-20 w-full">
          <div className="max-w-3xl mb-10">
            <p className="text-xs font-semibold text-white/60 uppercase tracking-widest mb-4">
              Curated Stays Across India
            </p>
            <h1 className="font-serif text-5xl md:text-6xl lg:text-7xl text-white leading-tight mb-5">
              Find Your <br className="hidden md:block" />
              <em className="not-italic text-forest-100">Perfect Stay.</em>
            </h1>
            <p className="text-lg text-white/70 max-w-xl leading-relaxed">
              Discover amazing places, compare stays and book your next experience with confidence — genuine prices, real reviews, no surprises.
            </p>
          </div>

          <HotelSearchForm className="max-w-5xl" />

          <div className="mt-6 flex flex-wrap gap-5 text-sm text-white/50">
            <span className="flex items-center gap-1.5">
              <Shield size={13} className="text-forest-100" /> SSL Secured
            </span>
            <span className="flex items-center gap-1.5">
              <Award size={13} className="text-forest-100" /> Verified Hotels
            </span>
            <span className="flex items-center gap-1.5">
              <Clock size={13} className="text-forest-100" /> Instant Confirmation
            </span>
            <span className="flex items-center gap-1.5">
              <TrendingUp size={13} className="text-forest-100" /> Best Rate Guarantee
            </span>
          </div>
        </div>
      </section>

      {/* ── POPULAR DESTINATIONS ─────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="flex items-end justify-between mb-8">
          <div>
            <p className="label mb-2">Explore India</p>
            <h2 className="section-title">Popular Destinations</h2>
          </div>
          <Link href="/destinations" className="hidden md:flex items-center gap-1 text-sm font-semibold text-forest hover:text-forest-700 transition-colors">
            View all <ArrowRight size={15} />
          </Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {DESTINATIONS.map((dest) => (
            <Link
              key={dest.slug}
              href={`/hotels?q=${dest.name}`}
              className="group relative aspect-[3/4] rounded-lg overflow-hidden block"
            >
              <Image
                src={dest.image}
                alt={dest.name}
                fill
                className="object-cover group-hover:scale-105 transition-transform duration-500"
                sizes="(max-width:768px) 50vw, (max-width:1200px) 33vw, 17vw"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-navy/80 to-transparent" />
              <div className="absolute bottom-0 p-3">
                <p className="font-semibold text-white text-sm leading-tight">{dest.name}</p>
                <p className="text-xs text-white/70 flex items-center gap-1 mt-0.5">
                  <MapPin size={10} /> {dest.state}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ── FEATURED HOTELS ──────────────────────────────────────── */}
      <section className="bg-white py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex items-end justify-between mb-8">
            <div>
              <p className="label mb-2">Handpicked for You</p>
              <h2 className="section-title">Recommended Hotels</h2>
            </div>
            <Link href="/hotels?sort=recommended" className="hidden md:flex items-center gap-1 text-sm font-semibold text-forest hover:text-forest-700 transition-colors">
              See all <ArrowRight size={15} />
            </Link>
          </div>
          <FeaturedHotelsGrid />
        </div>
      </section>

      {/* ── LUXURY STAYS ─────────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="mb-8">
          <p className="label mb-2">Exclusive Collection</p>
          <h2 className="section-title">Luxury Stays</h2>
          <p className="text-muted text-sm mt-2">Meticulously selected heritage havelis, palace hotels, and five-star resorts.</p>
        </div>
        <LuxuryStaysGrid />
      </section>

      {/* ── WHY BOOK WITH US ─────────────────────────────────────── */}
      <section className="bg-navy py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-12">
            <p className="text-xs font-semibold text-white/40 uppercase tracking-widest mb-3">
              Why Meridian Stays
            </p>
            <h2 className="font-serif text-3xl md:text-4xl text-white">
              Built on Trust, Designed for Travellers
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {WHY_BOOK.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="bg-white/5 rounded-lg p-6 border border-white/10">
                <div className="w-10 h-10 bg-forest/20 rounded flex items-center justify-center mb-4">
                  <Icon size={20} className="text-forest-100" />
                </div>
                <h3 className="font-semibold text-white mb-2">{title}</h3>
                <p className="text-sm text-white/50 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── SUITE SPOTLIGHT ──────────────────────────────────────── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="relative aspect-[4/3] rounded-lg overflow-hidden">
            <Image
              src="/images/demo/suite-interior.jpg"
              alt="Luxury suite interior"
              fill
              className="object-cover"
              sizes="(max-width:768px) 100vw, 50vw"
            />
          </div>
          <div className="md:pl-8">
            <p className="label mb-3">Premium Rooms</p>
            <h2 className="section-title mb-4">
              Rooms Designed <br /> for Comfort
            </h2>
            <p className="text-muted text-sm leading-relaxed mb-6">
              From cosy deluxe rooms to expansive presidential suites — browse rooms with detailed photography, amenity lists, and accurate occupancy information before you book.
            </p>
            <div className="grid grid-cols-2 gap-3 mb-7">
              {[
                { label: "Bed configuration", value: "Clearly shown" },
                { label: "Room size", value: "Accurate sqm" },
                { label: "Meal plans", value: "All options" },
                { label: "Cancellation", value: "Policy upfront" },
              ].map(({ label, value }) => (
                <div key={label} className="p-3 bg-ivory rounded border border-border">
                  <p className="text-xs text-muted">{label}</p>
                  <p className="text-sm font-semibold text-charcoal mt-0.5">{value}</p>
                </div>
              ))}
            </div>
            <Link href="/hotels" className="btn-primary inline-flex">
              Browse Rooms <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </section>

      {/* ── PARTNER CTA ──────────────────────────────────────────── */}
      <section className="bg-forest py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-8">
          <div className="text-white max-w-xl">
            <h2 className="font-serif text-3xl mb-3">Own a Hotel or Property?</h2>
            <p className="text-white/70 leading-relaxed">
              Join Meridian Stays as a verified partner. List your property, manage reservations, and reach travellers across India — with transparent commission and prompt settlements.
            </p>
          </div>
          <Link
            href="/partner/onboard"
            className="shrink-0 inline-flex items-center gap-2 px-7 py-3 bg-white text-forest font-semibold rounded hover:bg-ivory transition-colors text-sm"
          >
            List Your Property <ArrowRight size={15} />
          </Link>
        </div>
      </section>
    </>
  );
}

/* ── Server Components: live data fetching ────────────────────────────── */

async function FeaturedHotelsGrid() {
  let hotels: Array<{
    id: string;
    slug: string;
    name: string;
    city: string;
    state: string;
    starRating: number | null;
    averageGuestRating: number | null;
    totalReviews: number;
    minPriceMinor: number | null;
    primaryImageKey: string | null;
  }> = [];

  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const r = await fetch(
      `${baseUrl}/api/search/hotels?page=1&pageSize=6&sort=recommended`,
      { next: { revalidate: 300 } }
    );
    if (r.ok) {
      const data = await r.json();
      hotels = data.properties || [];
    }
  } catch {}

  if (hotels.length === 0) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {[...Array(6)].map((_, i) => (
          <HotelCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {hotels.map((hotel) => (
        <HotelCard key={hotel.id} hotel={hotel} />
      ))}
    </div>
  );
}

async function LuxuryStaysGrid() {
  let hotels: Array<{
    id: string;
    slug: string;
    name: string;
    city: string;
    state: string;
    starRating: number | null;
    averageGuestRating: number | null;
    totalReviews: number;
    minPriceMinor: number | null;
    primaryImageKey: string | null;
  }> = [];

  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const r = await fetch(
      `${baseUrl}/api/search/hotels?propertyTypes=HERITAGE_HAVELI,BOUTIQUE_HOTEL&stars=4,5&pageSize=4&sort=rating_desc`,
      { next: { revalidate: 300 } }
    );
    if (r.ok) {
      const data = await r.json();
      hotels = data.properties || [];
    }
  } catch {}

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {hotels.slice(0, 4).map((hotel) => (
        <HotelCard key={hotel.id} hotel={hotel} horizontal />
      ))}
      {hotels.length === 0 && [...Array(4)].map((_, i) => <HotelCardSkeleton key={i} />)}
    </div>
  );
}

function HotelCard({
  hotel,
  horizontal,
}: {
  hotel: {
    slug: string;
    name: string;
    city: string;
    state: string;
    starRating: number | null;
    averageGuestRating: number | null;
    totalReviews: number;
    minPriceMinor: number | null;
    primaryImageKey: string | null;
  };
  horizontal?: boolean;
}) {
  const imgSrc = hotel.primaryImageKey
    ? `/api/files/public/${hotel.primaryImageKey}`
    : "/images/demo/hero-courtyard.jpg";

  const price = hotel.minPriceMinor
    ? new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(
        hotel.minPriceMinor / 100
      )
    : null;

  return (
    <Link
      href={`/hotels/${hotel.slug}`}
      className={`card group overflow-hidden block hover:shadow-elevated transition-shadow duration-200 ${
        horizontal ? "flex gap-0" : ""
      }`}
    >
      <div className={`relative overflow-hidden ${horizontal ? "w-44 shrink-0" : "aspect-[16/10]"}`}>
        <Image
          src={imgSrc}
          alt={hotel.name}
          fill
          className="object-cover group-hover:scale-105 transition-transform duration-500"
          sizes="(max-width:768px) 100vw, (max-width:1200px) 50vw, 33vw"
        />
        {hotel.starRating && (
          <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm px-2 py-0.5 rounded text-xs font-semibold text-amber-accent flex items-center gap-1">
            <Star size={10} fill="currentColor" />
            {hotel.starRating}-Star
          </div>
        )}
      </div>
      <div className="p-4 flex-1">
        <div className="flex items-start justify-between gap-2 mb-1">
          <h3 className="font-semibold text-charcoal text-sm leading-snug line-clamp-2 group-hover:text-navy transition-colors">
            {hotel.name}
          </h3>
          {hotel.averageGuestRating && (
            <div className="shrink-0 flex items-center gap-1 bg-forest text-white text-xs font-bold px-1.5 py-0.5 rounded">
              <Star size={9} fill="currentColor" />
              {hotel.averageGuestRating.toFixed(1)}
            </div>
          )}
        </div>
        <p className="text-xs text-muted flex items-center gap-1 mb-3">
          <MapPin size={11} /> {hotel.city}, {hotel.state}
        </p>
        {hotel.averageGuestRating && hotel.totalReviews > 0 && (
          <p className="text-xs text-muted mb-3">
            {hotel.totalReviews} verified review{hotel.totalReviews !== 1 ? "s" : ""}
          </p>
        )}
        {price && (
          <div className="flex items-baseline gap-1">
            <span className="text-xs text-muted">From</span>
            <span className="font-bold text-navy text-sm">{price}</span>
            <span className="text-xs text-muted">/ night</span>
          </div>
        )}
      </div>
    </Link>
  );
}

function HotelCardSkeleton() {
  return (
    <div className="card overflow-hidden animate-pulse">
      <div className="aspect-[16/10] bg-border" />
      <div className="p-4 space-y-2">
        <div className="h-4 bg-border rounded w-3/4" />
        <div className="h-3 bg-border rounded w-1/2" />
        <div className="h-4 bg-border rounded w-1/3 mt-3" />
      </div>
    </div>
  );
}
