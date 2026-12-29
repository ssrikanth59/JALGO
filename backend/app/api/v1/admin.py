import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import (
    AccountStatus,
    ADMIN_ROLES,
    ApprovalStatus,
    ConnectionStatus,
    DeliveryStatus,
    DriverAvailability,
    OrderStatus,
    PaymentStatus,
    PayoutStatus,
    RoleCode,
)
from app.core.security import hash_password
from app.core.validators import check_license_vehicle_match
from app.database.bootstrap import get_role_by_code
from app.database.session import get_db
from app.models.actors import (
    DriverProfile,
    RegistrationDocument,
    ServiceArea,
    ShopDriverConnection,
    ShopProfile,
)
from app.models.auth import Role, User, UserRoleAssignment
from app.models.catalog import ProductCategory
from app.models.finance import CommissionRule, DriverEarning, Payment, Payout, Refund
from app.models.orders import Customer, DeliveryAssignment, DeliveryStatusHistory, Order
from app.models.platform import AdminSetting, AuditLog, Complaint, RegistrationSetting, WebsiteSetting
from app.permissions.dependencies import CurrentPrincipal, require_admin, require_permission
from app.services.audit import notify_user, record_verification, write_audit_log
from app.services.earnings import estimate_driver_earning
from app.websocket.manager import hub

router = APIRouter(prefix="/admin", tags=["Super Admin Control Panel"])


class ApprovalDecision(BaseModel):
    decision: str  # APPROVE | REJECT | SUSPEND | REACTIVATE
    reason: Optional[str] = None


class AdminConnectRequest(BaseModel):
    shop_id: str
    driver_id: str
    notes: Optional[str] = None


class AdminOrderAssignRequest(BaseModel):
    driver_id: str
    reason: Optional[str] = None


class CommissionRuleInput(BaseModel):
    name: str
    scope: str = "GLOBAL"
    shop_id: Optional[str] = None
    platform_commission_percent: float = Field(default=10.0, ge=0, le=100)
    driver_base_pay: float = Field(default=20.0, ge=0)
    driver_per_can_pay: float = Field(default=5.0, ge=0)
    driver_commission_percent: float = Field(default=0.0, ge=0, le=100)
    delivery_charge_default: float = Field(default=15.0, ge=0)


class PayoutCreateInput(BaseModel):
    driver_id: str
    amount: float = Field(..., gt=0)
    reference_number: Optional[str] = None
    notes: Optional[str] = None


class RefundInput(BaseModel):
    payment_id: str
    amount: float = Field(..., gt=0)
    reason: str


class SettingUpdate(BaseModel):
    value: dict
    description: Optional[str] = None


class ServiceAreaInput(BaseModel):
    name: str
    city: str = "Hyderabad"
    district: Optional[str] = "Hyderabad"
    state: str = "Telangana"
    pin_codes: list[str] = Field(default_factory=list)
    center_lat: Optional[float] = None
    center_lng: Optional[float] = None
    radius_km: float = 10.0


class AdminStaffCreate(BaseModel):
    full_name: str
    email: EmailStr
    phone: str
    password: str = Field(..., min_length=8)
    role_code: str = RoleCode.OPERATIONS_ADMIN.value
    custom_permissions: list[str] = Field(default_factory=list)
    revoked_permissions: list[str] = Field(default_factory=list)


class CategoryInput(BaseModel):
    name: str
    description: Optional[str] = None


class RegistrationFieldInput(BaseModel):
    target_type: str  # SHOP | DRIVER
    field_key: str
    label: str
    field_type: str = "TEXT"
    is_required: bool = True
    display_order: int = 0
    options: Optional[list[str]] = None


class ComplaintResolveInput(BaseModel):
    status: str = "RESOLVED"
    resolution_notes: str


# --- Overview KPIs ---

