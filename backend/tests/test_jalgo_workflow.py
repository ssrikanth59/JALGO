import os
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

# Point backend at an isolated temp database for testing
TEST_DB_PATH = Path(__file__).parent / "_test_jalgo_isolated.db"
if TEST_DB_PATH.exists():
    TEST_DB_PATH.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH.as_posix()}"
os.environ["SECRET_KEY"] = "test-secret-key-for-jalgo-automated-tests-only-123456"
os.environ["REDIS_URL"] = "redis://127.0.0.1:6399/0"  # intentionally unreachable to test local hub

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.constants import AccountStatus, RoleCode  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.database.bootstrap import get_role_by_code, seed_rbac_and_defaults  # noqa: E402
from app.database.session import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.auth import User, UserRoleAssignment  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    seed_rbac_and_defaults(db)
    # Create isolated test Super Admin (never via public endpoint)
    admin = User(
        full_name="Test Super Admin",
        email="admin.test@jalgo.in",
        phone="9000000001",
        password_hash=hash_password("AdminPass!123"),
        is_phone_verified=True,
        is_email_verified=True,
        account_status=AccountStatus.ACTIVE.value,
    )
    db.add(admin)
    db.flush()
    role = get_role_by_code(db, RoleCode.SUPER_ADMIN.value)
    db.add(UserRoleAssignment(user_id=admin.id, role_id=role.id))
    db.commit()
    db.close()

    with TestClient(app) as tc:
        yield tc

    engine.dispose()
    if TEST_DB_PATH.exists():
        TEST_DB_PATH.unlink()


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def test_full_end_to_end_jalgo_workflow(client: TestClient):
    # 1. Public health check & empty-state zero counts
    h = client.get("/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    # Public super admin registration endpoint must not exist
    assert client.post("/api/v1/auth/register/admin", json={}).status_code == 404

    # 2. Admin login
    admin_login = client.post(
        "/api/v1/auth/login",
        json={"identifier": "admin.test@jalgo.in", "password": "AdminPass!123"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]

    # Fresh platform starts with zero fabricated data
    ov = client.get("/api/v1/admin/overview", headers=_auth(admin_token))
    assert ov.status_code == 200
    assert ov.json()["metrics"]["total_shops"] == 0
    assert ov.json()["metrics"]["total_drivers"] == 0
    assert ov.json()["metrics"]["total_orders"] == 0

    # 3. Shop Owner registers
    shop_reg = client.post(
        "/api/v1/auth/register/shop",
        json={
            "full_name": "Ramesh Kumar",
            "phone": "9848000001",
            "email": "ramesh.shop@jalgo.in",
            "password": "ShopPass!123",
            "shop_name": "Sri Ganga Water Plant",
            "full_address": "Plot 12, Madhapur Main Road, Hyderabad",
            "locality": "Madhapur",
            "city": "Hyderabad",
            "state": "Telangana",
            "pin_code": "500081",
            "latitude": 17.4483,
            "longitude": 78.3915,
            "daily_supply_capacity": 500,
        },
    )
    assert shop_reg.status_code == 201
    shop_token = shop_reg.json()["access_token"]
    shop_id = shop_reg.json()["user"]["shop_id"]
    assert shop_id

    # Shop cannot access admin endpoints
    assert client.get("/api/v1/admin/overview", headers=_auth(shop_token)).status_code == 403

    # 4. Second shop for tenant isolation test
    shop2_reg = client.post(
        "/api/v1/auth/register/shop",
        json={
            "full_name": "Suresh Reddy",
            "phone": "9848000002",
            "email": "suresh.shop@jalgo.in",
            "password": "ShopPass!123",
            "shop_name": "Deccan Aqua Hub",
            "full_address": "Road No 36, Jubilee Hills, Hyderabad",
            "city": "Hyderabad",
            "state": "Telangana",
            "pin_code": "500033",
        },
    )
    assert shop2_reg.status_code == 201
    shop2_token = shop2_reg.json()["access_token"]

    # 5. Driver registers
    drv_reg = client.post(
        "/api/v1/auth/register/driver",
        json={
            "full_name": "Arjun Rao",
            "phone": "9849000001",
            "email": "arjun.drv@jalgo.in",
            "password": "DriverPass!123",
            "address": "KPHB Colony, Hyderabad",
            "city": "Hyderabad",
            "vehicle_type": "AUTO",
            "vehicle_registration_number": "TS09AB1234",
            "vehicle_capacity_cans": 20,
            "license_number": "TS0920200012345",
        },
    )
    assert drv_reg.status_code == 201
    drv_token = drv_reg.json()["access_token"]
    drv_id = drv_reg.json()["user"]["driver_id"]

    # Driver cannot go online before approval
    assert client.post(
        "/api/v1/driver/availability",
        headers=_auth(drv_token),
        json={"availability_status": "ONLINE"},
    ).status_code == 403

    # 6. Admin approves shop & driver
    assert client.post(
        f"/api/v1/admin/shops/{shop_id}/decision",
        headers=_auth(admin_token),
        json={"decision": "APPROVE", "reason": "Verified test plant"},
    ).status_code == 200
    assert client.post(
        f"/api/v1/admin/drivers/{drv_id}/decision",
        headers=_auth(admin_token),
        json={"decision": "APPROVE", "reason": "License verified"},
    ).status_code == 200

    # Driver can now go online and start shift
    av = client.post(
        "/api/v1/driver/availability",
        headers=_auth(drv_token),
        json={"availability_status": "AVAILABLE", "action": "START_SHIFT", "active_service_zone": "Madhapur"},
    )
    assert av.status_code == 200

    # 7. Shop adds 20L Water Can product with 50 full cans stock
    prod = client.post(
        "/api/v1/shop/products",
        headers=_auth(shop_token),
        json={
            "name": "RO Purified Drinking Water",
            "size_label": "20L Can",
            "volume_liters": 20,
            "unit_price": 40,
            "delivery_charge": 10,
            "empty_can_deposit": 0,
            "initial_full_cans": 50,
            "low_stock_threshold": 10,
        },
    )
    assert prod.status_code == 201
    product_id = prod.json()["id"]

    # 8. Shop connects with driver & driver accepts
    conn_req = client.post(
        "/api/v1/shop/connections/request",
        headers=_auth(shop_token),
        json={"driver_id": drv_id, "notes": "Regular Madhapur route"},
    )
    assert conn_req.status_code == 201
    conn_id = conn_req.json()["id"]
    assert client.post(
        f"/api/v1/driver/connections/{conn_id}/accept",
        headers=_auth(drv_token),
    ).status_code == 200

    # 9. Shop creates real delivery order for 4 cans
    order_res = client.post(
        "/api/v1/shop/orders",
        headers=_auth(shop_token),
        json={
            "customer_name": "Priya Sharma",
            "customer_phone": "9900001122",
            "full_address": "Flat 402, Kavuri Hills, Madhapur, Hyderabad",
            "locality": "Madhapur",
            "city": "Hyderabad",
            "state": "Telangana",
            "pin_code": "500033",
            "latitude": 17.4410,
            "longitude": 78.3990,
            "items": [{"product_id": product_id, "quantity": 4}],
            "payment_method": "CASH_ON_DELIVERY",
        },
    )
    assert order_res.status_code == 201
    order = order_res.json()
    order_id = order["id"]
    tracking_token = order["tracking_token"]
    assert order["total_amount"] == 200.0  # 4 * (40 + 10)

    # Tenant isolation: shop2 cannot read shop1's order
    assert client.get(f"/api/v1/shop/orders/{order_id}", headers=_auth(shop2_token)).status_code == 404

    # 10. Shop assigns driver, driver accepts
    assign = client.post(
        f"/api/v1/shop/orders/{order_id}/assign",
        headers=_auth(shop_token),
        json={"driver_id": drv_id, "mode": "DIRECT"},
    )
    assert assign.status_code == 200
    assert assign.json()["status"] == "ASSIGNED"

    acc = client.post(f"/api/v1/driver/jobs/{order_id}/accept", headers=_auth(drv_token))
    assert acc.status_code == 200
    assert acc.json()["status"] == "ACCEPTED"

    # Strict state machine: jumping ACCEPTED -> DELIVERED must be rejected
    bad_tr = client.post(
        f"/api/v1/driver/jobs/{order_id}/status",
        headers=_auth(drv_token),
        json={"new_status": "DELIVERED"},
    )
    assert bad_tr.status_code == 400

    # 11. Driver enables real GPS sharing with consent & pushes location
    assert client.post(
        "/api/v1/driver/location/sharing",
        headers=_auth(drv_token),
        json={"enabled": True, "consent_confirmed": False},
    ).status_code == 400
    assert client.post(
        "/api/v1/driver/location/sharing",
        headers=_auth(drv_token),
        json={"enabled": True, "consent_confirmed": True},
    ).status_code == 200

    gps = client.post(
        "/api/v1/driver/location",
        headers=_auth(drv_token),
        json={"latitude": 17.4455, "longitude": 78.3950, "accuracy_meters": 8.0, "order_id": order_id},
    )
    assert gps.status_code == 200
    assert gps.json()["stored"] is True

    # Shop, Admin, and Customer Track link all receive the exact live coordinates
    track = client.get(f"/api/v1/public/track/{tracking_token}")
    assert track.status_code == 200
    assert track.json()["driver"]["latitude"] == 17.4455
    assert track.json()["driver"]["tracking_active"] is True

    live = client.get("/api/v1/admin/live", headers=_auth(admin_token))
    assert live.status_code == 200
    assert len(live.json()["drivers"]) == 1
    assert live.json()["drivers"][0]["latitude"] == 17.4455

    # 12. Progress full validated state machine to DELIVERED with 2 empty cans returned
    for st in ["REACHED_SHOP", "PICKED_UP", "OUT_FOR_DELIVERY", "REACHED_CUSTOMER"]:
        r = client.post(f"/api/v1/driver/jobs/{order_id}/status", headers=_auth(drv_token), json={"new_status": st})
        assert r.status_code == 200
        assert r.json()["status"] == st

    deliv = client.post(
        f"/api/v1/driver/jobs/{order_id}/status",
        headers=_auth(drv_token),
        json={"new_status": "DELIVERED", "recipient_name": "Priya Sharma", "empty_cans_returned": 2},
    )
    assert deliv.status_code == 200
    assert deliv.json()["status"] == "DELIVERED"

    # Inventory deducted atomically: 50 - 4 = 46 full cans, 2 empty returned
    prods = client.get("/api/v1/shop/products", headers=_auth(shop_token)).json()
    assert prods[0]["inventory"]["full_cans_qty"] == 46
    assert prods[0]["inventory"]["reserved_qty"] == 0
    assert prods[0]["inventory"]["empty_cans_qty"] == 2

    # Driver earning automatically calculated: base 20 + (4 cans * 5) = 40 INR
    earnings = client.get("/api/v1/driver/earnings", headers=_auth(drv_token)).json()
    assert earnings["summary"]["pending_earnings"] == 40.0

    # 13. Invoice PDF, Admin CSV/PDF report, Audit logs
    inv_pdf = client.get(f"/api/v1/shop/orders/{order_id}/invoice", headers=_auth(shop_token))
    assert inv_pdf.status_code == 200
    assert inv_pdf.headers["content-type"] == "application/pdf"

    csv_rep = client.get("/api/v1/admin/reports/orders?format=csv", headers=_auth(admin_token))
    assert csv_rep.status_code == 200
    assert "Order Number" in csv_rep.text

    logs = client.get("/api/v1/admin/audit-logs", headers=_auth(admin_token)).json()
    assert any(l["action"] == "SHOP_APPROVE" for l in logs)
    assert any(l["action"] == "DRIVER_APPROVE" for l in logs)

    # 14. Dynamic config persistence
    cfg = client.put(
        "/api/v1/admin/config/admin-settings/cash_on_delivery_enabled",
        headers=_auth(admin_token),
        json={"value": {"enabled": False}},
    )
    assert cfg.status_code == 200
    cfg_check = client.get("/api/v1/admin/config/settings", headers=_auth(admin_token)).json()
    cod = next(s for s in cfg_check["admin_settings"] if s["key"] == "cash_on_delivery_enabled")
    assert cod["value"]["enabled"] is False

    # 15. Refresh token rotation & logout
    rt = admin_login.json()["refresh_token"]
    ref = client.post("/api/v1/auth/refresh", json={"refresh_token": rt})
    assert ref.status_code == 200
    # Old refresh token must be revoked
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": rt}).status_code == 401
    # Logout revokes new refresh token
    new_rt = ref.json()["refresh_token"]
    assert client.post("/api/v1/auth/logout", json={"refresh_token": new_rt}).status_code == 200
    assert client.post("/api/v1/auth/refresh", json={"refresh_token": new_rt}).status_code == 401
