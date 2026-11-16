"""Customer projection invariants against real service transactions and HTTP."""
import pytest
from fastapi.testclient import TestClient

from engineering_harness.api import create_app
from engineering_harness.config import Settings
from engineering_harness.contracts import NODES
from engineering_harness.errors import HarnessError
from engineering_harness.service import Harness


@pytest.fixture
def setup(tmp_path):
    h = Harness(Settings(database_url=f"sqlite:///{tmp_path / 'customer.db'}", data_dir=tmp_path / "data", environment="pilot"))
    admin = h.authenticate(h.bootstrap()["token"])
    pid = h.create_project(admin, {"name": "客户改造", "description": "internal private notes", "budget": "500.00"})["id"]
    def user(roles, clearance="INTERNAL"):
        result = h.create_user(admin, {"name": "member"})
        h.grant_member(admin, pid, {"user_id": result["id"], "roles": roles, "clearance": clearance})
        return h.authenticate(result["token"]), result["token"]
    customer, token = user(["customer"])
    publisher, _ = user(["publisher"], "RESTRICTED")
    def upload(text, classification="INTERNAL"):
        return h.upload_artifact(admin, pid, "方案.txt", text.encode(), "text/plain", classification=classification)
    bindings = [{"role": role, "artifact": h.ref(upload("private " + role))}
                for role in NODES["publication"]["required_input_roles"]]
    baseline = h.create_baseline(admin, pid, {"bindings": bindings})
    run = h.create_run(admin, pid, {"stage": "publication", "baseline_id": baseline["id"]}, "release-run-001")
    artifacts = {role: upload("approved " + role) for role in NODES["publication"]["output_roles"]}
    run = h.attach_outputs(admin, pid, run["id"], {"expected_revision": run["revision"],
        "bindings": [{"role": role, "artifact": h.ref(asset)} for role, asset in artifacts.items()]})
    review = h.submit_review(publisher, pid, run["id"], {"expected_revision": run["revision"], "decision": "APPROVE",
        "comment": "check exact report", "target_refs": [b["artifact"] for b in run["outputs"]]})
    payload = {"audience": "customer", "bindings": [{"role": "report", "artifact": h.ref(artifacts["report"])}]}
    release = h.create_publication(publisher, pid, payload, "release-publish-001")
    yield h, admin, pid, customer, token, publisher, release, artifacts, baseline, user
    h.db.close()


