"""HTTP routes for CAD handoff; raw uploads use the existing artifact API."""
from fastapi import Depends
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from typing import Literal

from .errors import HarnessError


class IntakeRef(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    artifact_id: str = Field(min_length=1, max_length=200)
    sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    media_type: str | None = None
    size_bytes: int | None = Field(default=None, ge=0)


class CadIntakeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_revision: int = Field(ge=0)
    cad_ref: IntakeRef
    survey_ref: IntakeRef
    source_up_axis: Literal["Y", "Z"]
    declared_length_unit: Literal["mm", "cm", "m"]
    approved_change_request_id: str | None = Field(default=None, max_length=200)


def register_intake_routes(app, harness, actor_dependency, json_dependency, idempotency_dependency):
    def body(payload=Depends(json_dependency)):
        try:
            return CadIntakeRequest.model_validate(payload).model_dump(exclude_unset=True)
        except ValidationError:
            raise HarnessError("INVALID_REQUEST", "CAD 受理字段不符合契约。", 422)

    @app.post("/api/v1/projects/{project_id}/cad-intakes", status_code=202)
    def create(project_id: str, payload=Depends(body), current=Depends(actor_dependency),
               key=Depends(idempotency_dependency)):
        return harness.create_cad_intake(current, project_id, payload, key)

    @app.get("/api/v1/projects/{project_id}/cad-intakes/{intake_id}")
    def get(project_id: str, intake_id: str, current=Depends(actor_dependency)):
        return harness.get_cad_intake(current, project_id, intake_id)
