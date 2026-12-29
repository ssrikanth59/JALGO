from datetime import datetime
from typing import List, Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.constants import DeliveryStatus, OrderStatus, PaymentMethod, PaymentStatus
from app.database.session import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class Customer(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "customers"

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    phone: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    addresses: Mapped[List["CustomerAddress"]] = relationship(back_populates="customer", cascade="all, delete-orphan")


class CustomerAddress(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "customer_addresses"

    customer_id: Mapped[str] = mapped_column(ForeignKey("customers.id", ondelete="CASCADE"), index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(60), default="Home", nullable=False)
    full_address: Mapped[str] = mapped_column(Text, nullable=False)
    house_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    street: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    landmark: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    locality: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", nullable=False)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    pin_code: Mapped[str] = mapped_column(String(15), nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="India", nullable=False)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    google_place_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    is_default: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    customer: Mapped["Customer"] = relationship(back_populates="addresses")


class Order(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "orders"

    order_number: Mapped[str] = mapped_column(String(40), unique=True, index=True, nullable=False)
    tracking_token: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="RESTRICT"), index=True, nullable=False)
    branch_id: Mapped[Optional[str]] = mapped_column(ForeignKey("shop_branches.id", ondelete="SET NULL"), nullable=True)
    customer_id: Mapped[str] = mapped_column(ForeignKey("customers.id", ondelete="RESTRICT"), index=True, nullable=False)
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)

    # Immutable snapshot of delivery address for the order
    delivery_address_text: Mapped[str] = mapped_column(Text, nullable=False)
    house_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    street: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    landmark: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    locality: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", nullable=False)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    pin_code: Mapped[str] = mapped_column(String(15), nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="India", nullable=False)
    delivery_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    delivery_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    google_place_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    status: Mapped[str] = mapped_column(String(40), default=OrderStatus.CONFIRMED.value, index=True, nullable=False)
    payment_method: Mapped[str] = mapped_column(
        String(30), default=PaymentMethod.CASH_ON_DELIVERY.value, nullable=False
    )
    payment_status: Mapped[str] = mapped_column(
        String(30), default=PaymentStatus.PENDING.value, index=True, nullable=False
    )

    subtotal_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    delivery_charge: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    deposit_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    discount_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_cans_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    requested_driver_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("driver_profiles.id", ondelete="SET NULL"), nullable=True
    )
    assigned_driver_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("driver_profiles.id", ondelete="SET NULL"), index=True, nullable=True
    )
    needs_admin_assistance: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    customer_notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    cancellation_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    scheduled_for: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    delivered_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    items: Mapped[List["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "order_items"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id", ondelete="RESTRICT"), nullable=False)
    product_name: Mapped[str] = mapped_column(String(150), nullable=False)
    size_label: Mapped[str] = mapped_column(String(50), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    unit_price: Mapped[float] = mapped_column(Float, nullable=False)
    delivery_charge_per_unit: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    empty_can_deposit_per_unit: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    line_total: Mapped[float] = mapped_column(Float, nullable=False)

    order: Mapped["Order"] = relationship(back_populates="items")


class DeliveryAssignment(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "delivery_assignments"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False)
    driver_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("driver_profiles.id", ondelete="SET NULL"), index=True, nullable=True
    )
    assigned_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    assignment_type: Mapped[str] = mapped_column(String(30), default="DIRECT", nullable=False)  # DIRECT | OFFER | ADMIN
    status: Mapped[str] = mapped_column(
        String(40), default=DeliveryStatus.ASSIGNED.value, index=True, nullable=False
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, index=True, nullable=False)
    estimated_earning: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reached_shop_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    picked_up_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    out_for_delivery_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    reached_customer_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    failure_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    empty_cans_collected: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)


class DeliveryStatusHistory(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "delivery_status_history"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False)
    assignment_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("delivery_assignments.id", ondelete="CASCADE"), nullable=True
    )
    previous_status: Mapped[Optional[str]] = mapped_column(String(40), nullable=True)
    new_status: Mapped[str] = mapped_column(String(40), nullable=False)
    changed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class DeliveryLocation(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "delivery_locations"

    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    order_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("orders.id", ondelete="SET NULL"), index=True, nullable=True
    )
    latitude: Mapped[float] = mapped_column(Float, nullable=False)
    longitude: Mapped[float] = mapped_column(Float, nullable=False)
    accuracy_meters: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    speed_mps: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    heading: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(30), default="DEVICE_GPS", nullable=False)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True, nullable=False)


class DeliveryProof(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "delivery_proof"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False)
    assignment_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("delivery_assignments.id", ondelete="SET NULL"), nullable=True
    )
    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="RESTRICT"), nullable=False)
    proof_type: Mapped[str] = mapped_column(String(30), default="CONFIRMATION", nullable=False)  # OTP | PHOTO | SIGNATURE | CONFIRMATION
    recipient_name: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    otp_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    photo_storage_key: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    signature_data: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    empty_cans_returned: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)


class DeliveryRoute(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "delivery_routes"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="CASCADE"), index=True, nullable=False)
    origin_lat: Mapped[float] = mapped_column(Float, nullable=False)
    origin_lng: Mapped[float] = mapped_column(Float, nullable=False)
    destination_lat: Mapped[float] = mapped_column(Float, nullable=False)
    destination_lng: Mapped[float] = mapped_column(Float, nullable=False)
    distance_meters: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    duration_seconds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    encoded_polyline: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    provider: Mapped[str] = mapped_column(String(40), default="GOOGLE_ROUTES", nullable=False)
    route_meta: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
