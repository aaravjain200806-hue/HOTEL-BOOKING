import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  MapPin, Star, Wifi, Car, Waves, Dumbbell, Coffee,
  Clock, ShieldCheck, Phone, Mail, ArrowLeft, Users,
  Bed, Maximize2, CheckCircle2, AlertCircle
} from "lucide-react";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { RoomSelectionPanel } from "@/components/hotel/RoomSelectionPanel";
import { ReviewsSection } from "@/components/hotel/ReviewsSection";

type PropertyData = {
  property: {
    id: string; slug: string; name: string; tagline: string; description: string;
    propertyType: string; starRating: number | null; city: string; state: string;
    addressLine1: string; areaLocality: string; postalCode: string;
    latitude: number; longitude: number; contactEmail: string | null; contactPhone: string | null;
    checkInTime: string; checkOutTime: string; cancellationPolicyCode: string;
    childPolicy: string; petPolicy: string; smokingPolicy: string;
    idRequirementPolicy: string; amenityCodes: string[];
    averageGuestRating: number | null; totalReviews: number;
    imageKeys: string[]; isVerified: boolean;
  };
  roomTypes: Array<{
    id: string; name: string; description: string; bedType: string; bedsCount: number;
    maxAdults: number; maxChildren: number; maxOccupancy: number; sizeSqMeters: number | null;
    totalUnits: number; amenityCodes: string[]; mealPlanCode: string; cancellationPolicyCode: string;
    ratePlans: Array<{ id: string; name: string; priceMinor: number; mealPlanCode: string; cancellationPolicyCode: string; availableUnits: number; }>;
    imageKeys: string[];
  }>;
  reviews: Array<{
    id: string; cleanlinessRating: number; locationRating: number; facilitiesRating: number;
    staffRating: number; valueRating: number; overallRating: number;
    title: string; comment: string; reviewerName: string; stayDate: string; createdAt: string;
  }>;
};

const AMENITY_MAP: Record<string, { label: string; icon: React.ComponentType<{ size?: number; className?: string }> }> = {
  WIFI: { label: "Free Wi-Fi", icon: Wifi },
  PARKING: { label: "Parking", icon: Car },
  POOL: { label: "Swimming Pool", icon: Waves },
  GYM: { label: "Gym & Fitness", icon: Dumbbell },
  RESTAURANT: { label: "Restaurant", icon: Coffee },
};

const MEAL_PLAN_LABELS: Record<string, string> = {
  ROOM_ONLY: "Room Only",
  BREAKFAST_INCLUDED: "Breakfast Included",
  HALF_BOARD: "Half Board",
  FULL_BOARD: "Full Board",
};

const CANCELLATION_LABELS: Record<string, { label: string; color: string }> = {
  FREE_48H: { label: "Free cancellation (48h before)", color: "text-forest" },
  FREE_24H: { label: "Free cancellation (24h before)", color: "text-forest" },
  PARTIAL_7D: { label: "Partial refund if cancelled 7+ days before", color: "text-amber-accent" },
  NON_REFUNDABLE: { label: "Non-refundable", color: "text-danger" },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const r = await fetch(`${baseUrl}/api/hotels/${slug}`, { next: { revalidate: 60 } });
    if (r.ok) {
      const data: PropertyData = await r.json();
      return { title: `${data.property.name} — ${data.property.city}`, description: data.property.description.slice(0, 160) };
    }
  } catch {}
  return { title: "Hotel Details" };
}

