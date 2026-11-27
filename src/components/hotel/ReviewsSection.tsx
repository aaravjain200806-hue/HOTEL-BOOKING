"use client";
import { Star, MessageSquare } from "lucide-react";

type Review = {
  id: string; cleanlinessRating: number; locationRating: number;
  facilitiesRating: number; staffRating: number; valueRating: number;
  overallRating: number; title: string; comment: string;
  reviewerName: string; stayDate: string; createdAt: string;
};

interface Props {
  reviews: Review[];
  propertyId: string;
}

const RATING_CATEGORIES = [
  { key: "cleanlinessRating", label: "Cleanliness" },
  { key: "locationRating", label: "Location" },
  { key: "facilitiesRating", label: "Facilities" },
  { key: "staffRating", label: "Staff" },
  { key: "valueRating", label: "Value" },
] as const;

function RatingBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex-1 h-1.5 bg-border rounded-full overflow-hidden">
        <div className="h-full bg-forest rounded-full" style={{ width: `${(value / 5) * 100}%` }} />
      </div>
      <span className="text-xs font-semibold text-charcoal w-5">{value.toFixed(1)}</span>
    </div>
  );
}

export function ReviewsSection({ reviews, propertyId: _ }: Props) {
  if (reviews.length === 0) {
    return (
      <section>
        <h2 className="font-serif text-xl text-navy mb-4 flex items-center gap-2">
          <MessageSquare size={18} className="text-muted" /> Guest Reviews
        </h2>
        <div className="bg-ivory border border-border rounded-lg p-6 text-center">
          <p className="text-sm text-muted">No reviews yet. Reviews are only published by verified guests.</p>
        </div>
      </section>
    );
  }

  const avg = {
    overall: reviews.reduce((s, r) => s + r.overallRating, 0) / reviews.length,
    cleanliness: reviews.reduce((s, r) => s + r.cleanlinessRating, 0) / reviews.length,
    location: reviews.reduce((s, r) => s + r.locationRating, 0) / reviews.length,
    facilities: reviews.reduce((s, r) => s + r.facilitiesRating, 0) / reviews.length,
    staff: reviews.reduce((s, r) => s + r.staffRating, 0) / reviews.length,
    value: reviews.reduce((s, r) => s + r.valueRating, 0) / reviews.length,
  };

  return (
    <section>
      <h2 className="font-serif text-xl text-navy mb-4 flex items-center gap-2">
        <MessageSquare size={18} className="text-muted" /> Guest Reviews ({reviews.length})
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
        {/* Overall score */}
        <div className="bg-navy rounded-lg p-5 flex items-center gap-5">
          <div className="text-center">
            <div className="text-4xl font-bold text-white">{avg.overall.toFixed(1)}</div>
            <div className="flex justify-center mt-1">
              {[1,2,3,4,5].map((s) => (
                <Star key={s} size={12} className={avg.overall >= s ? "text-amber-400 fill-amber-400" : "text-white/30"} />
              ))}
            </div>
            <p className="text-xs text-white/50 mt-1">out of 5</p>
          </div>
          <div className="flex-1 space-y-2">
            {[
              { label: "Cleanliness", val: avg.cleanliness },
              { label: "Location", val: avg.location },
              { label: "Facilities", val: avg.facilities },
              { label: "Staff", val: avg.staff },
              { label: "Value", val: avg.value },
            ].map(({ label, val }) => (
              <div key={label}>
                <div className="flex items-center justify-between mb-0.5">
                  <span className="text-xs text-white/60">{label}</span>
                  <span className="text-xs text-white/80 font-medium">{val.toFixed(1)}</span>
                </div>
                <div className="h-1 bg-white/10 rounded-full overflow-hidden">
                  <div className="h-full bg-forest-100 rounded-full" style={{ width: `${(val / 5) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Category breakdown */}
        <div className="card p-4 space-y-3">
          {RATING_CATEGORIES.map(({ label, key }) => {
            const catAvg = reviews.reduce((s, r) => s + r[key], 0) / reviews.length;
            return (
              <div key={key}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs text-muted">{label}</span>
                </div>
                <RatingBar value={catAvg} />
              </div>
            );
          })}
        </div>
      </div>

      {/* Individual reviews */}
      <div className="space-y-4">
        {reviews.map((r) => (
          <div key={r.id} className="card p-5">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-navy/10 flex items-center justify-center font-bold text-navy text-sm">
                  {r.reviewerName[0]?.toUpperCase()}
                </div>
                <div>
                  <p className="font-semibold text-sm text-charcoal">{r.reviewerName}</p>
                  <p className="text-xs text-muted">Stayed {r.stayDate}</p>
                </div>
              </div>
              <div className="flex items-center gap-1 bg-forest/10 text-forest px-2 py-0.5 rounded text-xs font-bold">
                <Star size={10} fill="currentColor" /> {r.overallRating.toFixed(1)}
              </div>
            </div>
            <h4 className="font-semibold text-charcoal text-sm mb-1">{r.title}</h4>
            <p className="text-sm text-muted leading-relaxed">{r.comment}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
