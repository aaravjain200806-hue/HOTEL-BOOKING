# Meridian Stays — System Architecture & Technical Specification

> **Workspace Inspection Findings (Baseline)**  
> Initial inspection of `c:\Users\aarav\OneDrive\Documents\Desktop\project\hotel management` confirmed an empty greenfield workspace with no pre-existing codebase or repository. Available runtime tooling: Node.js `v24.12.0`, npm `11.6.2`, pnpm `12.8.1`, Git `2.55.0`, Python `3.11.9`, and Docker `29.6.1`.

---

## 1. Product Identity & Design System

**Platform Name:** Meridian Stays (`meridianstays.in`)  
**Domain Focus:** Multi-sided online hotel booking marketplace with three strictly separated experiences sharing one unified domain core and coherent design system:
1. **Customer Booking Platform** — Editorial travel-magazine discovery, live availability search, verified property & room inspection, atomic checkout, payment verification, voucher generation, cancellations, modifications, reviews, and self-service profile.
2. **Hotel Partner Portal (`/partner`)** — Property onboarding & KYC/licensing verification, listing & media management, room category setup, date-based rate & inventory calendar editor, reservation management, booking-wise settlement & commission ledger.
3. **Super Admin Console (`/admin`)** — Marketplace control center: real-time platform KPIs, property verification & suspension governance, customer & booking operations, dynamic commission rules, coupon campaign management, complaint/dispute triage, tax & policy settings, and immutable audit logs.

### Visual & Typography Tokens
- **Palette:**
  - Warm Ivory Canvas: `#F7F6F2`
  - Deep Navy Primary Ink / Brand Dark: `#172632`
  - Forest Green Verified / Primary Action: `#245B4D`
  - Charcoal Body Text: `#24282C`
  - Muted Grey Metadata: `#777F82`
  - Crisp Surface White: `#FFFFFF`
  - Subtle Hairline Border: `#E4E5E1`
- **Typography:** `DM Serif Display` for editorial display headings; `Inter` / `Manrope` with `tabular-nums` for interfaces, prices, dates, and operational tables.
- **Component Discipline:** Subtle rectangular corners (`4px–6px`), Lucide icons only, accessible WCAG 2.2 AA form labels, visible focus rings, zero synthetic metrics, zero fake reviews, and zero unverified claims.

---

## 2. Layered Technical Architecture

```
src/
├── app/                         # Presentation Layer (Next.js App Router + API routes)
│   ├── (customer)/              # Editorial storefront, search, hotel detail, checkout, account, legal
│   ├── (partner)/partner/       # Authenticated hotel owner onboarding, inventory, bookings, payouts
│   ├── (admin)/admin/           # Super admin marketplace control, approvals, ledger, settings
│   ├── (auth)/                  # Sign-in, registration, OTP verification, password reset
│   └── api/                     # REST route handlers (thin controllers -> Zod -> services)
├── components/                  # Modular UI components
│   ├── ui/                      # Design-system primitives (Button, Input, DateRangePicker, Modal, DataTable)
│   ├── customer/                # SearchBar, HotelCard, FilterSidebar, MapView, GalleryLightbox, RoomMatrix
│   ├── partner/                 # RateCalendarGrid, PropertyWizard, MediaManager, SettlementTable
│   ├── admin/                   # ApprovalQueue, CommissionRuleEditor, DisputeDrawer, AuditTable
│   └── shared/                  # Header, Footer, VoucherPrintView, ErrorBoundary, StatusBadge
├── server/
│   ├── db/                      # PostgreSQL pool, Drizzle ORM schema, migrations, transaction helpers
│   ├── repositories/            # Pure database queries & atomic locking primitives
│   ├── services/                # Business logic (Availability, Pricing, Booking, Payment, Refund, Commission)
│   ├── integrations/            # Adapter interfaces + Sandbox/Live implementations (Razorpay, Storage, Email/SMS, Geo)
│   ├── auth/                    # Session management, scrypt password hashing, RBAC, tenant isolation
│   └── security/                # Rate limiting, CSRF protection, signed file URLs, audit logger
├── lib/
│   ├── validation/              # Shared Zod schemas for client forms & server API validation
│   ├── utils/                   # Currency formatting (INR/multi-currency), date math (UTC date-only nights), Haversine
│   └── constants/               # Amenities catalog, tax slabs, cancellation templates, policy defaults
└── types/                       # Shared domain TypeScript interfaces
```

---

## 3. PostgreSQL Relational Data Model

The relational schema covers all 34+ required entities with strict foreign keys, unique constraints, partial unique indexes, `CHECK (available_count >= 0)` invariants, soft-deletion columns (`deleted_at`), and multi-currency / multi-country readiness (`currency_code`, `country_code`):

