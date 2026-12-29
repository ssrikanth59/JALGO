from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.constants import (
    ApprovalStatus,
    ConnectionStatus,
    DeliveryStatus,
    DriverAvailability,
    OrderStatus,
    StockTxnType,
    VALID_DELIVERY_TRANSITIONS,
)
from app.database.session import get_db
from app.models.actors import DriverProfile, DriverVehicle, ShopDriverConnection, ShopProfile
from app.models.catalog import Inventory, StockTransaction
from app.models.finance import DriverEarning, Payout
from app.models.orders import (
    DeliveryAssignment,
    DeliveryLocation,
    DeliveryProof,
    DeliveryStatusHistory,
    Order,
)
from app.models.platform import Attendance, Complaint, Review
from app.permissions.dependencies import CurrentPrincipal, require_driver_profile
from app.services.audit import notify_user
from app.services.earnings import create_earning_for_delivered_order, estimate_driver_earning
from app.services.geo import haversine_meters, validate_coordinates
from app.websocket.manager import hub

router = APIRouter(prefix="/driver", tags=["Delivery Partner Dashboard"])


class DriverProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    emergency_contact_name: Optional[str] = None
    emergency_contact_phone: Optional[str] = None
    preferred_location: Optional[str] = None
    preferred_service_areas: Optional[list[str]] = None
    working_hours: Optional[dict] = None
    max_daily_deliveries: Optional[int] = None
    license_number: Optional[str] = None


class AvailabilityUpdate(BaseModel):
    availability_status: str  # ONLINE | OFFLINE | AVAILABLE | BUSY | ON_BREAK | ON_LEAVE
    active_service_zone: Optional[str] = None
    action: Optional[str] = None  # START_SHIFT | END_SHIFT


class LocationUpdateRequest(BaseModel):
    latitude: float
    longitude: float
    accuracy_meters: Optional[float] = None
    speed_mps: Optional[float] = None
    heading: Optional[float] = None
    order_id: Optional[str] = None
    source: str = "DEVICE_GPS"


class LocationSharingToggle(BaseModel):
    enabled: bool
    consent_confirmed: bool = False


class StatusTransitionRequest(BaseModel):
    new_status: str
    note: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    recipient_name: Optional[str] = None
    empty_cans_returned: int = 0
    failure_reason: Optional[str] = None


class ShopConnectionRequest(BaseModel):
    shop_id: str
    notes: Optional[str] = None


class DriverComplaintCreate(BaseModel):
    category: str = "OTHER"
    subject: str
    description: str
    order_id: Optional[str] = None


def _get_driver(db: Session, driver_id: str) -> DriverProfile:
    drv = db.query(DriverProfile).filter(DriverProfile.id == driver_id).first()
    if not drv:
        raise HTTPException(status_code=404, detail="Driver profile not found")
    return drv


def _serialize_job(db: Session, order: Order, assignment: Optional[DeliveryAssignment] = None) -> dict:
    shop = db.query(ShopProfile).filter(ShopProfile.id == order.shop_id).first()
    _, _, _, est_earn, _ = estimate_driver_earning(db, order)
    return {
        "order_id": order.id,
        "order_number": order.order_number,
        "status": order.status,
        "assignment_id": assignment.id if assignment else None,
        "assignment_status": assignment.status if assignment else None,
        "total_cans_qty": order.total_cans_qty,
        "total_amount": order.total_amount,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "estimated_earning": assignment.estimated_earning if assignment else est_earn,
        "pickup": {
            "shop_id": shop.id,
            "shop_name": shop.shop_name,
            "address": shop.full_address,
            "city": shop.city,
            "latitude": shop.latitude,
            "longitude": shop.longitude,
            "phone": shop.mobile_number,
        } if shop else None,
        "destination": {
            "full_address": order.delivery_address_text,
            "locality": order.locality,
            "city": order.city,
            "pin_code": order.pin_code,
            "latitude": order.delivery_lat,
            "longitude": order.delivery_lng,
        },
        "items": [
            {"product_name": it.product_name, "size_label": it.size_label, "quantity": it.quantity}
            for it in order.items
        ],
        "created_at": order.created_at.isoformat() if order.created_at else None,
    }


