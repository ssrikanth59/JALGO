from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "JalGo"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-only-change-in-production-jalgo-secret-key-min-32-chars"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30
    REFRESH_TOKEN_EXPIRE_DAYS: int = 14
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    PUBLIC_WEB_URL: str = "http://localhost:5173"
    API_BASE_URL: str = "http://localhost:8000"

    DATABASE_URL: str = "sqlite:///./jalgo_dev.db"

    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    GPS_UPDATE_MIN_INTERVAL_SECONDS: int = 5
    GPS_UPDATE_MAX_INTERVAL_SECONDS: int = 10
    GPS_UPDATE_MIN_DISTANCE_METERS: float = 15.0
    GPS_RETENTION_DAYS: int = 90

    GOOGLE_MAPS_API_KEY: str = ""
    GOOGLE_ROUTES_API_KEY: str = ""

    MSG91_AUTH_KEY: str = ""
    MSG91_OTP_TEMPLATE_ID: str = ""
    MSG91_SENDER_ID: str = "JALGO"

    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = ""

    FIREBASE_CREDENTIALS_PATH: str = ""
    FIREBASE_PROJECT_ID: str = ""

    AWS_REGION: str = "ap-south-1"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_S3_BUCKET: str = ""
    AWS_S3_PRESIGNED_EXPIRE_SECONDS: int = 900
    AWS_SES_SENDER_EMAIL: str = ""

    LOCAL_UPLOAD_DIR: str = "./uploads"
    MAX_UPLOAD_SIZE_MB: int = 10

    DEFAULT_CITY: str = "Hyderabad"
    DEFAULT_STATE: str = "Telangana"
    DEFAULT_COUNTRY: str = "India"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.DATABASE_URL.startswith(("postgresql", "postgres://"))

    @property
    def is_sqlite(self) -> bool:
        return self.DATABASE_URL.startswith("sqlite")

    def integration_status(self) -> dict:
        return {
            "database": "postgresql" if self.is_postgres else "sqlite_dev",
            "google_maps": bool(self.GOOGLE_MAPS_API_KEY),
            "google_routes": bool(self.GOOGLE_ROUTES_API_KEY or self.GOOGLE_MAPS_API_KEY),
            "msg91": bool(self.MSG91_AUTH_KEY and self.MSG91_OTP_TEMPLATE_ID),
            "razorpay": bool(self.RAZORPAY_KEY_ID and self.RAZORPAY_KEY_SECRET),
            "razorpay_webhook": bool(self.RAZORPAY_WEBHOOK_SECRET),
            "firebase_fcm": bool(self.FIREBASE_CREDENTIALS_PATH),
            "aws_s3": bool(self.AWS_S3_BUCKET and self.AWS_ACCESS_KEY_ID and self.AWS_SECRET_ACCESS_KEY),
            "aws_ses": bool(self.AWS_SES_SENDER_EMAIL and self.AWS_ACCESS_KEY_ID and self.AWS_SECRET_ACCESS_KEY),
            "redis_configured": bool(self.REDIS_URL),
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