def test_customer_only_receives_frozen_published_projection(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    result = h.get_customer_project(customer, pid)
    assert set(result) == {"id", "name", "status", "publications", "read_only"}
    assert result["read_only"] and result["status"] == "RESULTS_AVAILABLE"
    assert len(result["publications"]) == 1
    output = result["publications"][0]
    assert output["manifest_hash"] == release["manifest_hash"]
    assert [a["artifact_id"] for a in output["artifacts"]] == [artifacts["report"]["id"]]
    meta, data = h.read_customer_artifact(customer, pid, release["id"], artifacts["report"]["id"])
    assert data == b"approved report" and "metadata" not in meta
    with pytest.raises(HarnessError):
        h.read_customer_artifact(customer, pid, release["id"], baseline["bindings"][0]["artifact"]["artifact_id"])


def test_approved_cad_revision_withdraws_old_customer_result_without_overwriting_it(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    change = h.create_customer_change_request(customer, pid, {
        "publication_id": release["id"], "manifest_hash": release["manifest_hash"], "reason": "更新产线布局"}, "cad-change-001")
    record = h.list_change_requests(admin, pid)["items"][0]
    h.decide_change_request(admin, pid, change["id"], {
        "expected_revision": record["revision"], "decision": "APPROVE", "comment": "批准新一轮设计"})
    cad = h.upload_artifact(admin, pid, "new.step", b"ISO-10303-21;", "application/step")
    survey = h.upload_artifact(admin, pid, "survey.json", b"{}", "application/json")
    h.create_cad_intake(admin, pid, {
        "expected_revision": h.get_project(admin, pid)["revision"], "cad_ref": h.ref(cad), "survey_ref": h.ref(survey),
        "source_up_axis": "Z", "declared_length_unit": "mm", "approved_change_request_id": change["id"]}, "new-cad-001")
    assert h.get_customer_project(customer, pid)["publications"] == []
    with pytest.raises(HarnessError):
        h.read_customer_artifact(customer, pid, release["id"], artifacts["report"]["id"])
    with h.db.transaction(False) as u:
        assert u.get(release["id"]) == release
    assert h.read_artifact(admin, pid, artifacts["report"]["id"])[1] == b"approved report"


def test_customer_cannot_enter_internal_read_or_write_surfaces(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    calls = [lambda: h.list_projects(customer), lambda: h.get_project(customer, pid), lambda: h.list_tools(customer),
             lambda: h.list_events(customer, pid), lambda: h.list_runs(customer, pid),
             lambda: h.read_artifact(customer, pid, artifacts["report"]["id"]),
             lambda: h.create_project(customer, {"name": "unauthorized"}),
             lambda: h.upload_artifact(customer, pid, "edit", b"edit", "text/plain"),
             lambda: h.create_baseline(customer, pid, {"bindings": []}),
             lambda: h.create_publication(customer, pid, {"bindings": []}, "forbidden-release"),
             lambda: h.list_change_requests(customer, pid)]
    for call in calls:
        with pytest.raises(HarnessError) as error:
            call()
        assert error.value.code == "CUSTOMER_PORTAL_ONLY"


def test_customer_role_cannot_mix_or_upgrade_and_revocation_stays_effective(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    for roles in (["customer", "publisher"], ["project_manager"]):
        with pytest.raises(HarnessError) as error:
            h.grant_member(admin, pid, {"user_id": customer.user_id, "roles": roles})
        assert error.value.code == "CUSTOMER_ROLE_EXCLUSIVE"
    with pytest.raises(HarnessError):
        h.grant_member(admin, pid, {"user_id": publisher.user_id, "roles": ["customer"]})
    h.grant_member(admin, pid, {"user_id": customer.user_id, "roles": ["customer"], "enabled": False})
    assert h.list_customer_projects(customer)["items"] == []
    with pytest.raises(HarnessError):
        h.get_customer_publication(customer, pid, release["id"])
    with pytest.raises(HarnessError):
        h.create_project(customer, {"name": "disabled customer escape"})


@pytest.mark.parametrize("revoke", ["reviewer", "clearance", "user"])
def test_download_rechecks_current_authorization(setup, revoke):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    if revoke == "reviewer":
        h.grant_member(admin, pid, {"user_id": publisher.user_id, "roles": ["viewer"]})
    elif revoke == "clearance":
        h.grant_member(admin, pid, {"user_id": customer.user_id, "roles": ["customer"], "clearance": "PUBLIC"})
    else:
        h.create_user(admin, {"user_id": customer.user_id, "enabled": False})
    with pytest.raises(HarnessError):
        h.read_customer_artifact(customer, pid, release["id"], artifacts["report"]["id"])


def test_other_tenant_and_internal_publication_are_not_customer_results(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    other = h.authenticate(h.bootstrap("other")["token"])
    with pytest.raises(HarnessError) as error:
        h.get_customer_project(other, pid)
    assert error.value.status == 404
    internal = h.create_publication(publisher, pid, {"audience": "internal", "bindings": release["bindings"]}, "internal-publish-001")
    with pytest.raises(HarnessError) as error:
        h.get_customer_publication(customer, pid, internal["id"])
    assert error.value.status == 404
    assert len(h.get_customer_project(customer, pid)["publications"]) == 1


def test_change_request_is_idempotent_version_bound_and_does_not_mutate_release(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    before = h.get_customer_publication(customer, pid, release["id"])
    payload = {"publication_id": release["id"], "manifest_hash": release["manifest_hash"], "reason": "提高节拍"}
    created = h.create_customer_change_request(customer, pid, payload, "change-request-001")
    assert created == h.create_customer_change_request(customer, pid, payload, "change-request-001")
    with pytest.raises(HarnessError) as error:
        h.create_customer_change_request(customer, pid, {**payload, "manifest_hash": "0" * 64}, "change-request-002")
    assert error.value.code == "RELEASE_VERSION_MISMATCH"
    record = h.list_change_requests(admin, pid)["items"][0]
    decision = {"expected_revision": record["revision"], "decision": "APPROVE", "comment": "评估范围后再重算"}
    with pytest.raises(HarnessError):
        h.decide_change_request(customer, pid, record["id"], decision)
    h.decide_change_request(admin, pid, record["id"], decision)
    visible = h.list_customer_change_requests(customer, pid)["items"][0]
    assert visible["state"] == "APPROVED" and "decision_comment" not in visible
    assert h.get_customer_publication(customer, pid, release["id"]) == before
    with pytest.raises(HarnessError):
        h.decide_change_request(admin, pid, record["id"], decision)


def test_http_customer_page_only_authorized_result_downloads_and_no_mutation(setup):
    h, admin, pid, customer, token, publisher, release, artifacts, baseline, user = setup
    auth = {"Authorization": "Bearer " + token}
    with TestClient(create_app(h.settings, h)) as client:
        page = client.get("/customer")
        assert page.status_code == 200 and "方案成果" in page.text
        assert "localStorage" not in page.text and "textarea" in page.text
        assert client.get("/api/v1/customer/projects").status_code == 401
        assert client.get("/api/v1/customer/projects", headers=auth).json()["items"] == [{"id": pid, "name": "客户改造"}]
        assert client.get(f"/api/v1/projects/{pid}", headers=auth).status_code == 403
        assert client.post(f"/api/v1/projects/{pid}/baselines", headers=auth, json={"bindings": []}).status_code == 403
        path = f"/api/v1/customer/projects/{pid}/publications/{release['id']}"
        download = client.get(path + f"/artifacts/{artifacts['report']['id']}/content", headers=auth)
        assert download.status_code == 200 and download.content == b"approved report"
        assert download.headers["Content-Disposition"].startswith("attachment;")
        assert client.patch(path, headers=auth, json={"bindings": []}).status_code == 405
        response = client.post(f"/api/v1/customer/projects/{pid}/change-requests", headers={**auth, "Idempotency-Key": "http-change-001"},
                               json={"publication_id": release["id"], "manifest_hash": release["manifest_hash"], "reason": "调整预算", "state": "APPROVED"})
        assert response.status_code == 422