@router.get("/overview")
def admin_overview(principal: CurrentPrincipal = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "metrics": {
            "total_shops": db.query(func.count(ShopProfile.id)).scalar() or 0,
            "active_shops": db.query(func.count(ShopProfile.id)).filter(
                ShopProfile.approval_status == ApprovalStatus.APPROVED.value, ShopProfile.is_active.is_(True)
            ).scalar() or 0,
            "pending_shop_registrations": db.query(func.count(ShopProfile.id)).filter(
                ShopProfile.approval_status == ApprovalStatus.PENDING.value
            ).scalar() or 0,
            "total_drivers": db.query(func.count(DriverProfile.id)).scalar() or 0,
            "available_drivers": db.query(func.count(DriverProfile.id)).filter(
                DriverProfile.availability_status.in_([DriverAvailability.ONLINE.value, DriverAvailability.AVAILABLE.value])
            ).scalar() or 0,
            "pending_driver_approvals": db.query(func.count(DriverProfile.id)).filter(
                DriverProfile.approval_status == ApprovalStatus.PENDING.value
            ).scalar() or 0,
            "total_orders": db.query(func.count(Order.id)).scalar() or 0,
            "active_deliveries": db.query(func.count(Order.id)).filter(
                Order.status.in_([
                    OrderStatus.ASSIGNED.value, OrderStatus.ACCEPTED.value,
                    OrderStatus.REACHED_SHOP.value, OrderStatus.PICKED_UP.value,
                    OrderStatus.OUT_FOR_DELIVERY.value, OrderStatus.REACHED_CUSTOMER.value,
                ])
            ).scalar() or 0,
            "unassigned_orders": db.query(func.count(Order.id)).filter(
                Order.assigned_driver_id.is_(None),
                Order.status.in_([OrderStatus.CONFIRMED.value, OrderStatus.AWAITING_DRIVER.value]),
            ).scalar() or 0,
            "completed_deliveries": db.query(func.count(Order.id)).filter(
                Order.status == OrderStatus.DELIVERED.value
            ).scalar() or 0,
            "failed_deliveries": db.query(func.count(Order.id)).filter(
                Order.status == OrderStatus.DELIVERY_FAILED.value
            ).scalar() or 0,
            "total_revenue": round(float(
                db.query(func.coalesce(func.sum(Order.total_amount), 0.0))
                .filter(Order.status == OrderStatus.DELIVERED.value)
                .scalar() or 0.0
            ), 2),
            "driver_earnings": round(float(
                db.query(func.coalesce(func.sum(DriverEarning.total_earning), 0.0)).scalar() or 0.0
            ), 2),
            "pending_payouts": round(float(
                db.query(func.coalesce(func.sum(Payout.amount), 0.0))
                .filter(Payout.status.in_([PayoutStatus.PENDING.value, PayoutStatus.APPROVED.value]))
                .scalar() or 0.0
            ), 2),
        },
        "integrations": settings.integration_status(),
        "redis_connected": hub.redis_connected,
    }


# --- Unit 1: Shop Control ---

@router.get("/shops")
def admin_list_shops(
    approval_status: Optional[str] = None,
    q: Optional[str] = None,
    principal: CurrentPrincipal = Depends(require_permission("shops.read")),
    db: Session = Depends(get_db),
):
    query = db.query(ShopProfile)
    if approval_status:
        query = query.filter(ShopProfile.approval_status == approval_status)
    if q:
        like = f"%{q}%"
        query = query.filter(ShopProfile.shop_name.ilike(like) | ShopProfile.city.ilike(like) | ShopProfile.owner_name.ilike(like))
    shops = query.order_by(ShopProfile.created_at.desc()).all()
    return [
        {
            "id": s.id,
            "shop_name": s.shop_name,
            "owner_name": s.owner_name,
            "mobile_number": s.mobile_number,
            "email": s.email,
            "business_type": s.business_type,
            "full_address": s.full_address,
            "city": s.city,
            "state": s.state,
            "pin_code": s.pin_code,
            "latitude": s.latitude,
            "longitude": s.longitude,
            "daily_supply_capacity": s.daily_supply_capacity,
            "gst_number": s.gst_number,
            "approval_status": s.approval_status,
            "rejection_reason": s.rejection_reason,
            "is_active": s.is_active,
            "max_connected_drivers": s.max_connected_drivers,
            "documents_count": db.query(func.count(RegistrationDocument.id)).filter(
                RegistrationDocument.owner_type == "SHOP", RegistrationDocument.owner_id == s.id
            ).scalar() or 0,
            "created_at": s.created_at.isoformat(),
        }
        for s in shops
    ]


