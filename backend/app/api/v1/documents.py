from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.database.session import get_db
from app.models.actors import RegistrationDocument
from app.permissions.dependencies import CurrentPrincipal, get_current_principal
from app.services.audit import write_audit_log
from app.services.integrations import get_document_download_url, store_document_bytes

router = APIRouter(prefix="/documents", tags=["Document Storage"])


@router.post("/upload")
async def upload_document(
    document_type: str = Form(...),
    document_number: Optional[str] = Form(None),
    owner_type: Optional[str] = Form(None),
    file: UploadFile = File(...),
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    resolved_type = (owner_type or ("SHOP" if principal.shop_id else "DRIVER")).upper()
    if resolved_type == "SHOP":
        if not principal.shop_id:
            raise HTTPException(status_code=403, detail="No shop profile linked to account")
        owner_id = principal.shop_id
    elif resolved_type == "DRIVER":
        if not principal.driver_id:
            raise HTTPException(status_code=403, detail="No driver profile linked to account")
        owner_id = principal.driver_id
    else:
        raise HTTPException(status_code=400, detail="owner_type must be SHOP or DRIVER")

    data = await file.read()
    try:
        backend, key = store_document_bytes(
            owner_type=resolved_type,
            owner_id=owner_id,
            original_filename=file.filename or "document",
            content_type=file.content_type or "application/octet-stream",
            data=data,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    doc = RegistrationDocument(
        owner_type=resolved_type,
        owner_id=owner_id,
        document_type=document_type.upper(),
        file_name=file.filename or "document",
        content_type=file.content_type or "application/octet-stream",
        storage_backend=backend,
        storage_key=key,
        file_size_bytes=len(data),
        document_number=document_number,
        uploaded_by=principal.user.id,
    )
    db.add(doc)
    write_audit_log(
        db, action="DOCUMENT_UPLOADED", entity_type="DOCUMENT", entity_id=doc.id,
        actor_user_id=principal.user.id, actor_role=principal.primary_role(),
        new_value={"owner_type": resolved_type, "document_type": doc.document_type, "backend": backend},
    )
    db.commit()
    db.refresh(doc)
    return {
        "id": doc.id,
        "document_type": doc.document_type,
        "file_name": doc.file_name,
        "storage_backend": doc.storage_backend,
        "verification_status": doc.verification_status,
        "created_at": doc.created_at.isoformat(),
    }


@router.get("/mine")
def list_my_documents(
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    rows = []
    if principal.shop_id:
        rows.extend(
            db.query(RegistrationDocument)
            .filter(RegistrationDocument.owner_type == "SHOP", RegistrationDocument.owner_id == principal.shop_id)
            .all()
        )
    if principal.driver_id:
        rows.extend(
            db.query(RegistrationDocument)
            .filter(RegistrationDocument.owner_type == "DRIVER", RegistrationDocument.owner_id == principal.driver_id)
            .all()
        )
    return [
        {
            "id": d.id,
            "owner_type": d.owner_type,
            "document_type": d.document_type,
            "file_name": d.file_name,
            "document_number": d.document_number,
            "storage_backend": d.storage_backend,
            "verification_status": d.verification_status,
            "rejection_reason": d.rejection_reason,
            "created_at": d.created_at.isoformat(),
        }
        for d in rows
    ]


@router.get("/{doc_id}/download")
def download_document(
    doc_id: str,
    principal: CurrentPrincipal = Depends(get_current_principal),
    db: Session = Depends(get_db),
):
    doc = db.query(RegistrationDocument).filter(RegistrationDocument.id == doc_id).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    allowed = (
        principal.is_admin
        or (doc.owner_type == "SHOP" and doc.owner_id == principal.shop_id)
        or (doc.owner_type == "DRIVER" and doc.owner_id == principal.driver_id)
    )
    if not allowed:
        raise HTTPException(status_code=403, detail="Access denied")

    if doc.storage_backend == "S3":
        url = get_document_download_url(doc.storage_backend, doc.storage_key)
        return {"presigned_url": url}

    base_dir = Path(settings.LOCAL_UPLOAD_DIR).resolve()
    target = (base_dir / doc.storage_key).resolve()
    if not str(target).startswith(str(base_dir)) or not target.exists():
        raise HTTPException(status_code=404, detail="Stored file not found")
    return FileResponse(path=target, media_type=doc.content_type, filename=doc.file_name)
