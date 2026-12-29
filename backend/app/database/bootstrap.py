from typing import Optional

from sqlalchemy.orm import Session

from app.core.constants import PERMISSIONS, ROLE_DEFAULT_PERMISSIONS, RoleCode
from app.models.auth import Permission, Role, RolePermission
from app.models.finance import CommissionRule
from app.models.platform import AdminSetting, WebsiteSetting


ROLE_LABELS = {
    RoleCode.SUPER_ADMIN.value: ("Super Admin", "Full centralized platform control"),
    RoleCode.OPERATIONS_ADMIN.value: ("Operations Admin", "Manage live deliveries, orders, and connections"),
    RoleCode.VERIFICATION_ADMIN.value: ("Verification Admin", "Verify and approve shop and driver registrations"),
    RoleCode.FINANCE_ADMIN.value: ("Finance Admin", "Manage commissions, payments, refunds, and payouts"),
    RoleCode.SUPPORT_ADMIN.value: ("Support Admin", "Handle complaints and customer/partner support"),
    RoleCode.SHOP_OWNER.value: ("Shop Owner", "Water business owner managing shop, inventory, orders, and drivers"),
    RoleCode.SHOP_MANAGER.value: ("Shop Manager", "Manages shop operations, inventory, and orders"),
    RoleCode.SHOP_DISPATCHER.value: ("Shop Dispatcher", "Creates orders and dispatches connected drivers"),
    RoleCode.DELIVERY_PARTNER.value: ("Delivery Partner", "Driver managing jobs, GPS sharing, and earnings"),
}


def seed_rbac_and_defaults(db: Session) -> None:
    """Idempotently seed system roles, permissions, and structural config defaults.
    NOTE: Never seeds fake users, shops, drivers, orders, GPS, or financial records.
    """
    existing_perms = {p.code: p for p in db.query(Permission).all()}
    for p_def in PERMISSIONS:
        if p_def["code"] not in existing_perms:
            perm = Permission(
                code=p_def["code"],
                module=p_def["module"],
                description=p_def["description"],
            )
            db.add(perm)
            db.flush()
            existing_perms[perm.code] = perm

    existing_roles = {r.code: r for r in db.query(Role).all()}
    for code, (name, desc) in ROLE_LABELS.items():
        role = existing_roles.get(code)
        if not role:
            role = Role(code=code, name=name, description=desc, is_system=True)
            db.add(role)
            db.flush()
            existing_roles[code] = role

        current_perm_ids = {
            rp.permission_id
            for rp in db.query(RolePermission).filter(RolePermission.role_id == role.id).all()
        }
        for p_code in ROLE_DEFAULT_PERMISSIONS.get(code, []):
            perm = existing_perms.get(p_code)
            if perm and perm.id not in current_perm_ids:
                db.add(RolePermission(role_id=role.id, permission_id=perm.id))

    # Default structural settings (editable by Super Admin in Admin Control Panel)
    default_admin_settings = {
        "cash_on_delivery_enabled": ({"enabled": True}, "Allow Cash on Delivery payment method"),
        "admin_connection_approval_required": ({"enabled": False}, "Require admin approval for shop-driver links"),
        "gps_policy": (
            {"min_interval_seconds": 5, "max_interval_seconds": 10, "min_distance_meters": 15, "retention_days": 90},
            "Driver moving GPS update and retention policy",
        ),
        "delivery_proof_required": ({"type": "CONFIRMATION", "require_otp": False}, "Proof of delivery requirement"),
        "payout_policy": ({"min_payout_amount": 500, "cycle": "WEEKLY"}, "Driver payout threshold and cycle"),
    }
    for key, (val, desc) in default_admin_settings.items():
        if not db.query(AdminSetting).filter(AdminSetting.key == key).first():
            db.add(AdminSetting(key=key, value=val, description=desc))

    default_website = {
        "hero": {
            "headline": "Water Delivered. Business Connected.",
            "subheadline": "Real-time smart water delivery, shop operations, and verified partner logistics — starting in Hyderabad, Telangana.",
            "primary_cta": "Register Your Shop",
            "secondary_cta": "Become a Delivery Partner",
        },
        "announcement": {"enabled": False, "text": ""},
        "contact": {
            "email": "support@jalgo.in",
            "phone": "+91 40 0000 0000",
            "address": "Hyderabad, Telangana, India",
        },
    }
    for key, val in default_website.items():
        if not db.query(WebsiteSetting).filter(WebsiteSetting.key == key).first():
            db.add(WebsiteSetting(key=key, value=val))

    if not db.query(CommissionRule).filter(CommissionRule.scope == "GLOBAL").first():
        db.add(
            CommissionRule(
                name="Default Hyderabad Commission Rule",
                scope="GLOBAL",
                platform_commission_percent=10.0,
                driver_base_pay=20.0,
                driver_per_can_pay=5.0,
                driver_commission_percent=0.0,
                delivery_charge_default=15.0,
                is_active=True,
            )
        )

    db.commit()


def get_role_by_code(db: Session, code: str) -> Optional[Role]:
    return db.query(Role).filter(Role.code == code).first()