@router.post("/shops/{shop_id}/decision")
def admin_decide_shop(
    shop_id: str,
    payload: ApprovalDecision,
    principal: CurrentPrincipal = Depends(require_permission("shops.verify")),
    db: Session = Depends(get_db),
):
    shop = db.query(ShopProfile).filter(ShopProfile.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    user = db.query(User).filter(User.id == shop.owner_user_id).first()
    prev = shop.approval_status
    decision = payload.decision.upper()
    now = datetime.now(timezone.utc)

    if decision == "APPROVE":
        shop.approval_status = ApprovalStatus.APPROVED.value
        shop.is_active = True
        shop.approved_at = now
        shop.approved_by = principal.user.id
        shop.rejection_reason = None
        if user:
            user.account_status = AccountStatus.ACTIVE.value
    elif decision == "REJECT":
        shop.approval_status = ApprovalStatus.REJECTED.value
        shop.rejection_reason = payload.reason
        if user:
            user.account_status = AccountStatus.REJECTED.value
    elif decision == "SUSPEND":
        shop.approval_status = ApprovalStatus.SUSPENDED.value
        shop.is_active = False
        shop.rejection_reason = payload.reason
        if user:
            user.account_status = AccountStatus.SUSPENDED.value
    elif decision == "REACTIVATE":
        shop.approval_status = ApprovalStatus.APPROVED.value
        shop.is_active = True
        if user:
            user.account_status = AccountStatus.ACTIVE.value
    else:
        raise HTTPException(status_code=400, detail="Invalid decision")

    record_verification(
        db, entity_type="SHOP", entity_id=shop.id, previous_status=prev,
        new_status=shop.approval_status, reason=payload.reason, reviewed_by=principal.user.id,
    )
    write_audit_log(
        db, action=f"SHOP_{decision}", entity_type="SHOP", entity_id=shop.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        previous_value={"approval_status": prev}, new_value={"approval_status": shop.approval_status},
        reason=payload.reason,
    )
    notify_user(
        db, user_id=shop.owner_user_id,
        title=f"Shop Registration {decision.title()}",
        message=f"{shop.shop_name} status is now {shop.approval_status}." + (f" Reason: {payload.reason}" if payload.reason else ""),
        category="VERIFICATION", entity_type="SHOP", entity_id=shop.id,
    )
    db.commit()
    return {"id": shop.id, "approval_status": shop.approval_status}


# --- Unit 2: Driver Control ---

@router.get("/drivers")
def admin_list_drivers(
    approval_status: Optional[str] = None,
    q: Optional[str] = None,
    principal: CurrentPrincipal = Depends(require_permission("drivers.read")),
    db: Session = Depends(get_db),
):
    query = db.query(DriverProfile)
    if approval_status:
        query = query.filter(DriverProfile.approval_status == approval_status)
    if q:
        like = f"%{q}%"
        query = query.filter(DriverProfile.full_name.ilike(like) | DriverProfile.city.ilike(like) | DriverProfile.mobile_number.ilike(like))
    drivers = query.order_by(DriverProfile.created_at.desc()).all()
    return [
        {
            "id": d.id,
            "full_name": d.full_name,
            "mobile_number": d.mobile_number,
            "email": d.email,
            "city": d.city,
            "state": d.state,
            "employment_type": d.employment_type,
            "license_number": d.license_number,
            "document_match": check_license_vehicle_match(
                d.license_number,
                d.vehicles[0].registration_number if d.vehicles else None,
            ),
            "availability_status": d.availability_status,
            "is_sharing_location": d.is_sharing_location,
            "current_lat": d.current_lat,
            "current_lng": d.current_lng,
            "last_location_at": d.last_location_at.isoformat() if d.last_location_at else None,
            "approval_status": d.approval_status,
            "rejection_reason": d.rejection_reason,
            "is_active": d.is_active,
            "rating_avg": d.rating_avg,
            "max_connected_shops": d.max_connected_shops,
            "vehicles": [
                {"vehicle_type": v.vehicle_type, "registration_number": v.registration_number, "capacity_cans": v.capacity_cans}
                for v in d.vehicles
            ],
            "documents_count": db.query(func.count(RegistrationDocument.id)).filter(
                RegistrationDocument.owner_type == "DRIVER", RegistrationDocument.owner_id == d.id
            ).scalar() or 0,
            "created_at": d.created_at.isoformat(),
        }
        for d in drivers
    ]


@router.post("/drivers/{driver_id}/decision")
def admin_decide_driver(
    driver_id: str,
    payload: ApprovalDecision,
    principal: CurrentPrincipal = Depends(require_permission("drivers.verify")),
    db: Session = Depends(get_db),
):
    drv = db.query(DriverProfile).filter(DriverProfile.id == driver_id).first()
    if not drv:
        raise HTTPException(status_code=404, detail="Driver not found")
    user = db.query(User).filter(User.id == drv.user_id).first()
    prev = drv.approval_status
    decision = payload.decision.upper()
    now = datetime.now(timezone.utc)

    if decision == "APPROVE":
        drv.approval_status = ApprovalStatus.APPROVED.value
        drv.is_active = True
        drv.approved_at = now
        drv.approved_by = principal.user.id
        drv.rejection_reason = None
        if user:
            user.account_status = AccountStatus.ACTIVE.value
    elif decision == "REJECT":
        drv.approval_status = ApprovalStatus.REJECTED.value
        drv.rejection_reason = payload.reason
        if user:
            user.account_status = AccountStatus.REJECTED.value
    elif decision == "SUSPEND":
        drv.approval_status = ApprovalStatus.SUSPENDED.value
        drv.is_active = False
        drv.availability_status = DriverAvailability.OFFLINE.value
        drv.is_sharing_location = False
        drv.rejection_reason = payload.reason
        if user:
            user.account_status = AccountStatus.SUSPENDED.value
    elif decision == "REACTIVATE":
        drv.approval_status = ApprovalStatus.APPROVED.value
        drv.is_active = True
        if user:
            user.account_status = AccountStatus.ACTIVE.value
    else:
        raise HTTPException(status_code=400, detail="Invalid decision")

    record_verification(
        db, entity_type="DRIVER", entity_id=drv.id, previous_status=prev,
        new_status=drv.approval_status, reason=payload.reason, reviewed_by=principal.user.id,
    )
    write_audit_log(
        db, action=f"DRIVER_{decision}", entity_type="DRIVER", entity_id=drv.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        previous_value={"approval_status": prev}, new_value={"approval_status": drv.approval_status},
        reason=payload.reason,
    )
    notify_user(
        db, user_id=drv.user_id,
        title=f"Driver Registration {decision.title()}",
        message=f"Your delivery partner account status is now {drv.approval_status}.",
        category="VERIFICATION", entity_type="DRIVER", entity_id=drv.id,
    )
    db.commit()
    return {"id": drv.id, "approval_status": drv.approval_status}


# --- Unit 3: Shop-Driver Connection Control ---

@router.get("/connections")
def admin_list_connections(principal: CurrentPrincipal = Depends(require_permission("connections.manage")), db: Session = Depends(get_db)):
    rows = (
        db.query(ShopDriverConnection, ShopProfile.shop_name, DriverProfile.full_name)
        .join(ShopProfile, ShopProfile.id == ShopDriverConnection.shop_id)
        .join(DriverProfile, DriverProfile.id == ShopDriverConnection.driver_id)
        .order_by(ShopDriverConnection.updated_at.desc())
        .all()
    )
    return [
        {
            "id": c.id,
            "shop_id": c.shop_id,
            "shop_name": sname,
            "driver_id": c.driver_id,
            "driver_name": dname,
            "initiated_by": c.initiated_by,
            "status": c.status,
            "connected_at": c.connected_at.isoformat() if c.connected_at else None,
        }
        for c, sname, dname in rows
    ]


@router.post("/connections", status_code=201)
def admin_connect_shop_driver(
    payload: AdminConnectRequest,
    principal: CurrentPrincipal = Depends(require_permission("connections.manage")),
    db: Session = Depends(get_db),
):
    existing = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.shop_id == payload.shop_id,
        ShopDriverConnection.driver_id == payload.driver_id,
    ).first()
    now = datetime.now(timezone.utc)
    if existing:
        existing.status = ConnectionStatus.CONNECTED.value
        existing.connected_at = now
        existing.approved_by_admin = principal.user.id
        conn = existing
    else:
        conn = ShopDriverConnection(
            shop_id=payload.shop_id, driver_id=payload.driver_id,
            initiated_by="ADMIN", status=ConnectionStatus.CONNECTED.value,
            connected_at=now, approved_by_admin=principal.user.id, notes=payload.notes,
        )
        db.add(conn)
    write_audit_log(
        db, action="ADMIN_CONNECTION_CREATED", entity_type="CONNECTION", entity_id=payload.shop_id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"shop_id": payload.shop_id, "driver_id": payload.driver_id},
    )
    db.commit()
    return {"id": conn.id, "status": conn.status}


