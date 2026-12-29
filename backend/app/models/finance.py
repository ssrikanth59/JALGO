from datetime import datetime
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.constants import PaymentStatus, PayoutStatus
from app.database.session import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin, utcnow


class CommissionRule(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "commission_rules"

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    scope: Mapped[str] = mapped_column(String(30), default="GLOBAL", nullable=False)  # GLOBAL | SHOP | SERVICE_AREA
    shop_id: Mapped[Optional[str]] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), nullable=True)
    service_area_id: Mapped[Optional[str]] = mapped_column(ForeignKey("service_areas.id", ondelete="SET NULL"), nullable=True)
    platform_commission_percent: Mapped[float] = mapped_column(Float, default=10.0, nullable=False)
    driver_base_pay: Mapped[float] = mapped_column(Float, default=20.0, nullable=False)
    driver_per_can_pay: Mapped[float] = mapped_column(Float, default=5.0, nullable=False)
    driver_commission_percent: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    delivery_charge_default: Mapped[float] = mapped_column(Float, default=15.0, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    effective_from: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Payment(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "payments"

    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"), index=True, nullable=False)
    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="RESTRICT"), index=True, nullable=False)
    payment_method: Mapped[str] = mapped_column(String(30), nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="INR", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default=PaymentStatus.PENDING.value, index=True, nullable=False)
    provider: Mapped[str] = mapped_column(String(30), default="RAZORPAY", nullable=False)
    provider_order_id: Mapped[Optional[str]] = mapped_column(String(120), unique=True, index=True, nullable=True)
    provider_payment_id: Mapped[Optional[str]] = mapped_column(String(120), unique=True, index=True, nullable=True)
    provider_signature: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    webhook_verified: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    meta: Mapped[Optional[dict]] = mapped_column(JSON, default=dict, nullable=True)


class Refund(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "refunds"

    payment_id: Mapped[str] = mapped_column(ForeignKey("payments.id", ondelete="RESTRICT"), index=True, nullable=False)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"), index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", nullable=False)
    provider_refund_id: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    processed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    processed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class DriverEarning(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "driver_earnings"

    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="RESTRICT"), index=True, nullable=False)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id", ondelete="RESTRICT"), unique=True, index=True, nullable=False)
    assignment_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("delivery_assignments.id", ondelete="SET NULL"), nullable=True
    )
    commission_rule_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("commission_rules.id", ondelete="SET NULL"), nullable=True
    )
    base_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    per_can_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    commission_amount: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    total_earning: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    status: Mapped[str] = mapped_column(String(30), default="PENDING", index=True, nullable=False)  # PENDING | APPROVED | PAID
    payout_id: Mapped[Optional[str]] = mapped_column(ForeignKey("payouts.id", ondelete="SET NULL"), nullable=True)
    earned_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, nullable=False)


class Payout(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "payouts"

    driver_id: Mapped[str] = mapped_column(ForeignKey("driver_profiles.id", ondelete="RESTRICT"), index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    currency: Mapped[str] = mapped_column(String(10), default="INR", nullable=False)
    status: Mapped[str] = mapped_column(String(30), default=PayoutStatus.PENDING.value, index=True, nullable=False)
    reference_number: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    approved_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    approved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    paid_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
