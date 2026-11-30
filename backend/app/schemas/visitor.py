from typing import Optional, Annotated
from pydantic import BaseModel, Field, StringConstraints

class CheckinRequest(BaseModel):
    fullname: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=150)] = Field(..., description="Nama lengkap pengunjung")
    institution: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=150)] = Field(..., description="Asal instansi atau perusahaan")
    representing: Optional[str] = Field(None, max_length=150, description="Pihak atau pejabat yang dikunjungi")
    purpose: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)] = Field(..., description="Tujuan atau keperluan kunjungan")
    id_pass: Optional[int] = Field(None, description="ID pass yang dipilih")
    no_pass: Optional[str] = Field(None, description="Nomor pass yang dipilih (misal: 01)")
    photo_base64: str = Field(..., min_length=100, description="Data foto wajib format base64 dari kamera")

class VisitorResponse(BaseModel):
    id_visitor: int
    id_pass: int
    no_pass: Optional[str] = None
    fullname: str
    institution: Optional[str] = None
    representing: Optional[str] = None
    purpose: Optional[str] = None
    check_in_at: str
    check_out_at: Optional[str] = None
    capture_id: str
    is_active: bool

class CheckoutRequest(BaseModel):
    id_visitor: Optional[int] = Field(None, description="ID pengunjung yang akan check-out")
    no_pass: Optional[str] = Field(None, description="Nomor kartu pass yang dikembalikan")
    notes: Optional[str] = Field(None, max_length=500, description="Catatan kepulangan opsional")

class RejectRegistrationRequest(BaseModel):
    reason: str = Field(..., min_length=1, max_length=500, description="Alasan penolakan registrasi")

class VisitorUpdateRequest(BaseModel):
    fullname: Optional[str] = Field(None, min_length=2, max_length=150, description="Nama lengkap pengunjung")
    institution: Optional[str] = Field(None, max_length=150, description="Asal instansi atau perusahaan")
    representing: Optional[str] = Field(None, max_length=150, description="Pihak atau pejabat yang dikunjungi")
    purpose: Optional[str] = Field(None, max_length=1000, description="Tujuan atau keperluan kunjungan")
    id_pass: Optional[int] = Field(None, description="ID pass baru jika ingin dipindahkan (hanya berlaku jika status PENDING)")