@router.get("/overview")
def driver_overview(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    drv = _get_driver(db, principal.driver_id)
    now = datetime.now(timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)

    assigned_jobs = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id,
        DeliveryAssignment.is_active.is_(True),
        DeliveryAssignment.status.in_([
            DeliveryStatus.ASSIGNED.value, DeliveryStatus.ACCEPTED.value,
            DeliveryStatus.REACHED_SHOP.value, DeliveryStatus.PICKED_UP.value,
            DeliveryStatus.OUT_FOR_DELIVERY.value, DeliveryStatus.REACHED_CUSTOMER.value,
        ]),
    ).scalar() or 0

    completed_jobs = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.status == DeliveryStatus.DELIVERED.value
    ).scalar() or 0
    failed_jobs = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.status == DeliveryStatus.DELIVERY_FAILED.value
    ).scalar() or 0
    today_deliveries = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id,
        DeliveryAssignment.status == DeliveryStatus.DELIVERED.value,
        DeliveryAssignment.completed_at >= today_start,
    ).scalar() or 0

    connected_shop_ids = [
        c.shop_id for c in db.query(ShopDriverConnection).filter(
            ShopDriverConnection.driver_id == drv.id,
            ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
        ).all()
    ]
    available_jobs = 0
    if connected_shop_ids:
        available_jobs = db.query(func.count(Order.id)).filter(
            Order.shop_id.in_(connected_shop_ids),
            Order.status == OrderStatus.AWAITING_DRIVER.value,
            Order.assigned_driver_id.is_(None),
        ).scalar() or 0

    def earn_since(dt: datetime) -> float:
        return round(float(
            db.query(func.coalesce(func.sum(DriverEarning.total_earning), 0.0))
            .filter(DriverEarning.driver_id == drv.id, DriverEarning.earned_at >= dt)
            .scalar() or 0.0
        ), 2)

    return {
        "driver_name": drv.full_name,
        "approval_status": drv.approval_status,
        "availability_status": drv.availability_status,
        "is_sharing_location": drv.is_sharing_location,
        "last_location_at": drv.last_location_at.isoformat() if drv.last_location_at else None,
        "metrics": {
            "todays_deliveries": today_deliveries,
            "assigned_jobs": assigned_jobs,
            "available_jobs": available_jobs,
            "completed_jobs": completed_jobs,
            "failed_deliveries": failed_jobs,
            "daily_earnings": earn_since(today_start),
            "weekly_earnings": earn_since(week_ago),
            "monthly_earnings": earn_since(month_ago),
        },
    }


# --- Unit 1: Profile ---

