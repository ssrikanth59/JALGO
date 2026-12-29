import io
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, EmailStr, Field
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.constants import (
    AccountStatus,
    ApprovalStatus,
    ConnectionStatus,
    DeliveryStatus,
    OrderStatus,
    PaymentMethod,
    PaymentStatus,
    RoleCode,
    StockTxnType,
)
from app.core.security import generate_secure_token, hash_password
from app.database.bootstrap import get_role_by_code
from app.database.session import get_db
from app.models.actors import DriverProfile, DriverVehicle, ShopBranch, ShopDriverConnection, ShopProfile, ShopStaff
from app.models.auth import User, UserRoleAssignment
from app.models.catalog import Inventory, Product, ProductCategory, StockTransaction
from app.models.finance import Payment
from app.models.orders import (
    Customer,
    CustomerAddress,
    DeliveryAssignment,
    DeliveryStatusHistory,
    Order,
    OrderItem,
)
from app.models.platform import AdminSetting
from app.permissions.dependencies import CurrentPrincipal, require_shop_member
from app.services.audit import notify_user, write_audit_log
from app.services.earnings import estimate_driver_earning
from app.services.geo import haversine_meters
from app.websocket.manager import hub

router = APIRouter(prefix="/shop", tags=["Shop Owner & Business Dashboard"])


# --- Schemas ---

class ShopProfileUpdate(BaseModel):
    shop_name: Optional[str] = None
    owner_name: Optional[str] = None
    business_type: Optional[str] = None
    email: Optional[EmailStr] = None
    full_address: Optional[str] = None
    house_number: Optional[str] = None
    street: Optional[str] = None
    landmark: Optional[str] = None
    locality: Optional[str] = None
    city: Optional[str] = None
    district: Optional[str] = None
    state: Optional[str] = None
    pin_code: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    google_place_id: Optional[str] = None
    opening_hours: Optional[dict] = None
    service_areas: Optional[list[str]] = None
    daily_supply_capacity: Optional[int] = None
    delivery_capacity: Optional[int] = None
    min_order_quantity: Optional[int] = None
    drivers_required: Optional[int] = None
    gst_number: Optional[str] = None


class BranchCreate(BaseModel):
    branch_name: str
    contact_phone: Optional[str] = None
    full_address: str
    locality: Optional[str] = None
    city: str = "Hyderabad"
    state: str = "Telangana"
    pin_code: str
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    google_place_id: Optional[str] = None
    opening_hours: Optional[dict] = None


class ProductCreate(BaseModel):
    name: str
    category_id: Optional[str] = None
    sku: Optional[str] = None
    description: Optional[str] = None
    size_label: str = "20L Can"
    volume_liters: float = 20.0
    unit_price: float = Field(..., ge=0)
    delivery_charge: float = Field(default=0.0, ge=0)
    empty_can_deposit: float = Field(default=0.0, ge=0)
    is_returnable: bool = True
    is_available: bool = True
    min_order_qty: int = Field(default=1, ge=1)
    initial_full_cans: int = Field(default=0, ge=0)
    low_stock_threshold: int = Field(default=10, ge=0)


class ProductUpdate(BaseModel):
    name: Optional[str] = None
    size_label: Optional[str] = None
    volume_liters: Optional[float] = None
    unit_price: Optional[float] = None
    delivery_charge: Optional[float] = None
    empty_can_deposit: Optional[float] = None
    is_available: Optional[bool] = None
    min_order_qty: Optional[int] = None
    description: Optional[str] = None


class StockAdjustRequest(BaseModel):
    product_id: str
    txn_type: str  # STOCK_IN | STOCK_OUT | ADJUSTMENT | EMPTY_RETURNED | DAMAGED
    bucket: str = "FULL"  # FULL | EMPTY | DAMAGED | RETURNED
    quantity: int = Field(..., ge=0)
    reason: Optional[str] = None
    low_stock_threshold: Optional[int] = None


class OrderItemInput(BaseModel):
    product_id: str
    quantity: int = Field(..., ge=1)


class OrderCreateRequest(BaseModel):
    customer_name: str
    customer_phone: str
    customer_email: Optional[EmailStr] = None
    full_address: str
    house_number: Optional[str] = None
    street: Optional[str] = None
    landmark: Optional[str] = None
    locality: Optional[str] = None
    city: str = "Hyderabad"
    state: str = "Telangana"
    pin_code: str
    country: str = "India"
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    google_place_id: Optional[str] = None
    items: list[OrderItemInput] = Field(..., min_length=1)
    payment_method: str = PaymentMethod.CASH_ON_DELIVERY.value
    discount_amount: float = Field(default=0.0, ge=0)
    requested_driver_id: Optional[str] = None
    customer_notes: Optional[str] = None


class AssignDriverRequest(BaseModel):
    driver_id: Optional[str] = None
    mode: str = "DIRECT"  # DIRECT | OFFER | ADMIN_ASSIST


class CancelOrderRequest(BaseModel):
    reason: str = Field(..., min_length=3)


class StaffCreateRequest(BaseModel):
    full_name: str
    phone: str
    email: EmailStr
    password: str = Field(..., min_length=8)
    staff_role: str = RoleCode.SHOP_DISPATCHER.value  # SHOP_MANAGER | SHOP_DISPATCHER
    permissions: list[str] = Field(default_factory=list)


class ConnectionRequestInput(BaseModel):
    driver_id: str
    notes: Optional[str] = None


def _require_shop(db: Session, shop_id: str) -> ShopProfile:
    shop = db.query(ShopProfile).filter(ShopProfile.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=404, detail="Shop not found")
    return shop