@router.delete("/connections/{conn_id}")
def admin_disconnect(
    conn_id: str,
    principal: CurrentPrincipal = Depends(require_permission("connections.manage")),
    db: Session = Depends(get_db),
):
    conn = db.query(ShopDriverConnection).filter(ShopDriverConnection.id == conn_id).first()
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found")
    conn.status = ConnectionStatus.DISCONNECTED.value
    db.commit()
    return {"id": conn.id, "status": conn.status}


# --- Unit 4 & 5: Order Control & Live Operations ---

@router.get("/orders")
def admin_list_orders(
    status_filter: Optional[str] = Query(None, alias="status"),
    q: Optional[str] = None,
    principal: CurrentPrincipal = Depends(require_permission("orders.read")),
    db: Session = Depends(get_db),
):
    query = db.query(Order)
    if status_filter:
        query = query.filter(Order.status == status_filter)
    if q:
        query = query.filter(Order.order_number.ilike(f"%{q}%") | Order.city.ilike(f"%{q}%"))
    orders = query.order_by(Order.created_at.desc()).limit(200).all()
    out = []
    for o in orders:
        shop = db.query(ShopProfile.shop_name).filter(ShopProfile.id == o.shop_id).first()
        drv = db.query(DriverProfile.full_name).filter(DriverProfile.id == o.assigned_driver_id).first() if o.assigned_driver_id else None
        cust = db.query(Customer.full_name, Customer.phone).filter(Customer.id == o.customer_id).first()
        out.append({
            "id": o.id,
            "order_number": o.order_number,
            "tracking_token": o.tracking_token,
            "shop_id": o.shop_id,
            "shop_name": shop[0] if shop else None,
            "customer_name": cust[0] if cust else None,
            "customer_phone": cust[1] if cust else None,
            "driver_id": o.assigned_driver_id,
            "driver_name": drv[0] if drv else None,
            "status": o.status,
            "payment_status": o.payment_status,
            "payment_method": o.payment_method,
            "total_cans_qty": o.total_cans_qty,
            "total_amount": o.total_amount,
            "city": o.city,
            "needs_admin_assistance": o.needs_admin_assistance,
            "created_at": o.created_at.isoformat(),
        })
    return out