@router.get("/profile")
def get_driver_profile(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    drv = _get_driver(db, principal.driver_id)
    return {
        "id": drv.id,
        "full_name": drv.full_name,
        "mobile_number": drv.mobile_number,
        "email": drv.email,
        "address": drv.address,
        "city": drv.city,
        "state": drv.state,
        "pin_code": drv.pin_code,
        "emergency_contact_name": drv.emergency_contact_name,
        "emergency_contact_phone": drv.emergency_contact_phone,
        "employment_type": drv.employment_type,
        "working_hours": drv.working_hours,
        "preferred_location": drv.preferred_location,
        "preferred_service_areas": drv.preferred_service_areas,
        "max_daily_deliveries": drv.max_daily_deliveries,
        "experience_years": drv.experience_years,
        "license_number": drv.license_number,
        "availability_status": drv.availability_status,
        "is_sharing_location": drv.is_sharing_location,
        "current_lat": drv.current_lat,
        "current_lng": drv.current_lng,
        "last_location_at": drv.last_location_at.isoformat() if drv.last_location_at else None,
        "approval_status": drv.approval_status,
        "rejection_reason": drv.rejection_reason,
        "rating_avg": drv.rating_avg,
        "vehicles": [
            {
                "id": v.id,
                "vehicle_type": v.vehicle_type,
                "registration_number": v.registration_number,
                "capacity_cans": v.capacity_cans,
                "model_name": v.model_name,
            }
            for v in drv.vehicles
        ],
    }


@router.patch("/profile")
def update_driver_profile(
    payload: DriverProfileUpdate,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    drv = _get_driver(db, principal.driver_id)
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(drv, k, v)
    db.commit()
    return get_driver_profile(principal, db)


# --- Unit 2: Availability & Shift ---

@router.post("/availability")
def update_availability(
    payload: AvailabilityUpdate,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    drv = _get_driver(db, principal.driver_id)
    valid_statuses = {s.value for s in DriverAvailability}
    st = payload.availability_status.upper()
    if st not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid availability_status. Allowed: {sorted(valid_statuses)}")
    if drv.approval_status != ApprovalStatus.APPROVED.value and st in {DriverAvailability.ONLINE.value, DriverAvailability.AVAILABLE.value}:
        raise HTTPException(status_code=403, detail="Driver account must be approved by admin before going online")

    drv.availability_status = st
    if payload.active_service_zone is not None:
        drv.active_service_zone = payload.active_service_zone

    if payload.action == "START_SHIFT":
        open_att = db.query(Attendance).filter(Attendance.driver_id == drv.id, Attendance.status == "ACTIVE").first()
        if not open_att:
            db.add(Attendance(driver_id=drv.id, service_zone=payload.active_service_zone or drv.preferred_location))
    elif payload.action == "END_SHIFT":
        open_att = db.query(Attendance).filter(Attendance.driver_id == drv.id, Attendance.status == "ACTIVE").first()
        if open_att:
            open_att.shift_end_at = datetime.now(timezone.utc)
            open_att.status = "COMPLETED"
        drv.is_sharing_location = False

    db.commit()
    hub.publish_sync("admin:live", {"event": "driver_availability", "data": {"driver_id": drv.id, "status": drv.availability_status}})
    return {"availability_status": drv.availability_status, "active_service_zone": drv.active_service_zone}


# --- Unit 3: Shop Connections ---

@router.get("/shops/discover")
def discover_shops(
    city: Optional[str] = None,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    drv = _get_driver(db, principal.driver_id)
    query = db.query(ShopProfile).filter(
        ShopProfile.approval_status == ApprovalStatus.APPROVED.value,
        ShopProfile.is_active.is_(True),
    )
    if city:
        query = query.filter(func.lower(ShopProfile.city) == city.lower())
    shops = query.all()
    conns = {
        c.shop_id: c
        for c in db.query(ShopDriverConnection).filter(ShopDriverConnection.driver_id == drv.id).all()
    }
    return [
        {
            "id": s.id,
            "shop_name": s.shop_name,
            "city": s.city,
            "locality": s.locality,
            "full_address": s.full_address,
            "drivers_required": s.drivers_required,
            "connection_status": conns[s.id].status if s.id in conns else None,
            "connection_id": conns[s.id].id if s.id in conns else None,
        }
        for s in shops
    ]


@router.post("/connections/request", status_code=201)
def driver_request_shop(
    payload: ShopConnectionRequest,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    drv = _get_driver(db, principal.driver_id)
    if drv.approval_status != ApprovalStatus.APPROVED.value:
        raise HTTPException(status_code=403, detail="Driver must be approved before connecting to shops")
    shop = db.query(ShopProfile).filter(
        ShopProfile.id == payload.shop_id,
        ShopProfile.approval_status == ApprovalStatus.APPROVED.value,
    ).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Approved shop not found")

    existing = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.shop_id == shop.id, ShopDriverConnection.driver_id == drv.id
    ).first()
    if existing and existing.status in {ConnectionStatus.CONNECTED.value, ConnectionStatus.PENDING_SHOP.value}:
        return {"id": existing.id, "status": existing.status}

    if existing:
        existing.status = ConnectionStatus.PENDING_SHOP.value
        existing.initiated_by = "DRIVER"
        existing.notes = payload.notes
        conn = existing
    else:
        conn = ShopDriverConnection(
            shop_id=shop.id, driver_id=drv.id, initiated_by="DRIVER",
            status=ConnectionStatus.PENDING_SHOP.value, notes=payload.notes,
        )
        db.add(conn)
    db.flush()
    notify_user(
        db, user_id=shop.owner_user_id,
        title="New Driver Connection Request",
        message=f"{drv.full_name} requested to connect with {shop.shop_name}.",
        category="CONNECTION", entity_type="CONNECTION", entity_id=conn.id,
    )
    db.commit()
    return {"id": conn.id, "status": conn.status}


@router.get("/connections")
def list_driver_connections(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    rows = (
        db.query(ShopDriverConnection, ShopProfile)
        .join(ShopProfile, ShopProfile.id == ShopDriverConnection.shop_id)
        .filter(ShopDriverConnection.driver_id == principal.driver_id)
        .order_by(ShopDriverConnection.updated_at.desc())
        .all()
    )
    return [
        {
            "id": c.id,
            "shop_id": s.id,
            "shop_name": s.shop_name,
            "shop_city": s.city,
            "shop_address": s.full_address,
            "shop_phone": s.mobile_number,
            "initiated_by": c.initiated_by,
            "status": c.status,
            "connected_at": c.connected_at.isoformat() if c.connected_at else None,
        }
        for c, s in rows
    ]


@router.post("/connections/{conn_id}/{action}")
def driver_act_on_connection(
    conn_id: str,
    action: str,  # accept | reject | disconnect
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    conn = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.id == conn_id,
        ShopDriverConnection.driver_id == principal.driver_id,
    ).first()
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found")
    if action == "accept":
        if conn.status != ConnectionStatus.PENDING_DRIVER.value:
            raise HTTPException(status_code=400, detail="Not awaiting driver approval")
        conn.status = ConnectionStatus.CONNECTED.value
        conn.connected_at = datetime.now(timezone.utc)
    elif action == "reject":
        conn.status = ConnectionStatus.REJECTED.value
    elif action == "disconnect":
        conn.status = ConnectionStatus.DISCONNECTED.value
    else:
        raise HTTPException(status_code=400, detail="Invalid action")
    db.commit()
    return {"id": conn.id, "status": conn.status}


# --- Unit 4 & 5: Delivery Jobs & Strict State Machine ---

@router.get("/jobs")
def list_driver_jobs(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    drv_id = principal.driver_id
    assigned_rows = (
        db.query(DeliveryAssignment, Order)
        .join(Order, Order.id == DeliveryAssignment.order_id)
        .filter(DeliveryAssignment.driver_id == drv_id, DeliveryAssignment.is_active.is_(True))
        .order_by(DeliveryAssignment.updated_at.desc())
        .all()
    )
    connected_shop_ids = [
        c.shop_id for c in db.query(ShopDriverConnection).filter(
            ShopDriverConnection.driver_id == drv_id,
            ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
        ).all()
    ]
    available_orders = []
    if connected_shop_ids:
        available_orders = (
            db.query(Order)
            .filter(
                Order.shop_id.in_(connected_shop_ids),
                Order.status == OrderStatus.AWAITING_DRIVER.value,
                Order.assigned_driver_id.is_(None),
            )
            .order_by(Order.created_at.desc())
            .all()
        )
    return {
        "assigned": [_serialize_job(db, o, a) for a, o in assigned_rows],
        "available": [_serialize_job(db, o) for o in available_orders],
    }


@router.post("/jobs/{order_id}/accept")
def accept_job(
    order_id: str,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    """Transactionally lock the order so no two drivers can accept the same job."""
    drv = _get_driver(db, principal.driver_id)
    if drv.approval_status != ApprovalStatus.APPROVED.value:
        raise HTTPException(status_code=403, detail="Driver must be approved to accept jobs")

    order = db.query(Order).filter(Order.id == order_id).with_for_update().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    if order.assigned_driver_id and order.assigned_driver_id != drv.id:
        raise HTTPException(status_code=409, detail="Order has already been assigned to another driver")

    # Verify connected to shop
    conn = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.shop_id == order.shop_id,
        ShopDriverConnection.driver_id == drv.id,
        ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
    ).first()
    if not conn:
        raise HTTPException(status_code=403, detail="You must be connected to this shop to accept its orders")

    assignment = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.order_id == order.id, DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.is_active.is_(True))
        .first()
    )
    now = datetime.now(timezone.utc)
    if assignment:
        if assignment.status not in {DeliveryStatus.ASSIGNED.value, DeliveryStatus.OFFERED.value}:
            raise HTTPException(status_code=400, detail=f"Cannot accept assignment in status {assignment.status}")
        assignment.status = DeliveryStatus.ACCEPTED.value
        assignment.accepted_at = now
    else:
        if order.status != OrderStatus.AWAITING_DRIVER.value:
            raise HTTPException(status_code=409, detail="Order is no longer available for acceptance")
        _, _, _, est_earn, _ = estimate_driver_earning(db, order)
        assignment = DeliveryAssignment(
            order_id=order.id, driver_id=drv.id, assignment_type="OFFER",
            status=DeliveryStatus.ACCEPTED.value, is_active=True,
            estimated_earning=est_earn, accepted_at=now,
        )
        db.add(assignment)
        db.flush()

    prev = order.status
    order.assigned_driver_id = drv.id
    order.status = OrderStatus.ACCEPTED.value
    drv.availability_status = DriverAvailability.BUSY.value

    db.add(
        DeliveryStatusHistory(
            order_id=order.id, assignment_id=assignment.id,
            previous_status=prev, new_status=OrderStatus.ACCEPTED.value,
            changed_by=principal.user.id, note=f"Accepted by {drv.full_name}",
        )
    )
    shop = db.query(ShopProfile).filter(ShopProfile.id == order.shop_id).first()
    if shop:
        notify_user(
            db, user_id=shop.owner_user_id,
            title="Driver Accepted Order",
            message=f"{drv.full_name} accepted order {order.order_number}.",
            category="DELIVERY", entity_type="ORDER", entity_id=order.id,
        )
    db.commit()

    event = {"event": "order_updated", "data": {"order_id": order.id, "status": order.status, "driver_id": drv.id}}
    hub.publish_sync(f"shop:{order.shop_id}", event)
    hub.publish_sync("admin:live", event)
    hub.publish_sync(f"track:{order.tracking_token}", event)
    return _serialize_job(db, order, assignment)


@router.post("/jobs/{order_id}/status")
def transition_job_status(
    order_id: str,
    payload: StatusTransitionRequest,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    """Strict state machine transition for delivery execution."""
    drv = _get_driver(db, principal.driver_id)
    order = db.query(Order).filter(Order.id == order_id, Order.assigned_driver_id == drv.id).with_for_update().first()
    if not order:
        raise HTTPException(status_code=404, detail="Assigned order not found")

    assignment = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.order_id == order.id, DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.is_active.is_(True))
        .with_for_update()
        .first()
    )
    if not assignment:
        raise HTTPException(status_code=404, detail="Active assignment not found")

    target = payload.new_status.upper()
    allowed = VALID_DELIVERY_TRANSITIONS.get(assignment.status, set())
    if target not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid status transition from {assignment.status} to {target}. Allowed: {sorted(allowed)}",
        )

    now = datetime.now(timezone.utc)
    prev = assignment.status
    assignment.status = target
    order.status = target

    if target == DeliveryStatus.REACHED_SHOP.value:
        assignment.reached_shop_at = now
    elif target == DeliveryStatus.PICKED_UP.value:
        assignment.picked_up_at = now
    elif target == DeliveryStatus.OUT_FOR_DELIVERY.value:
        assignment.out_for_delivery_at = now
    elif target == DeliveryStatus.REACHED_CUSTOMER.value:
        assignment.reached_customer_at = now
    elif target == DeliveryStatus.DELIVERED.value:
        assignment.completed_at = now
        assignment.empty_cans_collected = payload.empty_cans_returned
        order.delivered_at = now
        drv.availability_status = DriverAvailability.AVAILABLE.value

        # Proof of delivery record
        db.add(
            DeliveryProof(
                order_id=order.id, assignment_id=assignment.id, driver_id=drv.id,
                proof_type="CONFIRMATION", recipient_name=payload.recipient_name,
                empty_cans_returned=payload.empty_cans_returned,
                notes=payload.note, latitude=payload.latitude, longitude=payload.longitude,
            )
        )
        # Atomic inventory deduction + empty return
        for it in order.items:
            inv = db.query(Inventory).filter(Inventory.product_id == it.product_id).with_for_update().first()
            if inv:
                inv.full_cans_qty = max(0, inv.full_cans_qty - it.quantity)
                inv.reserved_qty = max(0, inv.reserved_qty - it.quantity)
                db.add(
                    StockTransaction(
                        shop_id=order.shop_id, product_id=it.product_id, order_id=order.id,
                        txn_type=StockTxnType.ORDER_DISPATCHED.value, bucket="FULL",
                        quantity_delta=-it.quantity, balance_after=inv.full_cans_qty,
                        reason=f"Delivered order {order.order_number}", performed_by=principal.user.id,
                    )
                )
        if payload.empty_cans_returned > 0 and order.items:
            first_inv = db.query(Inventory).filter(Inventory.product_id == order.items[0].product_id).first()
            if first_inv:
                first_inv.empty_cans_qty += payload.empty_cans_returned
                first_inv.returned_cans_qty += payload.empty_cans_returned

        # Automatic driver earning calculation from active commission rule
        earning = create_earning_for_delivered_order(db, order, assignment, drv.id)
        notify_user(
            db, user_id=drv.user_id,
            title="Earning Recorded",
            message=f"Rs. {earning.total_earning:.2f} earned for order {order.order_number}.",
            category="EARNINGS", entity_type="ORDER", entity_id=order.id,
        )
    elif target == DeliveryStatus.DELIVERY_FAILED.value:
        assignment.failure_reason = payload.failure_reason or payload.note

    db.add(
        DeliveryStatusHistory(
            order_id=order.id, assignment_id=assignment.id,
            previous_status=prev, new_status=target,
            changed_by=principal.user.id, note=payload.note or payload.failure_reason,
            latitude=payload.latitude, longitude=payload.longitude,
        )
    )

    shop = db.query(ShopProfile).filter(ShopProfile.id == order.shop_id).first()
    if shop:
        notify_user(
            db, user_id=shop.owner_user_id,
            title=f"Order {target.replace('_', ' ').title()}",
            message=f"Order {order.order_number} updated to {target} by {drv.full_name}.",
            category="DELIVERY", entity_type="ORDER", entity_id=order.id,
        )

    db.commit()
    event = {"event": "order_updated", "data": {"order_id": order.id, "status": target, "driver_id": drv.id, "updated_at": now.isoformat()}}
    hub.publish_sync(f"shop:{order.shop_id}", event)
    hub.publish_sync("admin:live", event)
    hub.publish_sync(f"track:{order.tracking_token}", event)
    return _serialize_job(db, order, assignment)


# --- Unit 6: Real GPS Sharing ---

@router.post("/location/sharing")
def toggle_location_sharing(
    payload: LocationSharingToggle,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    drv = _get_driver(db, principal.driver_id)
    if payload.enabled and not payload.consent_confirmed:
        raise HTTPException(status_code=400, detail="Explicit driver consent is required to enable GPS sharing")
    drv.is_sharing_location = payload.enabled
    if payload.enabled:
        drv.location_consent_at = datetime.now(timezone.utc)
    db.commit()
    return {"is_sharing_location": drv.is_sharing_location}


@router.post("/location")
def push_real_gps_location(
    payload: LocationUpdateRequest,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    """Ingest real device GPS coordinates, throttle by policy, persist, and fan out over WebSockets."""
    try:
        lat, lng = validate_coordinates(payload.latitude, payload.longitude)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    drv = _get_driver(db, principal.driver_id)
    if not drv.is_sharing_location:
        raise HTTPException(status_code=403, detail="Enable location sharing with consent before sending GPS updates")

    now = datetime.now(timezone.utc)
    should_persist = True
    if drv.last_location_at and drv.current_lat is not None and drv.current_lng is not None:
        last_ts = drv.last_location_at if drv.last_location_at.tzinfo else drv.last_location_at.replace(tzinfo=timezone.utc)
        elapsed = (now - last_ts).total_seconds()
        dist = haversine_meters(drv.current_lat, drv.current_lng, lat, lng)
        if elapsed < settings.GPS_UPDATE_MIN_INTERVAL_SECONDS and dist < settings.GPS_UPDATE_MIN_DISTANCE_METERS:
            should_persist = False

    drv.current_lat = lat
    drv.current_lng = lng
    drv.current_accuracy_m = payload.accuracy_meters
    drv.current_speed_mps = payload.speed_mps
    drv.current_heading = payload.heading
    drv.last_location_at = now

    if should_persist:
        db.add(
            DeliveryLocation(
                driver_id=drv.id,
                order_id=payload.order_id,
                latitude=lat,
                longitude=lng,
                accuracy_meters=payload.accuracy_meters,
                speed_mps=payload.speed_mps,
                heading=payload.heading,
                source=payload.source,
                recorded_at=now,
            )
        )
    db.commit()

    ws_event = {
        "event": "driver_location",
        "data": {
            "driver_id": drv.id,
            "driver_name": drv.full_name,
            "order_id": payload.order_id,
            "latitude": lat,
            "longitude": lng,
            "accuracy_meters": payload.accuracy_meters,
            "speed_mps": payload.speed_mps,
            "heading": payload.heading,
            "last_location_at": now.isoformat(),
        },
    }
    hub.publish_sync("admin:live", ws_event)

    # Fan out to connected shops and active order tracking channels
    active_assignments = (
        db.query(Order)
        .join(DeliveryAssignment, DeliveryAssignment.order_id == Order.id)
        .filter(DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.is_active.is_(True))
        .all()
    )
    notified_shops = set()
    for order in active_assignments:
        if order.shop_id not in notified_shops:
            hub.publish_sync(f"shop:{order.shop_id}", ws_event)
            notified_shops.add(order.shop_id)
        hub.publish_sync(f"track:{order.tracking_token}", ws_event)

    return {"stored": should_persist, "latitude": lat, "longitude": lng, "last_location_at": now.isoformat()}


# --- Unit 7, 8, 9: Earnings, Performance, Support ---

@router.get("/earnings")
def get_driver_earnings(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    drv_id = principal.driver_id
    rows = (
        db.query(DriverEarning, Order.order_number)
        .join(Order, Order.id == DriverEarning.order_id)
        .filter(DriverEarning.driver_id == drv_id)
        .order_by(DriverEarning.earned_at.desc())
        .all()
    )
    payouts = db.query(Payout).filter(Payout.driver_id == drv_id).order_by(Payout.created_at.desc()).all()
    pending = sum(e.total_earning for e, _ in rows if e.status == "PENDING")
    approved = sum(e.total_earning for e, _ in rows if e.status == "APPROVED")
    paid = sum(e.total_earning for e, _ in rows if e.status == "PAID")
    return {
        "summary": {
            "pending_earnings": round(pending, 2),
            "approved_earnings": round(approved, 2),
            "paid_earnings": round(paid, 2),
        },
        "items": [
            {
                "id": e.id,
                "order_number": order_num,
                "base_amount": e.base_amount,
                "per_can_amount": e.per_can_amount,
                "commission_amount": e.commission_amount,
                "total_earning": e.total_earning,
                "status": e.status,
                "earned_at": e.earned_at.isoformat(),
            }
            for e, order_num in rows
        ],
        "payouts": [
            {
                "id": p.id,
                "amount": p.amount,
                "status": p.status,
                "reference_number": p.reference_number,
                "paid_at": p.paid_at.isoformat() if p.paid_at else None,
                "created_at": p.created_at.isoformat(),
            }
            for p in payouts
        ],
    }


@router.get("/performance")
def get_driver_performance(principal: CurrentPrincipal = Depends(require_driver_profile), db: Session = Depends(get_db)):
    drv = _get_driver(db, principal.driver_id)
    completed = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.status == DeliveryStatus.DELIVERED.value
    ).scalar() or 0
    failed = db.query(func.count(DeliveryAssignment.id)).filter(
        DeliveryAssignment.driver_id == drv.id, DeliveryAssignment.status == DeliveryStatus.DELIVERY_FAILED.value
    ).scalar() or 0
    total = completed + failed
    success_rate = round((completed / total) * 100.0, 1) if total > 0 else 0.0
    reviews = db.query(Review).filter(Review.driver_id == drv.id).order_by(Review.created_at.desc()).limit(20).all()
    attendance_days = db.query(func.count(Attendance.id)).filter(Attendance.driver_id == drv.id).scalar() or 0
    return {
        "completed_deliveries": completed,
        "failed_deliveries": failed,
        "success_rate": success_rate,
        "rating_avg": drv.rating_avg,
        "rating_count": drv.rating_count,
        "attendance_shifts": attendance_days,
        "reviews": [
            {"rating": r.rating, "comment": r.comment, "reviewer_name": r.reviewer_name, "created_at": r.created_at.isoformat()}
            for r in reviews
        ],
    }


@router.post("/complaints", status_code=201)
def submit_driver_complaint(
    payload: DriverComplaintCreate,
    principal: CurrentPrincipal = Depends(require_driver_profile),
    db: Session = Depends(get_db),
):
    c = Complaint(
        raised_by_user_id=principal.user.id,
        raised_by_role=principal.primary_role(),
        driver_id=principal.driver_id,
        order_id=payload.order_id,
        category=payload.category,
        subject=payload.subject,
        description=payload.description,
    )
    db.add(c)
    db.commit()
    return {"id": c.id, "status": c.status}
