# JalGo — Smart Water Delivery, Shop Management & Real-Time Logistics Platform

**Tagline:** *Water Delivered. Business Connected.*  
**Initial Region:** Hyderabad, Telangana, India (expandable to additional locations).

---

## Monorepo Structure

```
jalgo/
├── backend/              FastAPI + SQLAlchemy 2.x + Alembic + WebSockets + Celery + Pytest
├── web/                  React 19/18 + Vite + Tailwind CSS v4 + Framer Motion + TanStack Query + Recharts
├── mobile/driver-app/    Expo + TypeScript + Expo Router + Expo Location + Task Manager (background GPS)
├── infrastructure/       Dockerfiles & Nginx reverse proxy for AWS Mumbai (ap-south-1)
├── docs/                 Architecture & API notes
├── docker-compose.yml    PostgreSQL/PostGIS + Redis + Backend + Celery + Web
└── .env.example          Environment variable template
```

## Quick Start (Local Development)

### 1. Backend API
```powershell
cd backend
.\.venv\Scripts\activate
# Create a local Super Admin (public Super Admin signup is strictly disabled)
python scripts\create_super_admin.py --name "Admin" --email admin@jalgo.in --phone 9000000001 --password "StrongPassword!123"
# Run API server (defaults to SQLite local dev DB if DATABASE_URL isn't set to PostgreSQL)
uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`  
Health & integration status: `http://localhost:8000/health`

### 2. Frontend Web
```powershell
cd web
npm run dev
```
Web app: `http://localhost:5173`
- Public site: `/`
- Shop Owner Registration & Dashboard: `/register/shop`, `/shop`
- Driver Registration & Dashboard: `/register/driver`, `/driver`
- Super Admin Control Panel: `/admin` (login only — no public registration)
- Customer Tracking (`JalGo Track`): `/track/:token`

### 3. Production (PostgreSQL + PostGIS + Redis + Celery)
```bash
cp .env.example .env   # Fill in real credentials
docker compose up -d --build
```

## External Integrations & Required Credentials

All adapters use real SDKs/REST APIs and never fake responses. Until keys are configured in `.env`, the backend reports them honestly under `/health` and the Admin Overview integration matrix:

| Feature | Env Vars Required |
|---|---|
| Google Maps JS (Web) | `VITE_GOOGLE_MAPS_API_KEY` |
| Google Places (New) / Geocoding / Routes | `GOOGLE_MAPS_API_KEY`, `GOOGLE_ROUTES_API_KEY` |
| MSG91 OTP | `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` |
| Razorpay & Webhooks | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` |
| Firebase Cloud Messaging | `FIREBASE_CREDENTIALS_PATH`, `FIREBASE_PROJECT_ID` |
| AWS S3 & SES (Mumbai) | `AWS_REGION=ap-south-1`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET`, `AWS_SES_SENDER_EMAIL` |

## Strict Real-Data Guarantee

- Zero fake users, shops, drivers, orders, GPS pins, revenue numbers, or simulated routes are seeded.
- All dashboards start at zero and render empty states until real records are created.
- Automated tests live in `backend/tests/test_jalgo_workflow.py` and run against an isolated temporary SQLite database.

## Running Automated Tests

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v -p no:asyncio tests/test_jalgo_workflow.py
```