@router.post("/orders/{order_id}/assign")
def admin_assign_driver(
    order_id: str,
    payload: AdminOrderAssignRequest,
    principal: CurrentPrincipal = Depends(require_permission("orders.assign")),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id).with_for_update().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    drv = db.query(DriverProfile).filter(DriverProfile.id == payload.driver_id).first()
    if not drv:
        raise HTTPException(status_code=404, detail="Driver not found")

    db.query(DeliveryAssignment).filter(
        DeliveryAssignment.order_id == order.id, DeliveryAssignment.is_active.is_(True)
    ).update({"is_active": False, "status": DeliveryStatus.CANCELLED.value})

    _, _, _, est_earn, _ = estimate_driver_earning(db, order)
    db.add(
        DeliveryAssignment(
            order_id=order.id, driver_id=drv.id, assigned_by=principal.user.id,
            assignment_type="ADMIN", status=DeliveryStatus.ASSIGNED.value,
            is_active=True, estimated_earning=est_earn,
        )
    )
    prev = order.status
    order.assigned_driver_id = drv.id
    order.status = OrderStatus.ASSIGNED.value
    order.needs_admin_assistance = False
    db.add(
        DeliveryStatusHistory(
            order_id=order.id, previous_status=prev, new_status=OrderStatus.ASSIGNED.value,
            changed_by=principal.user.id, note=payload.reason or f"Admin assigned driver {drv.full_name}",
        )
    )
    write_audit_log(
        db, action="ADMIN_ORDER_ASSIGNED", entity_type="ORDER", entity_id=order.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"driver_id": drv.id, "driver_name": drv.full_name}, reason=payload.reason,
    )
    notify_user(
        db, user_id=drv.user_id,
        title="Admin Assigned Delivery",
        message=f"You were assigned order {order.order_number} by JalGo Operations.",
        category="DELIVERY", entity_type="ORDER", entity_id=order.id,
    )
    db.commit()
    hub.publish_sync(f"shop:{order.shop_id}", {"event": "order_updated", "data": {"order_id": order.id, "status": order.status}})
    return {"order_id": order.id, "assigned_driver_id": drv.id, "status": order.status}


@router.get("/live")
def admin_live_operations(principal: CurrentPrincipal = Depends(require_permission("operations.live")), db: Session = Depends(get_db)):
    active_drivers = (
        db.query(DriverProfile)
        .filter(DriverProfile.is_sharing_location.is_(True), DriverProfile.current_lat.isnot(None))
        .all()
    )
    active_orders = (
        db.query(Order)
        .filter(Order.status.in_([
            OrderStatus.CONFIRMED.value, OrderStatus.AWAITING_DRIVER.value,
            OrderStatus.ASSIGNED.value, OrderStatus.ACCEPTED.value,
            OrderStatus.REACHED_SHOP.value, OrderStatus.PICKED_UP.value,
            OrderStatus.OUT_FOR_DELIVERY.value, OrderStatus.REACHED_CUSTOMER.value,
        ]))
        .order_by(Order.updated_at.desc())
        .all()
    )
    return {
        "drivers": [
            {
                "driver_id": d.id,
                "full_name": d.full_name,
                "mobile_number": d.mobile_number,
                "availability_status": d.availability_status,
                "latitude": d.current_lat,
                "longitude": d.current_lng,
                "accuracy_meters": d.current_accuracy_m,
                "last_location_at": d.last_location_at.isoformat() if d.last_location_at else None,
            }
            for d in active_drivers
        ],
        "active_orders": [
            {
                "id": o.id,
                "order_number": o.order_number,
                "status": o.status,
                "shop_id": o.shop_id,
                "assigned_driver_id": o.assigned_driver_id,
                "delivery_lat": o.delivery_lat,
                "delivery_lng": o.delivery_lng,
                "delivery_address": o.delivery_address_text,
                "needs_admin_assistance": o.needs_admin_assistance,
                "updated_at": o.updated_at.isoformat(),
            }
            for o in active_orders
        ],
    }


# --- Unit 6: Financial Control ---