def _serialize_order(db: Session, order: Order) -> dict:
    customer = db.query(Customer).filter(Customer.id == order.customer_id).first()
    driver = (
        db.query(DriverProfile).filter(DriverProfile.id == order.assigned_driver_id).first()
        if order.assigned_driver_id
        else None
    )
    active_assignment = (
        db.query(DeliveryAssignment)
        .filter(DeliveryAssignment.order_id == order.id, DeliveryAssignment.is_active.is_(True))
        .first()
    )
    return {
        "id": order.id,
        "order_number": order.order_number,
        "tracking_token": order.tracking_token,
        "status": order.status,
        "payment_method": order.payment_method,
        "payment_status": order.payment_status,
        "subtotal_amount": order.subtotal_amount,
        "delivery_charge": order.delivery_charge,
        "deposit_amount": order.deposit_amount,
        "discount_amount": order.discount_amount,
        "total_amount": order.total_amount,
        "total_cans_qty": order.total_cans_qty,
        "needs_admin_assistance": order.needs_admin_assistance,
        "customer_notes": order.customer_notes,
        "customer": {
            "id": customer.id,
            "full_name": customer.full_name,
            "phone": customer.phone,
            "email": customer.email,
        } if customer else None,
        "delivery_address": {
            "full_address": order.delivery_address_text,
            "house_number": order.house_number,
            "street": order.street,
            "landmark": order.landmark,
            "locality": order.locality,
            "city": order.city,
            "state": order.state,
            "pin_code": order.pin_code,
            "latitude": order.delivery_lat,
            "longitude": order.delivery_lng,
            "google_place_id": order.google_place_id,
        },
        "assigned_driver": {
            "id": driver.id,
            "full_name": driver.full_name,
            "mobile_number": driver.mobile_number,
            "availability_status": driver.availability_status,
            "is_sharing_location": driver.is_sharing_location,
            "current_lat": driver.current_lat,
            "current_lng": driver.current_lng,
            "last_location_at": driver.last_location_at.isoformat() if driver.last_location_at else None,
        } if driver else None,
        "assignment": {
            "id": active_assignment.id,
            "status": active_assignment.status,
            "assignment_type": active_assignment.assignment_type,
            "estimated_earning": active_assignment.estimated_earning,
        } if active_assignment else None,
        "items": [
            {
                "id": it.id,
                "product_id": it.product_id,
                "product_name": it.product_name,
                "size_label": it.size_label,
                "quantity": it.quantity,
                "unit_price": it.unit_price,
                "line_total": it.line_total,
            }
            for it in order.items
        ],
        "delivered_at": order.delivered_at.isoformat() if order.delivered_at else None,
        "created_at": order.created_at.isoformat() if order.created_at else None,
        "updated_at": order.updated_at.isoformat() if order.updated_at else None,
    }


# --- Dashboard Overview ---

