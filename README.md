# Meridian Stays — Enterprise Hotel Booking Platform

A full-stack, production-grade hotel booking marketplace built with Next.js 15, TypeScript, Tailwind CSS, PostgreSQL, and Drizzle ORM. Designed with an original identity inspired by leading travel-tech platforms (MakeMyTrip, Booking.com, Airbnb).

---

## 🌟 Key Features

### 🏨 Customer Experience
- **Interactive Hotel Search**: Real-time availability engine with destination search, date selection, room & guest occupancy management.
- **Advanced Filtering & Sorting**: Filter by nightly price range, star rating, verified amenities (Wi-Fi, pool, gym, parking, restaurant), free cancellation, and multiple sorting options (recommended, price, ratings, reviews).
- **Comprehensive Hotel Details**: Editorial layout, verified photography gallery, interactive amenity checklists, policy highlights (check-in/out, child, pet, smoking), and location information.
- **Room Selection & Rate Plans**: Multi-tier room categories (Standard, Deluxe, Suites), meal plan variants (Room Only, Breakfast Included, Half Board), and real-time inventory quantity checks.
- **Atomic Checkout Engine**: 15-minute temporary inventory holds using PostgreSQL row-level locks (`SELECT FOR UPDATE`) to eliminate double-booking risks.
- **Coupon System & GST Calculator**: Automated Indian GST slab calculation (0%, 12%, 18%) with promotional coupon discounts.
- **Payment Gateway Integration**: Multi-mode payment engine supporting sandbox testing and live Razorpay checkout.
- **Verified Stay Reviews**: Verified guest reviews with multi-criteria ratings (cleanliness, location, facilities, staff, value).

### 🤝 Partner Portal (Hotel Owners & Managers)
- **Partner Onboarding**: Complete business KYC, GSTIN validation, bank settlement account details, and compliance agreement.
- **Property & Room Management**: Multi-property management, room inventory setup, amenity declaration, and image uploads.
- **Operational Dashboard**: Live KPIs including gross booking volume, confirmed/pending reservations, commission fees, and pending settlements.
- **Rate & Inventory Calendar**: Daily pricing and room allocation matrix with batch update controls.

### 🛡️ Super Admin & Marketplace Governance
- **Platform Governance**: Review and approve/reject newly submitted properties and partner organizations with audit trails.
- **Financial Settlements**: Automated partner settlement batch generation, commission calculation, and payout reconciliation.
- **Support Ticket Escalation**: Customer and partner grievance handling with multi-tiered priority routing.
- **Coupon & Commission Engine**: Global and partner-specific commission rule configuration.
- **DPDP Act 2023 Compliance**: User personal data export and data erasure request management with immutable transactional ledger preservation.

---

## 🛠️ Technology Stack

- **Framework**: [Next.js 15](https://nextjs.org/) (App Router, Server Actions, Route Handlers)
- **Language**: [TypeScript 5.8](https://www.typescriptlang.org/)
- **Database**: [PostgreSQL 19](https://www.postgresql.org/) (Local embedded instance via `@embedded-postgres`)
- **ORM**: [Drizzle ORM](https://orm.drizzle.team/) & Drizzle Kit
- **Styling**: [Tailwind CSS 3](https://tailwindcss.com/) with custom design system tokens
- **Icons**: [Lucide React](https://lucide.dev/)
- **Validation**: [Zod 4](https://zod.dev/)
- **Security**: Scrypt password hashing, HMAC signed URLs, CSRF same-origin verification, in-memory rate limiting

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js**: `v20.x` or `v22.x`
- **pnpm**: `v9.x` or `v10.x`

### 2. Install Dependencies
```bash
pnpm install
pnpm approve-builds -y --all
```

### 3. Environment Setup
Copy the example environment file:
```bash
cp .env.example .env.local
```

### 4. Database Setup & Seeding
Start the embedded PostgreSQL daemon in a terminal:
```bash
pnpm db:local
```

In another terminal, run migrations and populate demo seed data:
```bash
pnpm db:migrate
pnpm db:seed
```

### 5. Start Development Server
```bash
pnpm dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 👥 Demo Accounts

All pre-seeded demo accounts share the password: **`MeridianDemo@2026`**

| Role | Email | Description |
|---|---|---|
| **Customer** | `aarav.mehta@example.com` | Verified traveler with booking history |
| **Partner Owner** | `partner.heritage@meridianstays.in` | Rathore Heritage Hotels partner account |
| **Partner Owner** | `partner.coastal@meridianstays.in` | Sahyadri Retreats partner account |
| **Super Admin** | `admin@meridianstays.in` | Full marketplace governance & financial review |

---

## 📁 Project Architecture

```
├── drizzle/                    # Generated SQL migration files
├── public/
│   └── images/demo/            # Verified demo photography assets
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── (customer)/         # Customer-facing layout, home, hotels, auth, bookings
│   │   ├── admin/              # Super-admin governance dashboard
│   │   ├── partner/            # Hotel partner portal
│   │   └── api/                # REST API routes (holds, checkout, search, admin, partner)
│   ├── components/             # Reusable UI components & layouts
│   ├── lib/                    # Validation schemas, utility functions (dates, money, geo)
│   └── server/                 # Server-only layer
│       ├── auth/               # Session management & RBAC guards
│       ├── db/                 # Drizzle schema (54 tables) & connection pool
│       ├── integrations/       # Payments (sandbox/razorpay), notifications, storage
│       ├── security/           # Crypto, rate limiting, audit logging, error handling
│       └── services/           # Core domain business logic
└── scripts/                    # Embedded PostgreSQL runner & database utilities
```

---

## 📄 License

Private & proprietary repository. All rights reserved.