@router.get("/finance/commissions")
def list_commission_rules(principal: CurrentPrincipal = Depends(require_permission("finance.read")), db: Session = Depends(get_db)):
    rows = db.query(CommissionRule).order_by(CommissionRule.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "scope": r.scope,
            "shop_id": r.shop_id,
            "platform_commission_percent": r.platform_commission_percent,
            "driver_base_pay": r.driver_base_pay,
            "driver_per_can_pay": r.driver_per_can_pay,
            "driver_commission_percent": r.driver_commission_percent,
            "delivery_charge_default": r.delivery_charge_default,
            "is_active": r.is_active,
        }
        for r in rows
    ]


@router.post("/finance/commissions", status_code=201)
def create_commission_rule(
    payload: CommissionRuleInput,
    principal: CurrentPrincipal = Depends(require_permission("finance.manage")),
    db: Session = Depends(get_db),
):
    rule = CommissionRule(**payload.model_dump())
    db.add(rule)
    write_audit_log(
        db, action="COMMISSION_RULE_CREATED", entity_type="COMMISSION_RULE",
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value=payload.model_dump(),
    )
    db.commit()
    db.refresh(rule)
    return {"id": rule.id, "name": rule.name}


@router.get("/finance/payments")
def admin_list_payments(principal: CurrentPrincipal = Depends(require_permission("finance.read")), db: Session = Depends(get_db)):
    rows = db.query(Payment).order_by(Payment.created_at.desc()).limit(200).all()
    return [
        {
            "id": p.id, "order_id": p.order_id, "shop_id": p.shop_id,
            "payment_method": p.payment_method, "amount": p.amount,
            "status": p.status, "provider": p.provider,
            "provider_payment_id": p.provider_payment_id,
            "webhook_verified": p.webhook_verified,
            "paid_at": p.paid_at.isoformat() if p.paid_at else None,
            "created_at": p.created_at.isoformat(),
        }
        for p in rows
    ]


@router.post("/finance/payouts", status_code=201)
def admin_create_payout(
    payload: PayoutCreateInput,
    principal: CurrentPrincipal = Depends(require_permission("finance.manage")),
    db: Session = Depends(get_db),
):
    payout = Payout(
        driver_id=payload.driver_id,
        amount=payload.amount,
        status=PayoutStatus.APPROVED.value,
        reference_number=payload.reference_number,
        approved_by=principal.user.id,
        approved_at=datetime.now(timezone.utc),
        notes=payload.notes,
    )
    db.add(payout)
    db.flush()
    write_audit_log(
        db, action="PAYOUT_APPROVED", entity_type="PAYOUT", entity_id=payout.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"driver_id": payload.driver_id, "amount": payload.amount},
    )
    db.commit()
    return {"id": payout.id, "status": payout.status}


@router.post("/finance/payouts/{payout_id}/mark-paid")
def admin_mark_payout_paid(
    payout_id: str,
    principal: CurrentPrincipal = Depends(require_permission("finance.manage")),
    db: Session = Depends(get_db),
):
    payout = db.query(Payout).filter(Payout.id == payout_id).first()
    if not payout:
        raise HTTPException(status_code=404, detail="Payout not found")
    payout.status = PayoutStatus.PAID.value
    payout.paid_at = datetime.now(timezone.utc)
    db.query(DriverEarning).filter(
        DriverEarning.driver_id == payout.driver_id, DriverEarning.status.in_(["PENDING", "APPROVED"])
    ).update({"status": "PAID", "payout_id": payout.id})
    db.commit()
    return {"id": payout.id, "status": payout.status}


@router.post("/finance/refunds", status_code=201)
def admin_create_refund(
    payload: RefundInput,
    principal: CurrentPrincipal = Depends(require_permission("finance.manage")),
    db: Session = Depends(get_db),
):
    payment = db.query(Payment).filter(Payment.id == payload.payment_id).first()
    if not payment:
        raise HTTPException(status_code=404, detail="Payment not found")
    refund = Refund(
        payment_id=payment.id, order_id=payment.order_id, amount=payload.amount,
        reason=payload.reason, status="APPROVED", processed_by=principal.user.id,
        processed_at=datetime.now(timezone.utc),
    )
    db.add(refund)
    payment.status = PaymentStatus.REFUNDED.value if payload.amount >= payment.amount else PaymentStatus.PARTIALLY_REFUNDED.value
    db.commit()
    return {"id": refund.id, "status": refund.status}


# --- Unit 7: Dynamic Configuration ---

