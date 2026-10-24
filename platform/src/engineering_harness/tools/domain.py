"""Local deterministic domain handlers. See docs/domain-tools.md for v1 contracts.

No input is executable code, no file paths are dereferenced, and no network calls
are made. Monetary values use Decimal; missing values never become zero.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import re
from datetime import date, datetime
from decimal import Decimal, DecimalException, InvalidOperation, ROUND_HALF_UP, localcontext
from functools import wraps
from typing import Any

from ..errors import ToolError
from ..protocol import ProducedArtifact, ToolContext, ToolOutput

ZERO = Decimal("0")
CENT = Decimal("0.01")
ENGINE_VERSION = "domain-v1.0.0"


def fail(code: str, message: str, **details):
    raise ToolError(code, message, details=details)


def required(obj: dict, key: str, path: str = ""):
    if not isinstance(obj, dict) or key not in obj or obj[key] is None:
        fail("INPUT_INCOMPLETE", "Required field is missing", field=f"{path}.{key}".strip("."))
    return obj[key]


def decimal(value: Any, path: str, *, minimum: Decimal | None = None) -> Decimal:
    if value is None:
        fail("INPUT_INCOMPLETE", "Numeric value is missing", field=path)
    if isinstance(value, (bool, float)) or not isinstance(value, (str, int, Decimal)):
        fail("INVALID_DECIMAL", "Use a finite decimal string or integer", field=path)
    try:
        result = Decimal(value)
    except (InvalidOperation, ValueError):
        fail("INVALID_DECIMAL", "Invalid decimal", field=path)
    if not result.is_finite() or abs(result) > Decimal("1e24"):
        fail("INVALID_DECIMAL", "Decimal must be finite and bounded", field=path)
    if minimum is not None and result < minimum:
        fail("OUT_OF_RANGE", "Decimal is below minimum", field=path)
    return result


def amount(value, path="amount", *, minimum=None):
    result = decimal(value, path, minimum=minimum)
    if result != result.quantize(CENT):
        fail("INVALID_MONEY_PRECISION", "Money inputs must use at most two decimal places", field=path)
    return result


def money(value: Decimal) -> str:
    value = decimal(value, "calculated_amount").quantize(CENT, rounding=ROUND_HALF_UP)
    return format(abs(value) if value == ZERO else value, ".2f")


def integer(value, path, minimum=0, maximum=1200):
    if isinstance(value, bool) or not isinstance(value, int) or not minimum <= value <= maximum:
        fail("OUT_OF_RANGE", "Expected a bounded integer", field=path, minimum=minimum, maximum=maximum)
    return value


def day(value, path):
    try:
        if not isinstance(value, str):
            raise ValueError()
        return date.fromisoformat(value) if len(value) == 10 else datetime.fromisoformat(value.replace("Z", "+00:00")).date()
    except ValueError:
        fail("INVALID_DATE", "Expected ISO date or datetime", field=path)


def indexed(rows, path, key="id"):
    if not isinstance(rows, list):
        fail("INVALID_INPUT", "Expected a list", field=path)
    result = {}
    for row in rows:
        identity = required(row, key, path)
        if not isinstance(identity, (str, int)) or isinstance(identity, bool):
            fail("INVALID_INPUT", "Invalid identity", field=path)
        if identity in result:
            fail("DUPLICATE_ID", "Duplicate identity", field=path, identity=identity)
        result[identity] = row
    return result


def citation(asset, locator="/"):
    return {"artifact_id": asset.artifact_id, "sha256": asset.sha256, "locator": locator}


def sources(ctx):
    return {role: citation(asset) for role, asset in sorted(ctx.inputs.items())}


def check(check_id, status, reason, scope="domain", evidence_refs=None):
    return dict(check_id=check_id, status=status, reason=reason, scope=scope,
                evidence_refs=evidence_refs or [])


def output(ctx, role, data, *, missing=None, checks=None, classification="INTERNAL"):
    owners = {"survey_report": "field_engineer", "cost_result": "cost_engineer", "cashflow_result": "finance_engineer",
              "loan_match_result": "finance_engineer", "application_package": "bank_operator", "evidence_bundle": "finance_engineer"}
    missing = [{"field": item["field"], "reason": item["reason"], "owner_role": item.get("owner_role", owners.get(role, "project_manager"))}
               for item in (missing or [])]
    data = dict(data, engine_version=ENGINE_VERSION, input_sources=sources(ctx),
                requested_policy=ctx.params, missing_fields=missing)
    return ToolOutput(outputs=[ProducedArtifact(role, data, classification=classification)],
                      missing_fields=missing, checks=checks or [],
                      metadata={"engine_version": ENGINE_VERSION, "deterministic": True})


def documents_parse(ctx):
    asset = ctx.inputs.get("source")
    if asset is None:
        fail("INPUT_INCOMPLETE", "source is required", field="source")
    media = asset.media_type.split(";", 1)[0].strip().lower()
    try:
        text = asset.data.decode("utf-8-sig")
    except UnicodeError:
        fail("CAPABILITY_UNAVAILABLE", "Built-in parser supports UTF-8 JSON, CSV and plain text only", media_type=media)
    segments = []
    if media == "application/json":
        value = asset.json()
        def walk(node, pointer="", depth=0):
            if depth > 64:
                fail("INPUT_TOO_COMPLEX", "JSON parser supports at most 64 nested levels")
            if isinstance(node, dict):
                for key, child in sorted(node.items()):
                    walk(child, pointer + "/" + key.replace("~", "~0").replace("/", "~1"), depth + 1)
            elif isinstance(node, list):
                for index, child in enumerate(node):
                    walk(child, f"{pointer}/{index}", depth + 1)
            else:
                segments.append({"text": json.dumps(node, ensure_ascii=False), "value": node,
                                 "citation": citation(asset, pointer or "/")})
        walk(value)
    elif media in ("text/csv", "application/csv"):
        try:
            reader = csv.reader(io.StringIO(text), strict=True)
            for row_number, row in enumerate(reader, 1):
                for col_number, cell in enumerate(row, 1):
                    segments.append({"text": cell, "citation": citation(asset, f"row:{row_number};column:{col_number}")})
        except csv.Error as exc:
            fail("INVALID_CSV", str(exc))
    elif media in ("text/plain", "text/markdown"):
        segments = [{"text": line, "citation": citation(asset, f"line:{i}")}
                    for i, line in enumerate(text.splitlines(), 1)]
    else:
        fail("CAPABILITY_UNAVAILABLE", "No PDF/Office/OCR adapter installed; provide UTF-8 JSON, CSV or text", media_type=media)
    return output(ctx, "extracted_document", {"parser": "utf8-structured-v1", "segments": segments,
                  "segment_count": len(segments), "content_trust": "UNTRUSTED_SOURCE_DATA"})


def tokens(text):
    lower = text.lower()
    result = set(re.findall(r"[a-z0-9_]+", lower))
    for block in re.findall(r"[\u3400-\u9fff]+", lower):
        result.update(block)
        result.update(block[i:i + 2] for i in range(len(block) - 1))
    return result


def knowledge_retrieve(ctx):
    as_of = day(required(ctx.params, "as_of"), "as_of")
    query_tokens = tokens(required(ctx.params, "query"))
    max_items = integer(required(ctx.params, "max_items"), "max_items", 1, 30)
    scope = ctx.json_input("knowledge_scope") if "knowledge_scope" in ctx.inputs else {}
    allowed_sources = scope.get("source_ids")
    results = []
    exclusions = {"date_or_verification": 0, "scope": 0, "missing_citation": 0}
    for record in ctx.knowledge:
        # ctx.knowledge is already server-filtered. Defense-in-depth only: never broaden ACL here.
        if record.get("tenant_id", ctx.tenant_id) != ctx.tenant_id or record.get("project_id") not in (None, ctx.project_id):
            continue
        source_id = record.get("source_artifact_id") or record.get("source_id") or record.get("artifact_id") or record.get("id")
        if allowed_sources is not None and source_id not in allowed_sources:
            exclusions["scope"] += 1
            continue
        if record.get("verification_status") not in ("VERIFIED", "APPROVED") or record.get("status") in ("ARCHIVED", "WITHDRAWN"):
            exclusions["date_or_verification"] += 1
            continue
        effective_from = record.get("effective_from") or record.get("valid_from")
        effective_to = record.get("effective_to") or record.get("valid_to")
        if not effective_from or not effective_to or not day(effective_from, "effective_from") <= as_of <= day(effective_to, "effective_to"):
            exclusions["date_or_verification"] += 1
            continue
        sha = record.get("sha256") or record.get("source_sha256")
        locator = record.get("locator") or record.get("source_locator")
        if not source_id or not sha or not locator:
            exclusions["missing_citation"] += 1
            continue
        content = record.get("text", "")
        if not isinstance(content, str):
            continue
        overlap = query_tokens & tokens(content)
        if not overlap:
            continue
        results.append({"text": content, "score": len(overlap), "matched_terms": sorted(overlap),
                        "citation": {"artifact_id": source_id, "sha256": sha, "locator": locator},
                        "effective_from": effective_from, "effective_to": effective_to,
                        "claims": record.get("claims", []), "classification": record.get("classification", "RESTRICTED"),
                        "source_version": record.get("source_version"), "content_trust": "UNTRUSTED_SOURCE_DATA"})
    results.sort(key=lambda item: (-item["score"], str(item["citation"]["artifact_id"]), str(item["citation"]["locator"])))
    results = results[:max_items]
    missing = [] if results else [{"field": "evidence", "reason": "No relevant verified evidence within authorized scope and validity period"}]
    return output(ctx, "evidence_bundle", {"retrieval_method": "LEXICAL_ENGLISH_CHINESE_BIGRAM", "as_of": str(as_of),
                  "evidence": results, "evidence_status": "FOUND" if results else "INSUFFICIENT", "exclusions": exclusions},
                  missing=missing, classification="RESTRICTED" if any(item["classification"] not in ("PUBLIC", "INTERNAL") for item in results) else "INTERNAL")


def survey_validate(ctx):
    survey = ctx.json_input("survey")
    if not isinstance(survey, dict):
        fail("INVALID_INPUT", "survey must be an object")
    missing, checks = [], []
    fields = ["site_id", "collected_at", "collected_by", "method", "precision_note", "frame", "workspace", "materials", "pallet", "arrival", "operating_baseline", "utilities", "attachments"]
    for field in fields:
        if survey.get(field) is None:
            missing.append({"field": field, "reason": "Required survey field missing", "owner_role": "site_engineer"})
    frame = survey.get("frame") or {}
    for field in ("id", "origin", "axes", "length_unit", "reference_points"):
        if frame.get(field) is None:
            missing.append({"field": f"frame.{field}", "reason": "Coordinate definition incomplete"})
    if frame.get("length_unit") is not None:
        checks.append(check("survey.length_unit", "PASS" if frame["length_unit"] in ("m", "mm") else "FAIL", "Supported declared length unit: m or mm", "survey"))
    equipment = survey.get("equipment", [])
    indexed(equipment, "equipment")
    for item in equipment:
        checks.append(check(f"survey.frame.{item['id']}", "PASS" if item.get("frame_id") == frame.get("id") and item.get("frame_id") else "FAIL", "Equipment frame must match declared survey frame", "survey"))
    for index, material in enumerate(survey.get("materials") or []):
        for field in ("length", "width", "height", "mass"):
            measurement = material.get(field)
            path = f"materials[{index}].{field}"
            if not isinstance(measurement, dict) or measurement.get("value") is None:
                missing.append({"field": path, "reason": "Measurement missing"})
                continue
            value = decimal(measurement["value"], path)
            unit_ok = measurement.get("unit") in (("kg", "g") if field == "mass" else ("m", "mm"))
            checks.append(check(f"survey.measurement.{index}.{field}", "PASS" if value > ZERO and unit_ok else "FAIL", "Positive measurement with declared supported unit", "survey"))
            for key in ("source_artifact_id", "source_locator", "measured_at", "confirmed_by"):
                if not measurement.get(key):
                    missing.append({"field": f"{path}.{key}", "reason": "Measurement provenance incomplete"})
            if "uncertainty" not in measurement:
                missing.append({"field": f"{path}.uncertainty", "reason": "Use explicit null when uncertainty is unknown"})
    if not survey.get("materials"):
        missing.append({"field": "materials", "reason": "At least one material sample is required"})
    status = "FAIL" if any(c["status"] == "FAIL" for c in checks) else "UNKNOWN" if missing else "PASS"
    checks.append(check("survey.required_fields", status, "Structural and measurement provenance validation only; no geometry or physical safety certification", "survey"))
    return output(ctx, "survey_report", {"validation_status": status, "physical_safety_validated": False,
                  "attachment_hashes_verified": False, "capability": "STRUCTURAL_MEASUREMENTS_V1"}, missing=missing, checks=checks)


def cost_calculate(ctx):
    bom = indexed(required(ctx.json_input("bom"), "items"), "bom.items")
    quotes = indexed(required(ctx.json_input("quotes"), "items"), "quotes.items")
    params = ctx.json_input("cost_parameters")
    currency = required(params, "currency")
    as_of = day(required(params, "as_of"), "cost_parameters.as_of")
    tax_policy = required(params, "tax_policy")
    recoverable = required(tax_policy, "recoverable", "tax_policy")
    if not isinstance(recoverable, bool):
        fail("TAX_POLICY_MISSING", "tax_policy.recoverable must explicitly be true or false")
    items = indexed(required(params, "items"), "cost_parameters.items")
    if not items:
        fail("INPUT_INCOMPLETE", "Cost tree must have at least one item")
    children = {identity: [] for identity in items}
    for identity, item in items.items():
        parent = item.get("parent_id")
        if parent is not None:
            if parent not in items:
                fail("INVALID_COST_PARENT", "Unknown cost parent", item_id=identity)
            children[parent].append(identity)
    active, computed, missing, coverage = set(), {}, [], {}

    def calculate(identity):
        if identity in computed:
            return computed[identity]
        if identity in active:
            fail("COST_DEPENDENCY_CYCLE", "Cost tree or rate dependencies contain a cycle", item_id=identity)
        active.add(identity)
        item = items[identity]
        method = required(item, "pricing_method", f"items.{identity}")
        missing_start = len(missing)
        if children[identity]:
            if method != "SUMMARY":
                fail("COST_DOUBLE_COUNT", "Parent nodes must be SUMMARY without their own amount", item_id=identity)
            rows = [calculate(child) for child in children[identity]]
            values = {key: sum((row[key] for row in rows), ZERO) for key in ("net", "tax", "gross", "investment")}
            complete = all(row["complete"] for row in rows)
        else:
            if method == "SUMMARY":
                fail("INPUT_INCOMPLETE", "SUMMARY must have children", item_id=identity)
            quote = None
            raw, tax_rate, basis = None, None, None
            if method == "QUANTITY_UNIT_PRICE":
                bom_id, quote_id = required(item, "bom_item_id"), required(item, "quote_id")
                if bom_id not in bom:
                    fail("INPUT_INCOMPLETE", "BOM item missing", item_id=identity, bom_item_id=bom_id)
                quote = quotes.get(quote_id)
                if quote is None:
                    missing.append({"field": f"quotes.{quote_id}", "reason": "Quote missing", "item_id": identity})
                elif quote.get("valid_from") is None or quote.get("valid_to") is None:
                    missing.append({"field": f"quotes.{quote_id}.validity", "reason": "Quote validity unknown", "item_id": identity})
                elif not day(quote["valid_from"], "valid_from") <= as_of <= day(quote["valid_to"], "valid_to"):
                    missing.append({"field": f"quotes.{quote_id}", "reason": "QUOTE_EXPIRED_OR_NOT_EFFECTIVE", "item_id": identity})
                else:
                    if required(quote, "currency") != currency:
                        fail("FX_POLICY_REQUIRED", "Foreign quote requires a separately converted, evidenced quote", quote_id=quote_id)
                    if required(quote, "bom_item_id") != bom_id:
                        fail("QUOTE_BOM_MISMATCH", "Quote does not cover requested BOM item", item_id=identity)
                    if required(quote, "unit") != required(bom[bom_id], "unit"):
                        fail("UNIT_MISMATCH", "Quote and BOM quantity units differ", item_id=identity)
                    raw = decimal(required(bom[bom_id], "quantity"), "quantity", minimum=ZERO) * decimal(required(quote, "unit_price"), "unit_price", minimum=ZERO)
                    tax_rate, basis = quote.get("tax_rate"), quote.get("price_basis")
            elif method in ("LUMP_SUM", "MANUAL_ADJUSTMENT"):
                raw = decimal(required(item, "amount"), f"items.{identity}.amount")
                if method == "LUMP_SUM" and raw < ZERO:
                    fail("OUT_OF_RANGE", "Negative costs require MANUAL_ADJUSTMENT", item_id=identity)
                if method == "MANUAL_ADJUSTMENT" and not item.get("reason"):
                    fail("INPUT_INCOMPLETE", "Manual adjustment needs a reason", item_id=identity)
                tax_rate, basis = item.get("tax_rate"), item.get("price_basis")
            elif method == "RATE_ON_BASE":
                base_ids = required(item, "base_item_ids")
                if not isinstance(base_ids, list) or not base_ids or len(set(base_ids)) != len(base_ids):
                    fail("INVALID_COST_BASE", "Rate bases must be a nonempty unique list", item_id=identity)
                for base_id in base_ids:
                    if base_id not in items or children[base_id]:
                        fail("INVALID_COST_BASE", "Rate bases must refer to leaf cost items", item_id=identity)
                base_rows = [calculate(base_id) for base_id in base_ids]
                if all(row["complete"] for row in base_rows):
                    raw = sum((row["net"] for row in base_rows), ZERO) * decimal(required(item, "rate"), "rate", minimum=ZERO)
                    tax_rate, basis = item.get("tax_rate"), "NET"
                else:
                    missing.append({"field": f"items.{identity}.base_item_ids", "reason": "Rate base is incomplete"})
            else:
                fail("UNSUPPORTED_CALCULATION", "Unsupported pricing method", method=method)
            values = dict(net=ZERO, tax=ZERO, gross=ZERO, investment=ZERO)
            if raw is not None:
                rate = decimal(tax_rate, f"items.{identity}.tax_rate", minimum=ZERO)
                if rate > Decimal("1"):
                    fail("OUT_OF_RANGE", "Tax rate must be a decimal fraction <= 1")
                if basis == "NET":
                    net = raw.quantize(CENT, rounding=ROUND_HALF_UP)
                    tax = (net * rate).quantize(CENT, rounding=ROUND_HALF_UP)
                    gross = net + tax
                elif basis == "GROSS":
                    gross = raw.quantize(CENT, rounding=ROUND_HALF_UP)
                    net = (gross / (1 + rate)).quantize(CENT, rounding=ROUND_HALF_UP)
                    tax = gross - net
                else:
                    fail("TAX_POLICY_MISSING", "price_basis must explicitly be NET or GROSS", item_id=identity)
                values = dict(net=net, tax=tax, gross=gross, investment=net if recoverable else gross)
                scope = item.get("scope_codes", quote.get("scope_codes") if quote else None)
                entity = item.get("entity_id", item.get("bom_item_id"))
                if not isinstance(scope, list) or not scope or not entity:
                    missing.append({"field": f"items.{identity}.scope_codes/entity_id", "reason": "Explicit coverage required to rule out duplicate costs"})
                else:
                    for code in scope:
                        pair = (entity, code)
                        if pair in coverage:
                            fail("COST_SCOPE_DUPLICATED", "Two cost items cover the same entity and scope", item_ids=[coverage[pair], identity], entity_id=entity, scope_code=code)
                        coverage[pair] = identity
            complete = raw is not None and len(missing) == missing_start
        active.remove(identity)
        computed[identity] = dict(values, complete=complete)
        return computed[identity]

    for identity in items:
        calculate(identity)
    roots = [identity for identity, item in items.items() if item.get("parent_id") is None]
    known = {key: sum((computed[root][key] for root in roots), ZERO) for key in ("net", "tax", "gross", "investment")}
    complete = not missing
    result = {"currency": currency, "scenario_id": ctx.params.get("scenario_id"), "complete": complete,
              "rounding": "ROUND_HALF_UP; each leaf net/tax rounded to currency cents", "tax_recoverable": recoverable,
              "known_subtotal": {key: money(value) for key, value in known.items()},
              "total_investment": money(known["investment"]) if complete else None,
              "items": [{"id": identity, "pricing_method": items[identity]["pricing_method"], "complete": row["complete"],
                         **{key: money(row[key]) for key in ("net", "tax", "gross", "investment")}} for identity, row in computed.items()]}
    if "debt_schedule" in ctx.inputs:
        result["financing_cost_treatment"] = "Debt costs excluded from engineering capex; consumed separately by cashflow.calculate"
    return output(ctx, "cost_result", result, missing=missing,
                  checks=[check("cost.complete", "PASS" if complete else "UNKNOWN", "All required prices, validity and coverage present", "finance")])


def loan_schedule(ctx):
    terms = ctx.json_input("loan_terms")
    principal = amount(required(terms, "principal"), "principal", minimum=CENT)
    rate = decimal(required(terms, "annual_rate"), "annual_rate", minimum=ZERO)
    currency = required(terms, "currency")
    term = integer(required(terms, "term_months"), "term_months", 1)
    grace = integer(required(terms, "principal_grace_months"), "principal_grace_months", 0, term - 1)
    method = required(terms, "repayment_method")
    if method not in ("EQUAL_PRINCIPAL", "ANNUITY"):
        fail("UNSUPPORTED_CALCULATION", "Only EQUAL_PRINCIPAL and ANNUITY supported")
    if required(terms, "interest_convention") != "NOMINAL_MONTHLY" or terms.get("capitalize_interest", False) or terms.get("rate_type", "FIXED") != "FIXED":
        fail("UNSUPPORTED_CALCULATION", "Only fixed nominal annual rate / 12 with interest payable during grace is supported; no actual-day, variable rate or capitalized interest")
    if "repayment_plan" in ctx.inputs:
        fail("UNSUPPORTED_CALCULATION", "Custom repayment plan adapter is not implemented")
    draws = required(ctx.json_input("drawdown_plan"), "drawdowns")
    if not isinstance(draws, list) or len(draws) != 1 or draws[0].get("month") != 0 or amount(draws[0].get("amount"), "drawdown.amount") != principal:
        fail("UNSUPPORTED_CALCULATION", "Only one full upfront draw at month 0 is supported")
    fees = {}
    if "fee_schedule" in ctx.inputs:
        fee_input = ctx.json_input("fee_schedule")
        if required(fee_input, "currency") != currency:
            fail("CURRENCY_MISMATCH", "Fee currency differs")
        for fee in required(fee_input, "fees"):
            month = integer(required(fee, "month"), "fee.month", 0, term)
            fees[month] = fees.get(month, ZERO) + amount(required(fee, "amount"), "fee.amount", minimum=ZERO)
    rows = [{"month": 0, "opening_balance": "0.00", "drawdown": money(principal), "principal": "0.00", "interest": "0.00", "fees": money(fees.get(0, ZERO)), "debt_service": "0.00", "closing_balance": money(principal)}]
    balance = principal
    monthly_rate = rate / 12
    periods = term - grace
    with localcontext() as context:
        context.prec = 40
        fixed_payment = principal / periods if monthly_rate == ZERO else principal * monthly_rate / (1 - (1 + monthly_rate) ** (-periods))
        fixed_payment = fixed_payment.quantize(CENT, rounding=ROUND_HALF_UP)
        equal_principal = (principal / periods).quantize(CENT, rounding=ROUND_HALF_UP)
        for month in range(1, term + 1):
            interest = (balance * monthly_rate).quantize(CENT, rounding=ROUND_HALF_UP)
            payment = ZERO if month <= grace else equal_principal if method == "EQUAL_PRINCIPAL" else fixed_payment - interest
            if payment < ZERO:
                fail("UNSUPPORTED_CALCULATION", "Rounded annuity does not cover interest")
            payment = balance if month == term else min(balance, payment)
            closing = balance - payment
            rows.append({"month": month, "opening_balance": money(balance), "drawdown": "0.00", "principal": money(payment), "interest": money(interest), "fees": money(fees.get(month, ZERO)), "debt_service": money(payment + interest), "closing_balance": money(closing)})
            balance = closing
    total_principal = sum((Decimal(row["principal"]) for row in rows), ZERO)
    total_interest = sum((Decimal(row["interest"]) for row in rows), ZERO)
    if total_principal != principal or balance != ZERO:
        fail("CONSERVATION_FAILURE", "Debt schedule failed principal conservation")
    return output(ctx, "debt_schedule", {"currency": currency, "scenario_id": ctx.params.get("scenario_id"), "complete": True,
                  "capability": "FIXED_RATE_SINGLE_DRAWDOWN_NOMINAL_MONTHLY", "grace_included_in_term": True,
                  "interest_paid_during_grace": True, "repayment_method": method, "monthly_rate": str(monthly_rate),
                  "monthly": rows, "totals": {"drawdown": money(principal), "principal": money(total_principal),
                  "interest": money(total_interest), "fees": money(sum(fees.values(), ZERO)), "debt_service": money(total_principal + total_interest),
                  "total_cash_paid": money(total_principal + total_interest + sum(fees.values(), ZERO))}},
                  checks=[check("debt.conservation", "PASS", "Total principal equals drawdown; final balance is zero", "finance")])


def payback(rows, key):
    cumulative, crossing, later_negative = ZERO, None, False
    for row in rows:
        previous = cumulative
        cumulative += Decimal(row[key])
        if crossing is None and row["month"] > 0 and previous < ZERO <= cumulative:
            crossing = Decimal(row["month"] - 1) + (-previous / Decimal(row[key]))
        elif crossing is not None and cumulative < ZERO:
            later_negative = True
    no_outlay = all(Decimal(row[key]) >= ZERO for row in rows)
    return {"months": None if crossing is None else str(crossing.quantize(Decimal("0.0001"))),
            "status": "NO_INITIAL_OUTLAY" if no_outlay else "NO_PAYBACK_WITHIN_HORIZON" if crossing is None else "RECOVERED_THEN_NEGATIVE" if later_negative else "RECOVERED"}


def cashflow_calculate(ctx):
    cost = ctx.json_input("cost_result")
    baseline = ctx.json_input("operating_baseline")
    assumptions = ctx.json_input("business_assumptions")
    if cost.get("complete") is not True or cost.get("total_investment") is None:
        fail("INPUT_INCOMPLETE", "Complete cost result is required")
    currency = required(cost, "currency")
    if required(baseline, "currency") != currency:
        fail("CURRENCY_MISMATCH", "Operating baseline and cost currency differ")
    operating = indexed(required(baseline, "monthly"), "operating_baseline.monthly", "month")
    events = indexed(required(assumptions, "monthly"), "business_assumptions.monthly", "month")
    months = sorted(events)
    if not months or months != list(range(len(months))) or len(months) > 1201 or set(operating) != set(events):
        fail("INPUT_INCOMPLETE", "Operating and assumption rows must cover identical contiguous months starting at 0")
    annual_discount = decimal(required(assumptions, "annual_discount_rate"), "annual_discount_rate", minimum=ZERO)
    # Explicit scope ledger makes labor savings/incremental margin duplication detectable.
    scopes = required(assumptions, "benefit_scopes")
    if not isinstance(scopes, list):
        fail("INVALID_INPUT", "benefit_scopes must be a list")
    seen = set()
    for scope in scopes:
        key = (required(scope, "entity_id"), required(scope, "cost_code"))
        if key in seen:
            fail("BENEFIT_SCOPE_DUPLICATED", "Savings and incremental contribution claim the same scope", entity_id=key[0], cost_code=key[1])
        seen.add(key)
    debt = {}
    if "debt_schedule" in ctx.inputs:
        schedule = ctx.json_input("debt_schedule")
        if schedule.get("complete") is not True or schedule.get("currency") != currency:
            fail("INPUT_INCOMPLETE", "Debt schedule must be complete and use same currency")
        debt = indexed(required(schedule, "monthly"), "debt_schedule.monthly", "month")
        if not set(debt) <= set(events):
            fail("INPUT_INCOMPLETE", "Cashflow horizon must cover all debt months")
    cfads_policy = ctx.json_input("cfads_policy") if "cfads_policy" in ctx.inputs else None
    if cfads_policy and cfads_policy.get("scope") != "PROJECT_INCREMENTAL":
        fail("UNSUPPORTED_CALCULATION", "Only explicitly supplied PROJECT_INCREMENTAL CFADS is supported; borrower DSCR requires separate adapter")
    rows, project_cumulative, equity_cumulative = [], ZERO, ZERO
    min_project, min_equity, capex_total = ZERO, ZERO, ZERO
    cash_source_ids = set()
    for month in months:
        op, event = operating[month], events[month]
        before = amount(required(op, "baseline_operating_cash"), "baseline_operating_cash")
        after = amount(required(op, "proposed_operating_cash"), "proposed_operating_cash")
        values = {key: amount(required(event, key), f"month[{month}].{key}") for key in ("capex", "delta_nwc", "tax", "other_cash", "residual")}
        if values["capex"] < ZERO or values["tax"] < ZERO:
            fail("OUT_OF_RANGE", "Capex and unlevered cash tax must be nonnegative")
        for key in ("other_cash", "residual"):
            if values[key] != ZERO:
                source_id = required(event, f"{key}_source_id")
                if source_id in cash_source_ids:
                    fail("CASH_SOURCE_DUPLICATED", "A cash source is counted multiple times", source_id=source_id)
                cash_source_ids.add(source_id)
        capex_total += values["capex"]
        delta = after - before
        project = delta - values["tax"] - values["capex"] - values["delta_nwc"] + values["other_cash"] + values["residual"]
        debt_row = debt.get(month)
        draws, repayment, interest, fees = [amount(required(debt_row, key), f"debt.{key}", minimum=ZERO) if debt_row else ZERO for key in ("drawdown", "principal", "interest", "fees")]
        equity = project + draws - repayment - interest - fees
        project_cumulative += project
        equity_cumulative += equity
        min_project, min_equity = min(min_project, project_cumulative), min(min_equity, equity_cumulative)
        dscr = None
        dscr_status = "POLICY_NOT_PROVIDED" if not cfads_policy else "NO_DEBT_SERVICE" if repayment + interest == ZERO else "CALCULATED"
        if cfads_policy:
            cfads = amount(required(event, "cfads"), f"month[{month}].cfads")
            if repayment + interest > ZERO:
                dscr = str((cfads / (repayment + interest)).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP))
        rows.append({"month": month, "delta_operating_cash": money(delta), **{key: money(value) for key, value in values.items()},
                     "project_fcf": money(project), "equity_fcf": money(equity), "drawdown": money(draws), "principal": money(repayment),
                     "interest": money(interest), "fees": money(fees), "project_cumulative": money(project_cumulative),
                     "equity_cumulative": money(equity_cumulative), "dscr": dscr, "dscr_status": dscr_status})
    if capex_total != amount(cost["total_investment"], "cost.total_investment"):
        fail("CAPEX_RECONCILIATION_FAILED", "Monthly capex must equal approved investment amount", scheduled=money(capex_total), investment=cost["total_investment"])
    with localcontext() as context:
        context.prec = 40
        monthly_discount = (1 + annual_discount) ** (Decimal(1) / 12) - 1
        npv = {key: money(sum((Decimal(row[key]) / (1 + monthly_discount) ** row["month"] for row in rows), ZERO)) for key in ("project_fcf", "equity_fcf")}
    return output(ctx, "cashflow_result", {"currency": currency, "scenario_id": ctx.params.get("scenario_id"), "complete": True,
                  "input_basis": "EXPLICIT_MONTHLY_OPERATING_CASH; capacity/demand/labor assumptions must be separately reviewed",
                  "monthly": rows, "annual_effective_discount_rate": str(annual_discount), "monthly_discount_rate": str(monthly_discount),
                  "npv": npv, "payback": {key: payback(rows, key) for key in ("project_fcf", "equity_fcf")},
                  "funding_gap": {"project": money(-min_project), "equity": money(-min_equity)},
                  "minimum_dscr": min((row["dscr"] for row in rows if row["dscr"] is not None), key=Decimal, default=None),
                  "dscr_scope": cfads_policy.get("scope") if cfads_policy else None, "borrower_dscr": None,
                  "irr": None, "irr_status": "NOT_IMPLEMENTED", "tax_shield": "NOT_INFERRED"},
                  checks=[check("cashflow.capex_reconciliation", "PASS", "Scheduled capex equals cost result", "finance")])


def lookup(data, path):
    current = data
    for part in path.split("."):
        if not isinstance(current, dict) or part not in current or current[part] is None:
            return None
        current = current[part]
    return current


def evaluate_rule(rule, data, depth=0):
    """Return (PASS|FAIL|UNKNOWN, reasons) using a closed, non-executable DSL."""
    if depth > 32 or not isinstance(rule, dict):
        fail("INVALID_RULE", "Rule must be an object with depth <= 32")
    op = required(rule, "op")
    if op in ("AND", "OR"):
        args = required(rule, "args")
        if not isinstance(args, list) or not args or len(args) > 100:
            fail("INVALID_RULE", "AND/OR require 1..100 child rules")
        evaluations = [evaluate_rule(arg, data, depth + 1) for arg in args]
        states = [evaluation[0] for evaluation in evaluations]
        state = ("FAIL" if "FAIL" in states else "UNKNOWN" if "UNKNOWN" in states else "PASS") if op == "AND" else ("PASS" if "PASS" in states else "UNKNOWN" if "UNKNOWN" in states else "FAIL")
        return state, [reason for _, reasons in evaluations for reason in reasons]
    if op not in ("EQ", "IN", "GE", "LE", "BETWEEN", "EXISTS"):
        fail("INVALID_RULE", "Unknown DSL operator", operator=op)
    path = required(rule, "field")
    if not isinstance(path, str) or not re.fullmatch(r"[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*", path):
        fail("INVALID_RULE", "Invalid field path")
    actual = lookup(data, path)
    source = rule.get("source_ref")
    if actual is None:
        state, reason = "UNKNOWN", "Borrower/funding field is missing; absence does not prove ineligibility"
    elif not source:
        state, reason = "UNKNOWN", "Eligibility rule has no source evidence"
    else:
        expected = rule.get("value")
        if op != "EXISTS" and expected is None:
            return "UNKNOWN", [{"field": path, "op": op, "status": "UNKNOWN", "reason": "Rule threshold missing", "source_ref": source}]
        if op == "EXISTS":
            passed = True
        elif op == "EQ":
            passed = actual == expected and type(actual) is type(expected)
        elif op == "IN":
            if not isinstance(expected, list):
                fail("INVALID_RULE", "IN requires list value")
            passed = any(type(actual) is type(value) and actual == value for value in expected)
        else:
            number = decimal(actual, path)
            if op == "BETWEEN":
                if not isinstance(expected, list) or len(expected) != 2:
                    fail("INVALID_RULE", "BETWEEN requires [lower, upper]")
                low, high = [decimal(value, "rule.value") for value in expected]
                if low > high:
                    fail("INVALID_RULE", "BETWEEN lower exceeds upper")
                passed = low <= number <= high
            else:
                bound = decimal(expected, "rule.value")
                passed = number >= bound if op == "GE" else number <= bound
        state, reason = ("PASS", "Provided value satisfies evidenced rule") if passed else ("FAIL", "Provided value does not satisfy evidenced rule")
    return state, [{"field": path, "op": op, "status": state, "reason": reason, "source_ref": source}]


def loan_match(ctx):
    borrower = ctx.json_input("borrower_profile")
    funding = ctx.json_input("funding_need")
    products = indexed(required(ctx.json_input("product_snapshot"), "products"), "products")
    as_of = day(required(ctx.params, "as_of"), "as_of")
    data = {"borrower": borrower, "funding": funding}
    if "cashflow_result" in ctx.inputs:
        data["cashflow"] = ctx.json_input("cashflow_result")
    candidates = []
    for identity, product in products.items():
        if product.get("demo_only") and ctx.environment != "demo":
            state, reasons = "FAIL", [{"reason": "DEMO_PRODUCT_NOT_ALLOWED", "status": "FAIL"}]
        elif product.get("status") in ("WITHDRAWN", "ARCHIVED"):
            state, reasons = "FAIL", [{"reason": "PRODUCT_WITHDRAWN", "status": "FAIL"}]
        elif not product.get("effective_from") or not product.get("effective_to") or product.get("verification_status") != "VERIFIED" or product.get("status") != "ACTIVE" or not product.get("bank_ref"):
            state, reasons = "UNKNOWN", [{"reason": "PRODUCT_VALIDITY_OR_VERIFICATION_UNKNOWN", "status": "UNKNOWN"}]
        elif not day(product["effective_from"], "effective_from") <= as_of <= day(product["effective_to"], "effective_to"):
            state, reasons = "FAIL", [{"reason": "PRODUCT_NOT_EFFECTIVE", "status": "FAIL"}]
        elif not product.get("eligibility_rule"):
            state, reasons = "UNKNOWN", [{"reason": "ELIGIBILITY_RULE_MISSING", "status": "UNKNOWN"}]
        else:
            state, reasons = evaluate_rule(product["eligibility_rule"], data)
        quote_cost = product.get("total_financing_cost")
        if quote_cost is not None:
            quote_cost = money(amount(quote_cost, "total_financing_cost", minimum=ZERO))
        candidates.append({"product_id": identity, "bank_ref": product.get("bank_ref"), "status": state, "reasons": reasons,
                           "required_documents": product.get("required_documents"), "source_refs": product.get("source_refs", []),
                           "total_financing_cost": quote_cost, "cost_currency": product.get("currency"), "demo_only": product.get("demo_only", False)})
    # Stable grouping only: no unsupported recommendation from incomparable product costs.
    candidates.sort(key=lambda item: ({"PASS": 0, "UNKNOWN": 1, "FAIL": 2}[item["status"]], str(item["product_id"])))
    missing = [{"field": f"products.{item['product_id']}", "reason": "Eligibility needs evidence or borrower data"} for item in candidates if item["status"] == "UNKNOWN"]
    if not products:
        missing.append({"field": "product_snapshot.products", "reason": "No products supplied"})
    return output(ctx, "loan_match_result", {"as_of": str(as_of), "candidates": candidates,
                  "eligible_product_ids": [item["product_id"] for item in candidates if item["status"] == "PASS"],
                  "decision_type": "RULE_SCREENING_ONLY", "bank_approval": False,
                  "ranking_method": "STATUS_THEN_STABLE_ID; no cross-product cost ranking without comparable terms"}, missing=missing, classification="RESTRICTED")


def application_prepare(ctx):
    borrower = ctx.json_input("borrower_profile")
    match = ctx.json_input("loan_match_result")
    plan = ctx.json_input("approved_plan")
    bank = required(ctx.params, "recipient_bank_ref")
    borrower_id = required(borrower, "borrower_id")
    candidates = [candidate for candidate in required(match, "candidates") if candidate.get("bank_ref") == bank and candidate.get("status") == "PASS"]
    missing = []
    if not candidates:
        missing.append({"field": "loan_match_result", "reason": "No eligible candidate for selected bank"})
    if plan.get("status") != "APPROVED" or not plan.get("approval_ref"):
        missing.append({"field": "approved_plan.approval_ref", "reason": "Plan approval evidence missing"})
    if plan.get("borrower_id") != borrower_id:
        fail("BORROWER_MISMATCH", "Approved plan borrower must match borrower profile")
    supplied = indexed(borrower.get("documents", []), "borrower.documents", "document_type")
    checklist = []
    for candidate in candidates:
        if not isinstance(candidate.get("required_documents"), list):
            missing.append({"field": f"products.{candidate['product_id']}.required_documents", "reason": "Bank material requirements unknown"})
        for kind in candidate.get("required_documents") or []:
            document = supplied.get(kind)
            present = document is not None and document.get("artifact_id") and document.get("sha256")
            checklist.append({"product_id": candidate["product_id"], "document_type": kind, "status": "PRESENT_UNVERIFIED" if present else "MISSING", "reference": document})
            if not present:
                missing.append({"field": f"documents.{kind}", "reason": "Bank-required material missing"})
    authorization = ctx.json_input("customer_authorization") if "customer_authorization" in ctx.inputs else None
    if authorization is None:
        missing.append({"field": "customer_authorization", "reason": "External disclosure authorization not supplied"})
    elif authorization.get("borrower_id") != borrower_id or authorization.get("recipient_bank_ref") != bank:
        fail("AUTHORIZATION_SCOPE_MISMATCH", "Authorization borrower/bank differs from package")
    return output(ctx, "application_package", {"status": "DRAFT", "borrower_id": borrower_id, "recipient_bank_ref": bank,
                  "candidate_product_ids": [candidate["product_id"] for candidate in candidates], "checklist": checklist,
                  "approved_plan": plan, "authorization_reference": citation(ctx.inputs["customer_authorization"]) if authorization else None,
                  "authorization_verified": False, "submitted": False,
                  "review_required": ["bank_specialist", "borrower_authorized_signer"]}, missing=missing, classification="RESTRICTED")


def safe_markdown(value):
    # Do not allow embedded remote resources, active HTML, or arbitrary Markdown from source data.
    value = str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return re.sub(r"([\\`*_{}\[\]()#+.!|>-])", r"\\\1", value)


def report_build(ctx):
    manifest = ctx.json_input("publication_manifest")
    title = required(manifest, "title")
    sections = required(manifest, "sections")
    if not isinstance(sections, list) or not sections:
        fail("INPUT_INCOMPLETE", "At least one report section required")
    lines = [f"# {safe_markdown(title)}", "", "状态：草案；内容由已提供数据确定性组装，未经人工发布审批。", ""]
    references, missing = [], []
    for index, section in enumerate(sections):
        heading, content = required(section, "title"), required(section, "content")
        lines.extend([f"## {safe_markdown(heading)}", "", safe_markdown(content) if isinstance(content, str) else safe_markdown(json.dumps(content, ensure_ascii=False, sort_keys=True)), ""])
        refs = section.get("source_refs")
        if not isinstance(refs, list) or not refs:
            missing.append({"field": f"sections[{index}].source_refs", "reason": "Section lacks source references"})
        else:
            for ref in refs:
                if not all(ref.get(key) for key in ("artifact_id", "sha256", "locator")):
                    missing.append({"field": f"sections[{index}].source_refs", "reason": "Incomplete source reference"})
                else:
                    references.append(ref)
                    lines.extend(["来源：" + safe_markdown(f"{ref['artifact_id']} @ {ref['locator']} / SHA256 {ref['sha256']}"), ""])
    report = "\n".join(lines)
    missing = [{"field": item["field"], "reason": item["reason"], "owner_role": "publisher"} for item in missing]
    ledger = {"engine_version": ENGINE_VERSION, "template_version": ctx.params.get("template_version"),
              "audience": ctx.params.get("audience"), "status": "DRAFT", "published": False,
              "report_sha256": hashlib.sha256(report.encode()).hexdigest(), "references": references,
              "reference_hashes_verified": False, "missing_fields": missing, "input_sources": sources(ctx)}
    classification = "RESTRICTED" if ctx.params.get("audience") == "bank" else "INTERNAL"
    return ToolOutput(outputs=[ProducedArtifact("report", report, "text/markdown", "report", classification),
                               ProducedArtifact("report_manifest", ledger, classification=classification)], missing_fields=missing,
                      metadata={"engine_version": ENGINE_VERSION, "deterministic": True})


def bounded_arithmetic(handler):
    @wraps(handler)
    def guarded(ctx):
        try:
            with localcontext() as context:
                context.prec = 80
                return handler(ctx)
        except DecimalException as exc:
            raise ToolError("INVALID_CALCULATION_RANGE", "Decimal calculation exceeds supported range", details={"engine_version": ENGINE_VERSION}) from exc
    return guarded


HANDLERS = {name: bounded_arithmetic(handler) for name, handler in {
    "documents.parse": documents_parse,
    "knowledge.retrieve": knowledge_retrieve,
    "survey.validate": survey_validate,
    "cost.calculate": cost_calculate,
    "cashflow.calculate": cashflow_calculate,
    "loan.schedule": loan_schedule,
    "loan.match": loan_match,
    "application.prepare": application_prepare,
    "report.build": report_build,
}.items()}
