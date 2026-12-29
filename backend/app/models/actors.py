from datetime import date, datetime
from typing import List, Optional

from sqlalchemy import (
    Boolean, Date, DateTime, Float, ForeignKey, Integer, JSON, String, Text, UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.constants import ApprovalStatus, ConnectionStatus, DriverAvailability
from app.database.session import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class ServiceArea(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "service_areas"

    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", index=True, nullable=False)
    district: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="India", nullable=False)
    pin_codes: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    center_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    center_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    radius_km: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    boundary_geojson: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class ShopProfile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "shop_profiles"

    owner_user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), index=True, nullable=False)
    shop_name: Mapped[str] = mapped_column(String(180), index=True, nullable=False)
    owner_name: Mapped[str] = mapped_column(String(150), nullable=False)
    business_type: Mapped[str] = mapped_column(String(80), default="WATER_PLANT", nullable=False)
    mobile_number: Mapped[str] = mapped_column(String(20), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    # Full structured address & GPS coordinates
    full_address: Mapped[str] = mapped_column(Text, nullable=False)
    house_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    street: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    landmark: Mapped[Optional[str]] = mapped_column(String(150), nullable=True)
    locality: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", index=True, nullable=False)
    district: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    pin_code: Mapped[str] = mapped_column(String(15), index=True, nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="India", nullable=False)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    google_place_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)

    opening_hours: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    water_products_offered: Mapped[Optional[list]] = mapped_column(JSON, default=list, nullable=True)
    daily_supply_capacity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    current_stock_summary: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    min_order_quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    service_areas: Mapped[Optional[list]] = mapped_column(JSON, default=list, nullable=True)
    delivery_capacity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    drivers_required: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_connected_drivers: Mapped[int] = mapped_column(Integer, default=25, nullable=False)
    gst_number: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    business_registration_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)

    approval_status: Mapped[str] = mapped_column(
        String(30), default=ApprovalStatus.PENDING.value, index=True, nullable=False
    )
    rejection_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    extra_fields: Mapped[Optional[dict]] = mapped_column(JSON, default=dict, nullable=True)

    branches: Mapped[List["ShopBranch"]] = relationship(back_populates="shop", cascade="all, delete-orphan")
    staff: Mapped[List["ShopStaff"]] = relationship(back_populates="shop", cascade="all, delete-orphan")


class ShopBranch(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "shop_branches"

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    branch_name: Mapped[str] = mapped_column(String(150), nullable=False)
    contact_phone: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    full_address: Mapped[str] = mapped_column(Text, nullable=False)
    locality: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", nullable=False)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    pin_code: Mapped[str] = mapped_column(String(15), nullable=False)
    latitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    longitude: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    google_place_id: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    opening_hours: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    shop: Mapped["ShopProfile"] = relationship(back_populates="branches")


class ShopStaff(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "shop_staff"
    __table_args__ = (UniqueConstraint("shop_id", "user_id", name="uq_shop_staff_user"),)

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    staff_role: Mapped[str] = mapped_column(String(40), nullable=False)  # SHOP_MANAGER | SHOP_DISPATCHER | ACCOUNTS
    permissions: Mapped[list] = mapped_column(JSON, default=list, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    shop: Mapped["ShopProfile"] = relationship(back_populates="staff")


class DriverProfile(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "driver_profiles"

    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    mobile_number: Mapped[str] = mapped_column(String(20), nullable=False)
    email: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    date_of_birth: Mapped[Optional[date]] = mapped_column(Date, nullable=True)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    city: Mapped[str] = mapped_column(String(100), default="Hyderabad", index=True, nullable=False)
    state: Mapped[str] = mapped_column(String(100), default="Telangana", nullable=False)
    pin_code: Mapped[Optional[str]] = mapped_column(String(15), nullable=True)
    profile_image_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)
    emergency_contact_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    emergency_contact_phone: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)

    employment_type: Mapped[str] = mapped_column(String(30), default="FULL_TIME", nullable=False)  # FULL_TIME | PART_TIME
    working_hours: Mapped[Optional[dict]] = mapped_column(JSON, nullable=True)
    preferred_service_areas: Mapped[Optional[list]] = mapped_column(JSON, default=list, nullable=True)
    preferred_location: Mapped[Optional[str]] = mapped_column(String(200), nullable=True)
    max_daily_deliveries: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    experience_years: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    max_connected_shops: Mapped[int] = mapped_column(Integer, default=5, nullable=False)

    license_number: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    license_expiry: Mapped[Optional[date]] = mapped_column(Date, nullable=True)

    availability_status: Mapped[str] = mapped_column(
        String(30), default=DriverAvailability.OFFLINE.value, index=True, nullable=False
    )
    active_service_zone: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    is_sharing_location: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    location_consent_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    current_lat: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    current_lng: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    current_accuracy_m: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    current_speed_mps: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    current_heading: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    last_location_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    approval_status: Mapped[str] = mapped_column(
        String(30), default=ApprovalStatus.PENDING.value, index=True, nullable=False
    )
    rejection_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    rating_avg: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    rating_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    extra_fields: Mapped[Optional[dict]] = mapped_column(JSON, default=dict, nullable=True)

    vehicles: Mapped[List["DriverVehicle"]] = relationship(back_populates="driver", cascade="all, delete-orphan")


class DriverVehicle(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "driver_vehicles"

    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    vehicle_type: Mapped[str] = mapped_column(String(60), nullable=False)  # BIKE | AUTO | MINI_TRUCK | CARGO_VAN | PICKUP
    registration_number: Mapped[str] = mapped_column(String(40), index=True, nullable=False)
    capacity_cans: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    model_name: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    driver: Mapped["DriverProfile"] = relationship(back_populates="vehicles")


class RegistrationDocument(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "registration_documents"

    owner_type: Mapped[str] = mapped_column(String(20), index=True, nullable=False)  # SHOP | DRIVER
    owner_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    document_type: Mapped[str] = mapped_column(String(60), nullable=False)
    file_name: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(120), nullable=False)
    storage_backend: Mapped[str] = mapped_column(String(20), default="LOCAL", nullable=False)  # S3 | LOCAL
    storage_key: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    document_number: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    verification_status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    rejection_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    verified_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    verified_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    uploaded_by: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False)


class VerificationHistory(Base, UUIDPrimaryKeyMixin):
    __tablename__ = "verification_history"

    entity_type: Mapped[str] = mapped_column(String(30), index=True, nullable=False)  # SHOP | DRIVER | DOCUMENT
    entity_id: Mapped[str] = mapped_column(String(36), index=True, nullable=False)
    previous_status: Mapped[Optional[str]] = mapped_column(String(30), nullable=True)
    new_status: Mapped[str] = mapped_column(String(30), nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    reviewed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class ShopDriverConnection(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "shop_driver_connections"
    __table_args__ = (UniqueConstraint("shop_id", "driver_id", name="uq_shop_driver_connection"),)

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    initiated_by: Mapped[str] = mapped_column(String(20), nullable=False)  # SHOP | DRIVER | ADMIN
    status: Mapped[str] = mapped_column(
        String(30), default=ConnectionStatus.PENDING_SHOP.value, index=True, nullable=False
    )
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    approved_by_admin: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    connected_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    blocked_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