@router.get("/config/settings")
def list_admin_settings(principal: CurrentPrincipal = Depends(require_admin), db: Session = Depends(get_db)):
    return {
        "admin_settings": [
            {"key": s.key, "value": s.value, "description": s.description}
            for s in db.query(AdminSetting).all()
        ],
        "website_settings": [
            {"key": w.key, "value": w.value}
            for w in db.query(WebsiteSetting).all()
        ],
        "registration_fields": [
            {
                "id": r.id, "target_type": r.target_type, "field_key": r.field_key,
                "label": r.label, "field_type": r.field_type, "is_required": r.is_required,
                "is_active": r.is_active, "display_order": r.display_order,
            }
            for r in db.query(RegistrationSetting).order_by(RegistrationSetting.display_order).all()
        ],
    }


@router.put("/config/admin-settings/{key}")
def update_admin_setting(
    key: str,
    payload: SettingUpdate,
    principal: CurrentPrincipal = Depends(require_permission("config.manage")),
    db: Session = Depends(get_db),
):
    setting = db.query(AdminSetting).filter(AdminSetting.key == key).first()
    prev = setting.value if setting else None
    if not setting:
        setting = AdminSetting(key=key, value=payload.value, description=payload.description, updated_by=principal.user.id)
        db.add(setting)
    else:
        setting.value = payload.value
        if payload.description is not None:
            setting.description = payload.description
        setting.updated_by = principal.user.id
    write_audit_log(
        db, action="ADMIN_SETTING_UPDATED", entity_type="ADMIN_SETTING", entity_id=key,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        previous_value=prev, new_value=payload.value,
    )
    db.commit()
    return {"key": key, "value": setting.value}


@router.put("/config/website-settings/{key}")
def update_website_setting(
    key: str,
    payload: SettingUpdate,
    principal: CurrentPrincipal = Depends(require_permission("config.manage")),
    db: Session = Depends(get_db),
):
    row = db.query(WebsiteSetting).filter(WebsiteSetting.key == key).first()
    if not row:
        row = WebsiteSetting(key=key, value=payload.value, updated_by=principal.user.id)
        db.add(row)
    else:
        row.value = payload.value
        row.updated_by = principal.user.id
    db.commit()
    return {"key": key, "value": row.value}


@router.post("/config/service-areas", status_code=201)
def create_service_area(
    payload: ServiceAreaInput,
    principal: CurrentPrincipal = Depends(require_permission("config.manage")),
    db: Session = Depends(get_db),
):
    area = ServiceArea(**payload.model_dump())
    db.add(area)
    db.commit()
    db.refresh(area)
    return {"id": area.id, "name": area.name}


@router.post("/config/categories", status_code=201)
def create_product_category(
    payload: CategoryInput,
    principal: CurrentPrincipal = Depends(require_permission("config.manage")),
    db: Session = Depends(get_db),
):
    cat = ProductCategory(**payload.model_dump())
    db.add(cat)
    db.commit()
    return {"id": cat.id, "name": cat.name}


@router.post("/config/registration-fields", status_code=201)
def create_registration_field(
    payload: RegistrationFieldInput,
    principal: CurrentPrincipal = Depends(require_permission("config.manage")),
    db: Session = Depends(get_db),
):
    field = RegistrationSetting(**payload.model_dump())
    db.add(field)
    db.commit()
    return {"id": field.id, "field_key": field.field_key}


# --- Unit 8: Admin Staff & Permissions ---

@router.get("/staff")
def list_admin_staff(principal: CurrentPrincipal = Depends(require_permission("admin_users.manage")), db: Session = Depends(get_db)):
    rows = (
        db.query(User, Role.code)
        .join(UserRoleAssignment, UserRoleAssignment.user_id == User.id)
        .join(Role, Role.id == UserRoleAssignment.role_id)
        .filter(Role.code.in_(ADMIN_ROLES))
        .all()
    )
    return [
        {
            "id": u.id, "full_name": u.full_name, "email": u.email,
            "phone": u.phone, "role": rcode, "account_status": u.account_status,
        }
        for u, rcode in rows
    ]


@router.post("/staff", status_code=201)
def create_admin_staff(
    payload: AdminStaffCreate,
    principal: CurrentPrincipal = Depends(require_permission("admin_users.manage")),
    db: Session = Depends(get_db),
):
    if payload.role_code not in ADMIN_ROLES:
        raise HTTPException(status_code=400, detail="Invalid admin role code")
    if db.query(User).filter((User.phone == payload.phone) | (User.email == payload.email.lower())).first():
        raise HTTPException(status_code=409, detail="Email or phone already exists")
    user = User(
        full_name=payload.full_name, email=payload.email.lower(), phone=payload.phone,
        password_hash=hash_password(payload.password), account_status=AccountStatus.ACTIVE.value,
        is_email_verified=True, is_phone_verified=True,
    )
    db.add(user)
    db.flush()
    role = get_role_by_code(db, payload.role_code)
    db.add(UserRoleAssignment(
        user_id=user.id, role_id=role.id, assigned_by=principal.user.id,
        custom_permissions=payload.custom_permissions or None,
        revoked_permissions=payload.revoked_permissions or None,
    ))
    write_audit_log(
        db, action="ADMIN_USER_CREATED", entity_type="USER", entity_id=user.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"email": user.email, "role": payload.role_code},
    )
    db.commit()
    return {"id": user.id, "role": payload.role_code}


