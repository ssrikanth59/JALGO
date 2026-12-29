# JalGo Architecture & Database Overview

## Operational Flow

```text
Shop Owner registers  ──► Super Admin approves ──► Shop adds products & stock
Driver registers      ──► Super Admin approves ──► Driver goes online / starts shift
Shop ◄──── Connection Request / Approval ────► Driver
Shop creates Order (stock reserved) ──► Assigns Driver ──► Driver accepts (DB row lock)
Driver enables GPS consent ──► Real device coordinates posted every 5–10s
  └─► FastAPI validates & stores in DB ──► Redis / WebSocket hub pushes live updates
       ├──► Shop Live Tracking Map
       ├──► Super Admin Live Operations Map
       └──► Customer Tracking Page (/track/:tracking_token)
Driver follows strict state machine:
  ASSIGNED → ACCEPTED → REACHED_SHOP → PICKED_UP → OUT_FOR_DELIVERY → REACHED_CUSTOMER → DELIVERED
On DELIVERED (atomic transaction):
  - Full stock deducted & reserved released
  - Empty cans returned logged
  - Proof of Delivery saved
  - Driver earning calculated from active CommissionRule
  - Notifications sent to Shop, Driver & Admin
```

## Database Tables (PostgreSQL + PostGIS ready / SQLite dev compatible)

- **Identity & RBAC:** `users`, `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `user_sessions`, `otp_verifications`, `device_tokens`
- **Actors & Onboarding:** `service_areas`, `shop_profiles`, `shop_branches`, `shop_staff`, `driver_profiles`, `driver_vehicles`, `registration_documents`, `verification_history`, `shop_driver_connections`
- **Catalog & Inventory:** `product_categories`, `products`, `inventory`, `stock_transactions`
- **Orders & Logistics:** `customers`, `customer_addresses`, `orders`, `order_items`, `delivery_assignments`, `delivery_status_history`, `delivery_locations`, `delivery_proof`, `delivery_routes`
- **Finance:** `commission_rules`, `payments`, `refunds`, `driver_earnings`, `payouts`
- **Operations & Governance:** `attendance`, `notifications`, `complaints`, `reviews`, `website_settings`, `registration_settings`, `admin_settings`, `audit_logs`

Initial Alembic migration: `backend/migrations/versions/9b8d971c9dd1_initial_jalgo_schema.py`
