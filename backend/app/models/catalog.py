from typing import Optional

from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database.session import Base
from app.models.base import TimestampMixin, UUIDPrimaryKeyMixin


class ProductCategory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "product_categories"

    name: Mapped[str] = mapped_column(String(100), unique=True, nullable=False)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)


class Product(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "products"

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    category_id: Mapped[Optional[str]] = mapped_column(
        ForeignKey("product_categories.id", ondelete="SET NULL"), nullable=True
    )
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    sku: Mapped[Optional[str]] = mapped_column(String(60), nullable=True)
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    size_label: Mapped[str] = mapped_column(String(50), nullable=False)  # e.g., "20L Can", "10L Can", "1L Case"
    volume_liters: Mapped[float] = mapped_column(Float, default=20.0, nullable=False)
    unit_price: Mapped[float] = mapped_column(Float, nullable=False)
    delivery_charge: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    empty_can_deposit: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    is_returnable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_available: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    min_order_qty: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    image_url: Mapped[Optional[str]] = mapped_column(String(512), nullable=True)

    inventory: Mapped[Optional["Inventory"]] = relationship(
        back_populates="product", uselist=False, cascade="all, delete-orphan"
    )


class Inventory(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "inventory"
    __table_args__ = (UniqueConstraint("shop_id", "product_id", name="uq_inventory_shop_product"),)

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False)
    full_cans_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    reserved_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    empty_cans_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    damaged_cans_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    returned_cans_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    low_stock_threshold: Mapped[int] = mapped_column(Integer, default=10, nullable=False)

    product: Mapped["Product"] = relationship(back_populates="inventory")

    @property
    def available_qty(self) -> int:
        return max(0, self.full_cans_qty - self.reserved_qty)


class StockTransaction(Base, UUIDPrimaryKeyMixin, TimestampMixin):
    __tablename__ = "stock_transactions"

    shop_id: Mapped[str] = mapped_column(ForeignKey("shop_profiles.id", ondelete="CASCADE"), index=True, nullable=False)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False)
    order_id: Mapped[Optional[str]] = mapped_column(String(36), nullable=True)
    txn_type: Mapped[str] = mapped_column(String(40), nullable=False)
    bucket: Mapped[str] = mapped_column(String(20), default="FULL", nullable=False)  # FULL | EMPTY | DAMAGED | RETURNED
    quantity_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    performed_by: Mapped[Optional[str]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