# --- Complaints ---

@router.get("/complaints")
def admin_list_complaints(principal: CurrentPrincipal = Depends(require_permission("support.manage")), db: Session = Depends(get_db)):
    rows = db.query(Complaint).order_by(Complaint.created_at.desc()).all()
    return [
        {
            "id": c.id, "raised_by_role": c.raised_by_role, "category": c.category,
            "subject": c.subject, "description": c.description, "status": c.status,
            "resolution_notes": c.resolution_notes, "created_at": c.created_at.isoformat(),
        }
        for c in rows
    ]


@router.post("/complaints/{complaint_id}/resolve")
def admin_resolve_complaint(
    complaint_id: str,
    payload: ComplaintResolveInput,
    principal: CurrentPrincipal = Depends(require_permission("support.manage")),
    db: Session = Depends(get_db),
):
    c = db.query(Complaint).filter(Complaint.id == complaint_id).first()
    if not c:
        raise HTTPException(status_code=404, detail="Complaint not found")
    c.status = payload.status
    c.resolution_notes = payload.resolution_notes
    c.resolved_by = principal.user.id
    c.resolved_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": c.id, "status": c.status}


# --- Unit 9: CSV & PDF Reports ---

@router.get("/reports/{report_type}")
def export_report(
    report_type: str,  # orders | shops | drivers
    fmt: str = Query("csv", alias="format"),
    principal: CurrentPrincipal = Depends(require_permission("reports.export")),
    db: Session = Depends(get_db),
):
    rows: list[list[str]] = []
    headers: list[str] = []
    if report_type == "orders":
        headers = ["Order Number", "Status", "Payment Status", "Cans", "Total INR", "City", "Created At"]
        for o in db.query(Order).order_by(Order.created_at.desc()).all():
            rows.append([o.order_number, o.status, o.payment_status, str(o.total_cans_qty), f"{o.total_amount:.2f}", o.city, o.created_at.isoformat()])
    elif report_type == "shops":
        headers = ["Shop Name", "Owner", "Phone", "City", "Approval Status", "Daily Capacity"]
        for s in db.query(ShopProfile).order_by(ShopProfile.created_at.desc()).all():
            rows.append([s.shop_name, s.owner_name, s.mobile_number, s.city, s.approval_status, str(s.daily_supply_capacity)])
    elif report_type == "drivers":
        headers = ["Driver Name", "Phone", "City", "Approval Status", "Availability", "Rating"]
        for d in db.query(DriverProfile).order_by(DriverProfile.created_at.desc()).all():
            rows.append([d.full_name, d.mobile_number, d.city, d.approval_status, d.availability_status, str(d.rating_avg)])
    else:
        raise HTTPException(status_code=400, detail="report_type must be orders, shops, or drivers")

    if fmt.lower() == "pdf":
        buf = io.BytesIO()
        c = canvas.Canvas(buf, pagesize=A4)
        _, h = A4
        y = h - 45
        c.setFont("Helvetica-Bold", 14)
        c.drawString(40, y, f"JalGo {report_type.title()} Report")
        y -= 24
        c.setFont("Helvetica-Bold", 8)
        c.drawString(40, y, " | ".join(headers))
        y -= 14
        c.setFont("Helvetica", 8)
        for r in rows[:45]:
            c.drawString(40, y, " | ".join(r)[:110])
            y -= 12
            if y < 50:
                c.showPage()
                y = h - 45
        c.save()
        buf.seek(0)
        return StreamingResponse(
            buf, media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="jalgo_{report_type}.pdf"'},
        )

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(headers)
    writer.writerows(rows)
    out.seek(0)
    return StreamingResponse(
        iter([out.getvalue()]), media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="jalgo_{report_type}.csv"'},
    )


# --- Unit 10: Audit Logs ---

@router.get("/audit-logs")
def list_audit_logs(
    limit: int = Query(100, le=500),
    principal: CurrentPrincipal = Depends(require_permission("audit.read")),
    db: Session = Depends(get_db),
):
    rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "actor_user_id": l.actor_user_id,
            "actor_role": l.actor_role,
            "action": l.action,
            "entity_type": l.entity_type,
            "entity_id": l.entity_id,
            "previous_value": l.previous_value,
            "new_value": l.new_value,
            "reason": l.reason,
            "ip_address": l.ip_address,
            "created_at": l.created_at.isoformat(),
        }
        for l in rows
    ]