@router.get("/overview")
def shop_overview(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    shop_id = principal.shop_id
    shop = _require_shop(db, shop_id)

    total_orders = db.query(func.count(Order.id)).filter(Order.shop_id == shop_id).scalar() or 0
    pending_orders = db.query(func.count(Order.id)).filter(
        Order.shop_id == shop_id,
        Order.status.in_([OrderStatus.DRAFT.value, OrderStatus.CONFIRMED.value, OrderStatus.AWAITING_DRIVER.value]),
    ).scalar() or 0
    active_deliveries = db.query(func.count(Order.id)).filter(
        Order.shop_id == shop_id,
        Order.status.in_([
            OrderStatus.ASSIGNED.value, OrderStatus.ACCEPTED.value,
            OrderStatus.REACHED_SHOP.value, OrderStatus.PICKED_UP.value,
            OrderStatus.OUT_FOR_DELIVERY.value, OrderStatus.REACHED_CUSTOMER.value,
        ]),
    ).scalar() or 0
    completed_deliveries = db.query(func.count(Order.id)).filter(
        Order.shop_id == shop_id, Order.status == OrderStatus.DELIVERED.value
    ).scalar() or 0
    cancelled_deliveries = db.query(func.count(Order.id)).filter(
        Order.shop_id == shop_id, Order.status == OrderStatus.CANCELLED.value
    ).scalar() or 0
    products_count = db.query(func.count(Product.id)).filter(Product.shop_id == shop_id).scalar() or 0
    stock_full = db.query(func.coalesce(func.sum(Inventory.full_cans_qty), 0)).filter(Inventory.shop_id == shop_id).scalar() or 0
    stock_empty = db.query(func.coalesce(func.sum(Inventory.empty_cans_qty), 0)).filter(Inventory.shop_id == shop_id).scalar() or 0
    total_sales = db.query(func.coalesce(func.sum(Order.total_amount), 0.0)).filter(
        Order.shop_id == shop_id, Order.status == OrderStatus.DELIVERED.value
    ).scalar() or 0.0
    outstanding_payments = db.query(func.coalesce(func.sum(Order.total_amount), 0.0)).filter(
        Order.shop_id == shop_id,
        Order.status != OrderStatus.CANCELLED.value,
        Order.payment_status.in_([PaymentStatus.PENDING.value, PaymentStatus.INITIATED.value]),
    ).scalar() or 0.0
    connected_drivers = db.query(func.count(ShopDriverConnection.id)).filter(
        ShopDriverConnection.shop_id == shop_id,
        ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
    ).scalar() or 0

    low_stock_items = (
        db.query(Inventory, Product)
        .join(Product, Product.id == Inventory.product_id)
        .filter(Inventory.shop_id == shop_id, Inventory.full_cans_qty <= Inventory.low_stock_threshold)
        .all()
    )

    return {
        "shop_name": shop.shop_name,
        "approval_status": shop.approval_status,
        "rejection_reason": shop.rejection_reason,
        "metrics": {
            "total_orders": total_orders,
            "pending_orders": pending_orders,
            "active_deliveries": active_deliveries,
            "completed_deliveries": completed_deliveries,
            "cancelled_deliveries": cancelled_deliveries,
            "products": products_count,
            "full_cans_stock": int(stock_full),
            "empty_cans_stock": int(stock_empty),
            "total_sales": round(float(total_sales), 2),
            "outstanding_payments": round(float(outstanding_payments), 2),
            "connected_drivers": connected_drivers,
        },
        "low_stock_alerts": [
            {
                "product_id": p.id,
                "product_name": p.name,
                "size_label": p.size_label,
                "full_cans_qty": inv.full_cans_qty,
                "low_stock_threshold": inv.low_stock_threshold,
            }
            for inv, p in low_stock_items
        ],
    }


# --- Unit 1: Business Profile & Branches ---

@router.get("/profile")
def get_shop_profile(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    shop = _require_shop(db, principal.shop_id)
    return {
        "id": shop.id,
        "shop_name": shop.shop_name,
        "owner_name": shop.owner_name,
        "business_type": shop.business_type,
        "mobile_number": shop.mobile_number,
        "email": shop.email,
        "full_address": shop.full_address,
        "house_number": shop.house_number,
        "street": shop.street,
        "landmark": shop.landmark,
        "locality": shop.locality,
        "city": shop.city,
        "district": shop.district,
        "state": shop.state,
        "pin_code": shop.pin_code,
        "country": shop.country,
        "latitude": shop.latitude,
        "longitude": shop.longitude,
        "google_place_id": shop.google_place_id,
        "opening_hours": shop.opening_hours,
        "water_products_offered": shop.water_products_offered,
        "daily_supply_capacity": shop.daily_supply_capacity,
        "delivery_capacity": shop.delivery_capacity,
        "min_order_quantity": shop.min_order_quantity,
        "drivers_required": shop.drivers_required,
        "service_areas": shop.service_areas,
        "gst_number": shop.gst_number,
        "business_registration_number": shop.business_registration_number,
        "approval_status": shop.approval_status,
        "rejection_reason": shop.rejection_reason,
        "branches": [
            {
                "id": b.id,
                "branch_name": b.branch_name,
                "contact_phone": b.contact_phone,
                "full_address": b.full_address,
                "locality": b.locality,
                "city": b.city,
                "state": b.state,
                "pin_code": b.pin_code,
                "latitude": b.latitude,
                "longitude": b.longitude,
                "is_active": b.is_active,
            }
            for b in shop.branches
        ],
    }


@router.patch("/profile")
def update_shop_profile(
    payload: ShopProfileUpdate,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    shop = _require_shop(db, principal.shop_id)
    changes = payload.model_dump(exclude_unset=True)
    prev = {k: getattr(shop, k) for k in changes}
    for k, v in changes.items():
        setattr(shop, k, v)
    write_audit_log(
        db, action="SHOP_PROFILE_UPDATED", entity_type="SHOP", entity_id=shop.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        previous_value=prev, new_value=changes,
    )
    db.commit()
    return get_shop_profile(principal, db)


@router.post("/branches", status_code=201)
def create_branch(
    payload: BranchCreate,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    branch = ShopBranch(shop_id=principal.shop_id, **payload.model_dump())
    db.add(branch)
    db.commit()
    db.refresh(branch)
    return {"id": branch.id, "branch_name": branch.branch_name}


# --- Unit 2: Products ---

@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    rows = db.query(ProductCategory).filter(ProductCategory.is_active.is_(True)).all()
    return [{"id": r.id, "name": r.name, "description": r.description} for r in rows]


@router.get("/products")
def list_products(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    rows = db.query(Product).filter(Product.shop_id == principal.shop_id).order_by(Product.created_at.desc()).all()
    return [
        {
            "id": p.id,
            "name": p.name,
            "sku": p.sku,
            "description": p.description,
            "size_label": p.size_label,
            "volume_liters": p.volume_liters,
            "unit_price": p.unit_price,
            "delivery_charge": p.delivery_charge,
            "empty_can_deposit": p.empty_can_deposit,
            "is_returnable": p.is_returnable,
            "is_available": p.is_available,
            "min_order_qty": p.min_order_qty,
            "inventory": {
                "full_cans_qty": p.inventory.full_cans_qty,
                "reserved_qty": p.inventory.reserved_qty,
                "available_qty": p.inventory.available_qty,
                "empty_cans_qty": p.inventory.empty_cans_qty,
                "damaged_cans_qty": p.inventory.damaged_cans_qty,
                "returned_cans_qty": p.inventory.returned_cans_qty,
                "low_stock_threshold": p.inventory.low_stock_threshold,
            } if p.inventory else None,
        }
        for p in rows
    ]


@router.post("/products", status_code=201)
def create_product(
    payload: ProductCreate,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    data = payload.model_dump(exclude={"initial_full_cans", "low_stock_threshold"})
    product = Product(shop_id=principal.shop_id, **data)
    db.add(product)
    db.flush()

    inv = Inventory(
        shop_id=principal.shop_id,
        product_id=product.id,
        full_cans_qty=payload.initial_full_cans,
        low_stock_threshold=payload.low_stock_threshold,
    )
    db.add(inv)
    if payload.initial_full_cans > 0:
        db.add(
            StockTransaction(
                shop_id=principal.shop_id,
                product_id=product.id,
                txn_type=StockTxnType.STOCK_IN.value,
                bucket="FULL",
                quantity_delta=payload.initial_full_cans,
                balance_after=payload.initial_full_cans,
                reason="Initial product stock",
                performed_by=principal.user.id,
            )
        )
    db.commit()
    db.refresh(product)
    return {"id": product.id, "name": product.name, "size_label": product.size_label}


@router.patch("/products/{product_id}")
def update_product(
    product_id: str,
    payload: ProductUpdate,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    product = db.query(Product).filter(Product.id == product_id, Product.shop_id == principal.shop_id).first()
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(product, k, v)
    db.commit()
    return {"id": product.id, "updated": True}


# --- Unit 3: Inventory ---

@router.post("/inventory/adjust")
def adjust_inventory(
    payload: StockAdjustRequest,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    inv = (
        db.query(Inventory)
        .filter(Inventory.shop_id == principal.shop_id, Inventory.product_id == payload.product_id)
        .first()
    )
    if not inv:
        raise HTTPException(status_code=404, detail="Inventory record not found for product")

    txn_type = payload.txn_type.upper()
    bucket = payload.bucket.upper()
    delta = 0
    balance = 0

    if txn_type == StockTxnType.STOCK_IN.value:
        inv.full_cans_qty += payload.quantity
        delta, balance, bucket = payload.quantity, inv.full_cans_qty, "FULL"
    elif txn_type == StockTxnType.STOCK_OUT.value:
        if inv.full_cans_qty - payload.quantity < inv.reserved_qty:
            raise HTTPException(status_code=400, detail="Insufficient unreserved stock")
        inv.full_cans_qty -= payload.quantity
        delta, balance, bucket = -payload.quantity, inv.full_cans_qty, "FULL"
    elif txn_type == StockTxnType.ADJUSTMENT.value:
        if bucket == "FULL":
            delta = payload.quantity - inv.full_cans_qty
            inv.full_cans_qty = payload.quantity
            balance = inv.full_cans_qty
        elif bucket == "EMPTY":
            delta = payload.quantity - inv.empty_cans_qty
            inv.empty_cans_qty = payload.quantity
            balance = inv.empty_cans_qty
        elif bucket == "DAMAGED":
            delta = payload.quantity - inv.damaged_cans_qty
            inv.damaged_cans_qty = payload.quantity
            balance = inv.damaged_cans_qty
    elif txn_type == StockTxnType.EMPTY_RETURNED.value:
        inv.empty_cans_qty += payload.quantity
        inv.returned_cans_qty += payload.quantity
        delta, balance, bucket = payload.quantity, inv.empty_cans_qty, "EMPTY"
    elif txn_type == StockTxnType.DAMAGED.value:
        inv.damaged_cans_qty += payload.quantity
        if inv.full_cans_qty >= payload.quantity and bucket == "FULL":
            inv.full_cans_qty -= payload.quantity
        delta, balance, bucket = payload.quantity, inv.damaged_cans_qty, "DAMAGED"
    else:
        raise HTTPException(status_code=400, detail="Unsupported txn_type")

    if payload.low_stock_threshold is not None:
        inv.low_stock_threshold = payload.low_stock_threshold

    txn = StockTransaction(
        shop_id=principal.shop_id,
        product_id=payload.product_id,
        txn_type=txn_type,
        bucket=bucket,
        quantity_delta=delta,
        balance_after=balance,
        reason=payload.reason,
        performed_by=principal.user.id,
    )
    db.add(txn)
    db.commit()
    return {
        "product_id": inv.product_id,
        "full_cans_qty": inv.full_cans_qty,
        "reserved_qty": inv.reserved_qty,
        "available_qty": inv.available_qty,
        "empty_cans_qty": inv.empty_cans_qty,
        "damaged_cans_qty": inv.damaged_cans_qty,
        "returned_cans_qty": inv.returned_cans_qty,
    }


@router.get("/inventory/transactions")
def list_stock_transactions(
    principal: CurrentPrincipal = Depends(require_shop_member),
    limit: int = Query(50, le=200),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(StockTransaction, Product.name)
        .join(Product, Product.id == StockTransaction.product_id)
        .filter(StockTransaction.shop_id == principal.shop_id)
        .order_by(StockTransaction.created_at.desc())
        .limit(limit)
        .all()
    )
    return [
        {
            "id": t.id,
            "product_id": t.product_id,
            "product_name": pname,
            "txn_type": t.txn_type,
            "bucket": t.bucket,
            "quantity_delta": t.quantity_delta,
            "balance_after": t.balance_after,
            "reason": t.reason,
            "created_at": t.created_at.isoformat(),
        }
        for t, pname in rows
    ]


# --- Unit 4: Driver Management & Connections ---

@router.get("/drivers/browse")
def browse_approved_drivers(
    city: Optional[str] = None,
    q: Optional[str] = None,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    shop = _require_shop(db, principal.shop_id)
    query = db.query(DriverProfile).filter(
        DriverProfile.approval_status == ApprovalStatus.APPROVED.value,
        DriverProfile.is_active.is_(True),
    )
    if city:
        query = query.filter(func.lower(DriverProfile.city) == city.lower())
    if q:
        like = f"%{q}%"
        query = query.filter(DriverProfile.full_name.ilike(like) | DriverProfile.preferred_location.ilike(like))
    drivers = query.all()
    conns = {
        c.driver_id: c
        for c in db.query(ShopDriverConnection).filter(ShopDriverConnection.shop_id == shop.id).all()
    }
    out = []
    for d in drivers:
        distance_km = None
        if shop.latitude is not None and shop.longitude is not None and d.current_lat is not None and d.current_lng is not None:
            distance_km = round(haversine_meters(shop.latitude, shop.longitude, d.current_lat, d.current_lng) / 1000.0, 2)
        conn = conns.get(d.id)
        out.append({
            "id": d.id,
            "full_name": d.full_name,
            "city": d.city,
            "preferred_location": d.preferred_location,
            "preferred_service_areas": d.preferred_service_areas,
            "availability_status": d.availability_status,
            "rating_avg": d.rating_avg,
            "experience_years": d.experience_years,
            "distance_km": distance_km,
            "vehicles": [
                {"vehicle_type": v.vehicle_type, "registration_number": v.registration_number, "capacity_cans": v.capacity_cans}
                for v in d.vehicles
            ],
            "connection_status": conn.status if conn else None,
            "connection_id": conn.id if conn else None,
        })
    return out


@router.post("/connections/request", status_code=201)
def shop_request_driver(
    payload: ConnectionRequestInput,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    shop = _require_shop(db, principal.shop_id)
    if shop.approval_status != ApprovalStatus.APPROVED.value:
        raise HTTPException(status_code=403, detail="Shop must be approved by admin before connecting drivers")

    driver = db.query(DriverProfile).filter(
        DriverProfile.id == payload.driver_id,
        DriverProfile.approval_status == ApprovalStatus.APPROVED.value,
    ).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Approved driver not found")

    existing = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.shop_id == shop.id,
        ShopDriverConnection.driver_id == driver.id,
    ).first()
    if existing and existing.status in {ConnectionStatus.CONNECTED.value, ConnectionStatus.PENDING_DRIVER.value, ConnectionStatus.PENDING_ADMIN.value}:
        return {"id": existing.id, "status": existing.status}

    if existing:
        existing.status = ConnectionStatus.PENDING_DRIVER.value
        existing.initiated_by = "SHOP"
        existing.notes = payload.notes
        conn = existing
    else:
        conn = ShopDriverConnection(
            shop_id=shop.id,
            driver_id=driver.id,
            initiated_by="SHOP",
            status=ConnectionStatus.PENDING_DRIVER.value,
            notes=payload.notes,
        )
        db.add(conn)
    db.flush()

    notify_user(
        db, user_id=driver.user_id,
        title="New Shop Invitation",
        message=f"{shop.shop_name} invited you to connect as a delivery partner.",
        category="CONNECTION", entity_type="CONNECTION", entity_id=conn.id,
    )
    db.commit()
    return {"id": conn.id, "status": conn.status}


@router.get("/connections")
def list_shop_connections(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    rows = (
        db.query(ShopDriverConnection, DriverProfile)
        .join(DriverProfile, DriverProfile.id == ShopDriverConnection.driver_id)
        .filter(ShopDriverConnection.shop_id == principal.shop_id)
        .order_by(ShopDriverConnection.updated_at.desc())
        .all()
    )
    return [
        {
            "id": c.id,
            "driver_id": d.id,
            "driver_name": d.full_name,
            "driver_phone": d.mobile_number,
            "driver_city": d.city,
            "availability_status": d.availability_status,
            "is_sharing_location": d.is_sharing_location,
            "current_lat": d.current_lat,
            "current_lng": d.current_lng,
            "last_location_at": d.last_location_at.isoformat() if d.last_location_at else None,
            "initiated_by": c.initiated_by,
            "status": c.status,
            "notes": c.notes,
            "connected_at": c.connected_at.isoformat() if c.connected_at else None,
        }
        for c, d in rows
    ]


@router.post("/connections/{conn_id}/{action}")
def act_on_connection(
    conn_id: str,
    action: str,  # approve | reject | block | remove
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    conn = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.id == conn_id,
        ShopDriverConnection.shop_id == principal.shop_id,
    ).first()
    if not conn:
        raise HTTPException(status_code=404, detail="Connection not found")
    driver = db.query(DriverProfile).filter(DriverProfile.id == conn.driver_id).first()

    admin_req_setting = db.query(AdminSetting).filter(AdminSetting.key == "admin_connection_approval_required").first()
    needs_admin = bool(admin_req_setting and (admin_req_setting.value or {}).get("enabled"))

    if action == "approve":
        if conn.status not in {ConnectionStatus.PENDING_SHOP.value}:
            raise HTTPException(status_code=400, detail="Connection is not awaiting shop approval")
        if needs_admin:
            conn.status = ConnectionStatus.PENDING_ADMIN.value
        else:
            conn.status = ConnectionStatus.CONNECTED.value
            conn.connected_at = datetime.now(timezone.utc)
        if driver:
            notify_user(
                db, user_id=driver.user_id,
                title="Connection Approved" if not needs_admin else "Connection Pending Admin",
                message="Your shop connection request has been approved." if not needs_admin else "Shop approved; awaiting admin review.",
                category="CONNECTION", entity_type="CONNECTION", entity_id=conn.id,
            )
    elif action == "reject":
        conn.status = ConnectionStatus.REJECTED.value
    elif action == "block":
        conn.status = ConnectionStatus.BLOCKED.value
    elif action == "remove":
        conn.status = ConnectionStatus.DISCONNECTED.value
    else:
        raise HTTPException(status_code=400, detail="Invalid action")

    db.commit()
    return {"id": conn.id, "status": conn.status}


# --- Unit 5: Order Management ---

@router.post("/orders", status_code=201)
def create_order(
    payload: OrderCreateRequest,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    shop = _require_shop(db, principal.shop_id)
    if shop.approval_status != ApprovalStatus.APPROVED.value:
        raise HTTPException(status_code=403, detail="Shop must be approved before creating orders")

    if payload.payment_method == PaymentMethod.CASH_ON_DELIVERY.value:
        cod_setting = db.query(AdminSetting).filter(AdminSetting.key == "cash_on_delivery_enabled").first()
        if cod_setting and not (cod_setting.value or {}).get("enabled", True):
            raise HTTPException(status_code=400, detail="Cash on Delivery is currently disabled by platform settings")

    # Find or create customer scoped to this shop
    customer = db.query(Customer).filter(
        Customer.shop_id == shop.id, Customer.phone == payload.customer_phone.strip()
    ).first()
    if not customer:
        customer = Customer(
            shop_id=shop.id,
            full_name=payload.customer_name.strip(),
            phone=payload.customer_phone.strip(),
            email=payload.customer_email.lower().strip() if payload.customer_email else None,
        )
        db.add(customer)
        db.flush()

    db.add(
        CustomerAddress(
            customer_id=customer.id,
            full_address=payload.full_address,
            house_number=payload.house_number,
            street=payload.street,
            landmark=payload.landmark,
            locality=payload.locality,
            city=payload.city,
            state=payload.state,
            pin_code=payload.pin_code,
            country=payload.country,
            latitude=payload.latitude,
            longitude=payload.longitude,
            google_place_id=payload.google_place_id,
        )
    )

    subtotal = 0.0
    delivery_total = 0.0
    deposit_total = 0.0
    total_cans = 0
    order_items: list[OrderItem] = []

    for item_in in payload.items:
        product = db.query(Product).filter(
            Product.id == item_in.product_id, Product.shop_id == shop.id
        ).first()
        if not product or not product.is_available:
            raise HTTPException(status_code=400, detail=f"Product {item_in.product_id} is unavailable")
        if item_in.quantity < product.min_order_qty:
            raise HTTPException(status_code=400, detail=f"Minimum quantity for {product.name} is {product.min_order_qty}")

        inv = db.query(Inventory).filter(Inventory.product_id == product.id).with_for_update().first()
        if inv and inv.available_qty < item_in.quantity:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient stock for {product.name}. Available: {inv.available_qty}",
            )
        if inv:
            inv.reserved_qty += item_in.quantity
            db.add(
                StockTransaction(
                    shop_id=shop.id,
                    product_id=product.id,
                    txn_type=StockTxnType.ORDER_RESERVED.value,
                    bucket="FULL",
                    quantity_delta=-item_in.quantity,
                    balance_after=inv.available_qty,
                    reason="Reserved for new order",
                    performed_by=principal.user.id,
                )
            )

        line_sub = product.unit_price * item_in.quantity
        line_del = product.delivery_charge * item_in.quantity
        line_dep = product.empty_can_deposit * item_in.quantity
        subtotal += line_sub
        delivery_total += line_del
        deposit_total += line_dep
        total_cans += item_in.quantity

        order_items.append(
            OrderItem(
                product_id=product.id,
                product_name=product.name,
                size_label=product.size_label,
                quantity=item_in.quantity,
                unit_price=product.unit_price,
                delivery_charge_per_unit=product.delivery_charge,
                empty_can_deposit_per_unit=product.empty_can_deposit,
                line_total=round(line_sub + line_del + line_dep, 2),
            )
        )

    total_amount = max(0.0, round(subtotal + delivery_total + deposit_total - payload.discount_amount, 2))
    order_number = f"JG-{datetime.now(timezone.utc).strftime('%y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    order = Order(
        order_number=order_number,
        tracking_token=generate_secure_token(24),
        shop_id=shop.id,
        customer_id=customer.id,
        created_by=principal.user.id,
        delivery_address_text=payload.full_address,
        house_number=payload.house_number,
        street=payload.street,
        landmark=payload.landmark,
        locality=payload.locality,
        city=payload.city,
        state=payload.state,
        pin_code=payload.pin_code,
        country=payload.country,
        delivery_lat=payload.latitude,
        delivery_lng=payload.longitude,
        google_place_id=payload.google_place_id,
        status=OrderStatus.CONFIRMED.value,
        payment_method=payload.payment_method,
        payment_status=PaymentStatus.PENDING.value,
        subtotal_amount=round(subtotal, 2),
        delivery_charge=round(delivery_total, 2),
        deposit_amount=round(deposit_total, 2),
        discount_amount=round(payload.discount_amount, 2),
        total_amount=total_amount,
        total_cans_qty=total_cans,
        requested_driver_id=payload.requested_driver_id,
        customer_notes=payload.customer_notes,
        items=order_items,
    )
    db.add(order)
    db.flush()

    db.add(
        DeliveryStatusHistory(
            order_id=order.id, previous_status=None, new_status=OrderStatus.CONFIRMED.value,
            changed_by=principal.user.id, note="Order created by shop",
        )
    )
    db.add(
        Payment(
            order_id=order.id, shop_id=shop.id, payment_method=payload.payment_method,
            amount=total_amount, status=PaymentStatus.PENDING.value,
            provider="COD" if payload.payment_method == PaymentMethod.CASH_ON_DELIVERY.value else "RAZORPAY",
        )
    )

    write_audit_log(
        db, action="ORDER_CREATED", entity_type="ORDER", entity_id=order.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"order_number": order.order_number, "total_amount": total_amount, "cans": total_cans},
    )
    db.commit()
    db.refresh(order)

    hub.publish_sync("admin:live", {"event": "order_created", "data": {"order_id": order.id, "order_number": order.order_number, "shop_id": shop.id}})
    return _serialize_order(db, order)


@router.get("/orders")
def list_orders(
    status_filter: Optional[str] = Query(None, alias="status"),
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    query = db.query(Order).filter(Order.shop_id == principal.shop_id)
    if status_filter:
        query = query.filter(Order.status == status_filter)
    orders = query.order_by(Order.created_at.desc()).all()
    return [_serialize_order(db, o) for o in orders]


@router.get("/orders/{order_id}")
def get_order_detail(
    order_id: str,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == principal.shop_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    data = _serialize_order(db, order)
    history = (
        db.query(DeliveryStatusHistory)
        .filter(DeliveryStatusHistory.order_id == order.id)
        .order_by(DeliveryStatusHistory.created_at.asc())
        .all()
    )
    data["timeline"] = [
        {"previous_status": h.previous_status, "new_status": h.new_status, "note": h.note, "created_at": h.created_at.isoformat()}
        for h in history
    ]
    return data


# --- Unit 6: Delivery Assignment ---

@router.post("/orders/{order_id}/assign")
def assign_order_driver(
    order_id: str,
    payload: AssignDriverRequest,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == principal.shop_id).with_for_update().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status in {OrderStatus.DELIVERED.value, OrderStatus.CANCELLED.value}:
        raise HTTPException(status_code=400, detail="Order cannot be assigned in its current status")

    if payload.mode == "ADMIN_ASSIST":
        order.needs_admin_assistance = True
        order.status = OrderStatus.AWAITING_DRIVER.value
        db.commit()
        hub.publish_sync("admin:live", {"event": "admin_assist_requested", "data": {"order_id": order.id, "order_number": order.order_number}})
        return _serialize_order(db, order)

    if payload.mode == "OFFER":
        # Offer delivery job to connected approved drivers
        connected = db.query(ShopDriverConnection).filter(
            ShopDriverConnection.shop_id == principal.shop_id,
            ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
        ).all()
        if not connected:
            raise HTTPException(status_code=400, detail="No connected drivers available for offers")
        order.status = OrderStatus.AWAITING_DRIVER.value
        _, _, _, est_earning, _ = estimate_driver_earning(db, order)
        for c in connected:
            drv = db.query(DriverProfile).filter(DriverProfile.id == c.driver_id).first()
            if drv:
                notify_user(
                    db, user_id=drv.user_id,
                    title="New Delivery Job Offer",
                    message=f"Order {order.order_number} ({order.total_cans_qty} cans) is available. Est. earning: Rs. {est_earning:.2f}",
                    category="DELIVERY", entity_type="ORDER", entity_id=order.id,
                )
        db.commit()
        return _serialize_order(db, order)

    if not payload.driver_id:
        raise HTTPException(status_code=400, detail="driver_id is required for direct assignment")

    conn = db.query(ShopDriverConnection).filter(
        ShopDriverConnection.shop_id == principal.shop_id,
        ShopDriverConnection.driver_id == payload.driver_id,
        ShopDriverConnection.status == ConnectionStatus.CONNECTED.value,
    ).first()
    if not conn:
        raise HTTPException(status_code=400, detail="Driver must be connected to this shop before direct assignment")

    driver = db.query(DriverProfile).filter(DriverProfile.id == payload.driver_id).first()
    if not driver:
        raise HTTPException(status_code=404, detail="Driver not found")

    # Deactivate any prior active assignments
    db.query(DeliveryAssignment).filter(
        DeliveryAssignment.order_id == order.id, DeliveryAssignment.is_active.is_(True)
    ).update({"is_active": False, "status": DeliveryStatus.CANCELLED.value})

    _, _, _, est_earning, _ = estimate_driver_earning(db, order)
    assignment = DeliveryAssignment(
        order_id=order.id,
        driver_id=driver.id,
        assigned_by=principal.user.id,
        assignment_type="DIRECT",
        status=DeliveryStatus.ASSIGNED.value,
        is_active=True,
        estimated_earning=est_earning,
    )
    db.add(assignment)
    prev_status = order.status
    order.assigned_driver_id = driver.id
    order.status = OrderStatus.ASSIGNED.value
    order.needs_admin_assistance = False
    db.add(
        DeliveryStatusHistory(
            order_id=order.id, previous_status=prev_status, new_status=OrderStatus.ASSIGNED.value,
            changed_by=principal.user.id, note=f"Assigned to driver {driver.full_name}",
        )
    )
    notify_user(
        db, user_id=driver.user_id,
        title="New Delivery Assigned",
        message=f"You have been assigned order {order.order_number} ({order.total_cans_qty} cans).",
        category="DELIVERY", entity_type="ORDER", entity_id=order.id,
    )
    db.commit()
    hub.publish_sync(f"shop:{principal.shop_id}", {"event": "order_updated", "data": {"order_id": order.id, "status": order.status}})
    hub.publish_sync("admin:live", {"event": "order_updated", "data": {"order_id": order.id, "status": order.status}})
    return _serialize_order(db, order)


@router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: str,
    payload: CancelOrderRequest,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == principal.shop_id).with_for_update().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    if order.status in {OrderStatus.OUT_FOR_DELIVERY.value, OrderStatus.REACHED_CUSTOMER.value, OrderStatus.DELIVERED.value, OrderStatus.CANCELLED.value}:
        raise HTTPException(status_code=400, detail="Order can no longer be cancelled")

    # Release reserved stock
    for it in order.items:
        inv = db.query(Inventory).filter(Inventory.product_id == it.product_id).first()
        if inv:
            inv.reserved_qty = max(0, inv.reserved_qty - it.quantity)
            db.add(
                StockTransaction(
                    shop_id=order.shop_id, product_id=it.product_id, order_id=order.id,
                    txn_type=StockTxnType.ORDER_RELEASED.value, bucket="FULL",
                    quantity_delta=it.quantity, balance_after=inv.available_qty,
                    reason=f"Order cancelled: {payload.reason}", performed_by=principal.user.id,
                )
            )
    prev = order.status
    order.status = OrderStatus.CANCELLED.value
    order.cancellation_reason = payload.reason
    db.query(DeliveryAssignment).filter(
        DeliveryAssignment.order_id == order.id, DeliveryAssignment.is_active.is_(True)
    ).update({"is_active": False, "status": DeliveryStatus.CANCELLED.value})
    db.add(
        DeliveryStatusHistory(
            order_id=order.id, previous_status=prev, new_status=OrderStatus.CANCELLED.value,
            changed_by=principal.user.id, note=payload.reason,
        )
    )
    db.commit()
    return _serialize_order(db, order)


# --- Unit 7: Financials & Invoice PDF ---

@router.get("/finance/summary")
def shop_finance_summary(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    shop_id = principal.shop_id
    now = datetime.now(timezone.utc)
    day_ago = now - timedelta(days=1)
    week_ago = now - timedelta(days=7)
    month_ago = now - timedelta(days=30)

    def rev_since(dt: datetime) -> float:
        return round(
            float(
                db.query(func.coalesce(func.sum(Order.total_amount), 0.0))
                .filter(Order.shop_id == shop_id, Order.status == OrderStatus.DELIVERED.value, Order.delivered_at >= dt)
                .scalar() or 0.0
            ),
            2,
        )

    delivery_charges = round(
        float(
            db.query(func.coalesce(func.sum(Order.delivery_charge), 0.0))
            .filter(Order.shop_id == shop_id, Order.status == OrderStatus.DELIVERED.value)
            .scalar() or 0.0
        ),
        2,
    )
    payments_received = round(
        float(
            db.query(func.coalesce(func.sum(Payment.amount), 0.0))
            .filter(Payment.shop_id == shop_id, Payment.status == PaymentStatus.PAID.value)
            .scalar() or 0.0
        ),
        2,
    )
    pending_payments = round(
        float(
            db.query(func.coalesce(func.sum(Payment.amount), 0.0))
            .filter(Payment.shop_id == shop_id, Payment.status.in_([PaymentStatus.PENDING.value, PaymentStatus.INITIATED.value]))
            .scalar() or 0.0
        ),
        2,
    )
    product_sales = (
        db.query(OrderItem.product_name, func.sum(OrderItem.quantity), func.sum(OrderItem.line_total))
        .join(Order, Order.id == OrderItem.order_id)
        .filter(Order.shop_id == shop_id, Order.status == OrderStatus.DELIVERED.value)
        .group_by(OrderItem.product_name)
        .all()
    )

    return {
        "daily_revenue": rev_since(day_ago),
        "weekly_revenue": rev_since(week_ago),
        "monthly_revenue": rev_since(month_ago),
        "delivery_charges_total": delivery_charges,
        "payments_received": payments_received,
        "pending_payments": pending_payments,
        "product_wise_sales": [
            {"product_name": n, "quantity_sold": int(q or 0), "revenue": round(float(r or 0), 2)}
            for n, q, r in product_sales
        ],
    }


@router.get("/orders/{order_id}/invoice")
def download_order_invoice(
    order_id: str,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    order = db.query(Order).filter(Order.id == order_id, Order.shop_id == principal.shop_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    shop = _require_shop(db, order.shop_id)
    customer = db.query(Customer).filter(Customer.id == order.customer_id).first()

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    w, h = A4
    y = h - 50
    c.setFont("Helvetica-Bold", 18)
    c.drawString(50, y, "JalGo Tax Invoice")
    y -= 24
    c.setFont("Helvetica", 10)
    c.drawString(50, y, f"Shop: {shop.shop_name} | {shop.city}, {shop.state} {shop.pin_code}")
    y -= 16
    if shop.gst_number:
        c.drawString(50, y, f"GSTIN: {shop.gst_number}")
        y -= 16
    c.drawString(50, y, f"Order #: {order.order_number} | Status: {order.status} | Payment: {order.payment_status}")
    y -= 16
    if customer:
        c.drawString(50, y, f"Customer: {customer.full_name} ({customer.phone})")
        y -= 16
    c.drawString(50, y, f"Delivery Address: {order.delivery_address_text}")
    y -= 30
    c.setFont("Helvetica-Bold", 10)
    c.drawString(50, y, "Item")
    c.drawString(280, y, "Qty")
    c.drawString(340, y, "Unit Price")
    c.drawString(440, y, "Line Total")
    y -= 16
    c.setFont("Helvetica", 10)
    for it in order.items:
        c.drawString(50, y, f"{it.product_name} ({it.size_label})")
        c.drawString(280, y, str(it.quantity))
        c.drawString(340, y, f"Rs. {it.unit_price:.2f}")
        c.drawString(440, y, f"Rs. {it.line_total:.2f}")
        y -= 16
    y -= 14
    c.setFont("Helvetica-Bold", 11)
    c.drawString(340, y, "Total Amount:")
    c.drawString(440, y, f"Rs. {order.total_amount:.2f}")
    c.save()
    buf.seek(0)
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="invoice_{order.order_number}.pdf"'},
    )


# --- Unit 8: Staff Management ---

@router.get("/staff")
def list_staff(principal: CurrentPrincipal = Depends(require_shop_member), db: Session = Depends(get_db)):
    rows = (
        db.query(ShopStaff, User)
        .join(User, User.id == ShopStaff.user_id)
        .filter(ShopStaff.shop_id == principal.shop_id)
        .all()
    )
    return [
        {
            "id": s.id,
            "user_id": u.id,
            "full_name": u.full_name,
            "email": u.email,
            "phone": u.phone,
            "staff_role": s.staff_role,
            "permissions": s.permissions,
            "is_active": s.is_active,
        }
        for s, u in rows
    ]


@router.post("/staff", status_code=201)
def create_staff(
    payload: StaffCreateRequest,
    principal: CurrentPrincipal = Depends(require_shop_member),
    db: Session = Depends(get_db),
):
    if RoleCode.SHOP_OWNER.value not in principal.roles and not principal.is_super_admin:
        raise HTTPException(status_code=403, detail="Only the Shop Owner can add staff")
    if payload.staff_role not in {RoleCode.SHOP_MANAGER.value, RoleCode.SHOP_DISPATCHER.value}:
        raise HTTPException(status_code=400, detail="staff_role must be SHOP_MANAGER or SHOP_DISPATCHER")
    if db.query(User).filter((User.phone == payload.phone) | (User.email == payload.email.lower())).first():
        raise HTTPException(status_code=409, detail="Phone or email already registered")

    user = User(
        full_name=payload.full_name,
        email=payload.email.lower(),
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        account_status=AccountStatus.ACTIVE.value,
    )
    db.add(user)
    db.flush()
    role = get_role_by_code(db, payload.staff_role)
    if role:
        db.add(UserRoleAssignment(user_id=user.id, role_id=role.id, assigned_by=principal.user.id))
    staff = ShopStaff(
        shop_id=principal.shop_id,
        user_id=user.id,
        staff_role=payload.staff_role,
        permissions=payload.permissions,
    )
    db.add(staff)
    db.commit()
    return {"id": staff.id, "user_id": user.id, "staff_role": staff.staff_role}