1. **Identity & RBAC:** `users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_sessions`, `otp_challenges`, `consent_records`, `data_subject_requests`
2. **Customer Discovery:** `customers`, `saved_travellers`, `wishlists`, `recently_viewed`, `search_history`
3. **Partners & Supply:** `partners`, `partner_users`, `destinations`, `properties`, `property_documents`, `property_images`, `amenities`, `property_amenities`, `property_landmarks`
4. **Rooms, Rates & Availability:** `room_types`, `room_images`, `room_amenities`, `rate_plans`, `room_inventory`, `rate_calendar`, `inventory_holds`
5. **Booking & Policy Snapshots:** `reservations`, `reservation_rooms`, `reservation_guests`, `reservation_modifications`, `booking_policy_snapshots`
6. **Coupons & Financials:** `coupons`, `coupon_redemptions`, `payments`, `payment_webhook_events`, `refunds`, `invoices`, `commission_rules`, `partner_settlements`, `settlement_items`
7. **Trust, Support & Governance:** `reviews`, `review_responses`, `review_reports`, `notifications`, `notification_preferences`, `support_tickets`, `support_ticket_messages`, `audit_logs`, `platform_settings`

---

## 4. Concurrency, Availability & Payment Integrity

### Atomic Availability & Overbooking Prevention
1. Nightly inventory lives in `room_inventory(room_type_id, stay_date, total_rooms, booked_rooms, held_rooms, is_closed, min_stay, max_stay)` with database constraint `CHECK (booked_rooms + held_rooms <= total_rooms AND booked_rooms >= 0 AND held_rooms >= 0)`.
2. Before holding or confirming inventory, expired holds (`status = 'ACTIVE' AND expires_at < NOW()`) are atomically released inside the transaction, decrementing `held_rooms`.
3. Row locks are acquired in deterministic sorted order (`ORDER BY stay_date ASC FOR UPDATE`) to eliminate deadlocks under concurrent checkout contention for the last room.
4. `InventoryHold` records carry a configurable TTL (default 15 minutes) and `idempotency_key`.
5. Server-side checkout re-validates room occupancy (`adults`, `children`, `child_ages`), min/max stay rules, closed dates, dynamic `rate_calendar` prices, coupon eligibility, GST tax slabs, and mandatory charges before payment initiation and again before reservation confirmation.

### Payment State Machine & Verification
- States: `INITIATED` → `PENDING` → `SUCCESSFUL` / `FAILED` → `REFUND_PENDING` → `PARTIALLY_REFUNDED` / `REFUNDED`.
- **Gateway Adapter Pattern:** `RazorpayPaymentAdapter` (live when `RAZORPAY_KEY_ID` + `RAZORPAY_KEY_SECRET` + `RAZORPAY_WEBHOOK_SECRET` are configured) and `SandboxPaymentAdapter` (explicitly marked `DEMO / SANDBOX` for local testing without live credentials).
- Webhook handler verifies HMAC-SHA256 signature (`X-Razorpay-Signature` / sandbox signature), records the event in `payment_webhook_events` keyed by `provider_event_id` for strict idempotency, and ignores duplicate deliveries without double-booking or double-refunding.
- Card PAN/CVV data is never accepted or stored by platform servers.

---

## 5. Security & Indian Compliance Readiness

- **Authentication:** `crypto.scrypt` per-user salted password hashes, DB-backed opaque token + HMAC-signed `HttpOnly; SameSite=Lax` session cookies, OTP challenges with hashed OTP codes, attempt limits, and expiry.
- **Authorization & Isolation:** Middleware + per-service RBAC checks (`CUSTOMER`, `PARTNER_OWNER`, `PARTNER_MANAGER`, `SUPER_ADMIN`, `SUPPORT_AGENT`) plus strict `partner_id` / `property_id` ownership verification on every partner endpoint and `customer_id` / `user_id` ownership checks on customer records.
- **Signed Media Access:** Property verification documents (GSTIN certificates, trade licenses, bank proofs) are stored outside public web roots and served exclusively via time-limited HMAC-signed download URLs authorized by role & ownership.
- **Compliance (India):**
  - Dynamic administrator-managed tax settings (e.g., GST room tariff slab rates configured in `platform_settings` rather than hard-coded legal assumptions).
  - Immutable `booking_policy_snapshots` saved onto every reservation at booking time (cancellation terms, fee schedule, GST invoice snapshot, property legal disclosures).
  - Dedicated legal & grievance pages: Privacy Policy, Terms & Conditions, Cancellation & Refund Policy, Cookie Policy, Partner Agreement, Grievance Officer contact & escalation ticket workflow (Consumer Protection E-Commerce Rules 2020), DPDP Act 2023 / Rules 2025 granular consent logs & self-service personal data export/deletion request workflow.