export default async function HotelDetailPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ checkIn?: string; checkOut?: string; rooms?: string; adults?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  let data: PropertyData | null = null;
  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || "http://localhost:3000";
    const r = await fetch(`${baseUrl}/api/hotels/${slug}`, { next: { revalidate: 60 } });
    if (r.ok) data = await r.json();
  } catch {}

  if (!data) notFound();

  const { property, roomTypes, reviews } = data;
  const heroImage = property.imageKeys[0]
    ? `/api/files/public/${property.imageKeys[0]}`
    : "/images/demo/hero-courtyard.jpg";
  const cancel = CANCELLATION_LABELS[property.cancellationPolicyCode];

  return (
    <>
      <SiteHeader />
      <main className="pt-16 min-h-screen">
        {/* Hero gallery */}
        <div className="relative h-72 md:h-96 lg:h-[480px] bg-charcoal">
          <Image src={heroImage} alt={property.name} fill className="object-cover opacity-90" sizes="100vw" priority />
          <div className="absolute inset-0 bg-gradient-to-t from-navy/60 to-transparent" />
          <div className="absolute bottom-6 left-6 right-6">
            <div className="max-w-7xl mx-auto flex items-end justify-between gap-4">
              <div>
                {property.isVerified && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-white/80 bg-white/15 backdrop-blur-sm px-2 py-1 rounded mb-2">
                    <ShieldCheck size={12} className="text-forest-100" /> Verified Property
                  </span>
                )}
                <h1 className="font-serif text-3xl md:text-4xl text-white">{property.name}</h1>
                <p className="text-white/70 text-sm mt-1 flex items-center gap-1.5">
                  <MapPin size={13} /> {property.addressLine1}, {property.areaLocality}, {property.city}, {property.state}
                </p>
              </div>
              <div className="shrink-0 flex flex-col items-end gap-2">
                {property.averageGuestRating && (
                  <div className="bg-forest text-white px-3 py-1.5 rounded flex items-center gap-2 font-bold">
                    <Star size={14} fill="currentColor" />
                    <span>{property.averageGuestRating.toFixed(1)}</span>
                    <span className="text-xs font-normal">/ 5</span>
                  </div>
                )}
                {property.totalReviews > 0 && (
                  <p className="text-xs text-white/60">{property.totalReviews} verified review{property.totalReviews !== 1 ? "s" : ""}</p>
                )}
              </div>
            </div>
          </div>
          {/* Back link */}
          <Link href="/hotels" className="absolute top-6 left-6 inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white bg-white/10 backdrop-blur-sm px-3 py-1.5 rounded transition-colors">
            <ArrowLeft size={14} /> Back to results
          </Link>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Main content */}
            <div className="lg:col-span-2 space-y-8">
              {/* About */}
              <section>
                <h2 className="font-serif text-xl text-navy mb-3">About {property.name}</h2>
                <p className="text-sm text-muted leading-relaxed mb-2 italic">{property.tagline}</p>
                <p className="text-sm text-charcoal leading-relaxed">{property.description}</p>
              </section>

              {/* Amenities */}
              {property.amenityCodes.length > 0 && (
                <section>
                  <h2 className="font-serif text-xl text-navy mb-4">Facilities & Amenities</h2>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {property.amenityCodes.map((code) => {
                      const a = AMENITY_MAP[code];
                      if (!a) return <div key={code} className="flex items-center gap-2 text-sm text-charcoal p-2 bg-ivory rounded border border-border"><CheckCircle2 size={14} className="text-forest" />{code}</div>;
                      return (
                        <div key={code} className="flex items-center gap-2 text-sm text-charcoal p-3 bg-ivory rounded border border-border">
                          <a.icon size={14} className="text-forest shrink-0" />
                          {a.label}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Photo gallery (remaining images) */}
              {property.imageKeys.length > 1 && (
                <section>
                  <h2 className="font-serif text-xl text-navy mb-4">Photo Gallery</h2>
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                    {property.imageKeys.slice(1, 7).map((key, i) => (
                      <div key={key} className="relative aspect-[4/3] rounded overflow-hidden">
                        <Image src={`/api/files/public/${key}`} alt={`${property.name} photo ${i + 2}`} fill className="object-cover hover:scale-105 transition-transform duration-300" sizes="(max-width:768px) 50vw, 33vw" />
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Room types — client component */}
              <section id="rooms">
                <h2 className="font-serif text-xl text-navy mb-4">Available Rooms</h2>
                <RoomSelectionPanel
                  propertyId={property.id}
                  roomTypes={roomTypes}
                  defaultCheckIn={sp.checkIn}
                  defaultCheckOut={sp.checkOut}
                  defaultRooms={sp.rooms ? Number(sp.rooms) : 1}
                  defaultAdults={sp.adults ? Number(sp.adults) : 2}
                />
              </section>

              {/* Reviews */}
              <ReviewsSection reviews={reviews} propertyId={property.id} />

              {/* Policies */}
              <section>
                <h2 className="font-serif text-xl text-navy mb-4">Hotel Policies</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <PolicyItem icon={Clock} label="Check-in" value={property.checkInTime} />
                  <PolicyItem icon={Clock} label="Check-out" value={property.checkOutTime} />
                  <div className="p-3 bg-ivory rounded border border-border">
                    <p className="label mb-1">Cancellation</p>
                    <p className={`text-sm font-medium ${cancel?.color || "text-charcoal"}`}>{cancel?.label || property.cancellationPolicyCode}</p>
                  </div>
                  <PolicyItem icon={Users} label="Child Policy" value={property.childPolicy} />
                  <PolicyItem icon={AlertCircle} label="Smoking Policy" value={property.smokingPolicy} />
                  <PolicyItem icon={ShieldCheck} label="ID Requirements" value={property.idRequirementPolicy} />
                </div>
              </section>
            </div>

            {/* Sidebar */}
            <aside className="lg:col-span-1 space-y-5">
              {/* Contact */}
              {(property.contactPhone || property.contactEmail) && (
                <div className="card p-5">
                  <h3 className="font-semibold text-charcoal mb-3">Contact Property</h3>
                  {property.contactPhone && (
                    <a href={`tel:${property.contactPhone}`} className="flex items-center gap-2 text-sm text-charcoal hover:text-navy mb-2 transition-colors">
                      <Phone size={14} className="text-muted" /> {property.contactPhone}
                    </a>
                  )}
                  {property.contactEmail && (
                    <a href={`mailto:${property.contactEmail}`} className="flex items-center gap-2 text-sm text-charcoal hover:text-navy transition-colors">
                      <Mail size={14} className="text-muted" /> {property.contactEmail}
                    </a>
                  )}
                </div>
              )}

              {/* Map placeholder */}
              <div className="card p-5">
                <h3 className="font-semibold text-charcoal mb-3 flex items-center gap-2">
                  <MapPin size={14} className="text-forest" /> Location
                </h3>
                <p className="text-sm text-muted mb-2">{property.addressLine1}</p>
                <p className="text-sm text-muted">{property.areaLocality}, {property.city} — {property.postalCode}</p>
                <div className="mt-3 h-36 bg-ivory rounded border border-border flex items-center justify-center">
                  <a
                    href={`https://maps.google.com/?q=${property.latitude},${property.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-navy hover:underline flex items-center gap-1"
                  >
                    <MapPin size={13} /> Open in Google Maps
                  </a>
                </div>
              </div>

              {/* Quick room summary */}
              {roomTypes.length > 0 && (
                <div className="card p-5">
                  <h3 className="font-semibold text-charcoal mb-3">Room Options</h3>
                  <div className="space-y-3">
                    {roomTypes.slice(0, 3).map((rt) => {
                      const cheapest = rt.ratePlans.reduce((min, rp) => rp.priceMinor < min ? rp.priceMinor : min, Infinity);
                      return (
                        <div key={rt.id} className="flex items-center justify-between gap-3 py-2 border-b border-border last:border-0">
                          <div>
                            <p className="text-sm font-semibold text-charcoal">{rt.name}</p>
                            <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
                              <Bed size={10} /> {rt.bedType} · <Users size={10} /> Max {rt.maxOccupancy}
                              {rt.sizeSqMeters && <><Maximize2 size={10} /> {rt.sizeSqMeters} m²</>}
                            </p>
                          </div>
                          {cheapest < Infinity && (
                            <div className="text-right shrink-0">
                              <p className="text-xs text-muted">From</p>
                              <p className="font-bold text-navy text-sm">
                                {new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(cheapest / 100)}
                              </p>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <a href="#rooms" className="btn-forest mt-4 w-full text-center text-xs py-2 inline-block">
                    View All Rooms
                  </a>
                </div>
              )}
            </aside>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function PolicyItem({ icon: Icon, label, value }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; value: string }) {
  return (
    <div className="p-3 bg-ivory rounded border border-border">
      <p className="label mb-1 flex items-center gap-1"><Icon size={11} /> {label}</p>
      <p className="text-sm text-charcoal">{value}</p>
    </div>
  );
}
