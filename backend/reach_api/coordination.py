"""Scoped coordinator projections shared by review and the incident directory."""

from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from uuid import UUID, uuid4

from sqlalchemy import and_, select
from sqlalchemy.orm import Session, aliased

from reach_api.coordination_schema import Search
from reach_api.http.errors import ApiProblem
from reach_api.persistence.coordination import (
    CaseMembership, CasePriority, FollowupCycle, ReviewEvent, ReviewPair, ReviewScope, SourceReview,
)
from reach_api.persistence.models import Household, Incident, NeedSnapshot, RecordScope, SourceReport, SourceReportRevision

ASSISTANCE = {
    "medical": "medical_assistance", "mobility": "mobility", "evacuation": "evacuation",
    "accessible_transport": "accessible_transport", "shelter": "shelter",
}
DEVICE_EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
DECISION_STATES = {"confirm": "confirmed", "correct": "corrected", "defer": "deferred", "clarify": "clarification"}
MEMBERSHIP_EVENTS = {"link", "unlink"}


def iso(at: datetime | None) -> str | None:
    return at.astimezone(UTC).isoformat() if at is not None else None


def after(at: datetime, minutes: int) -> datetime | None:
    try:
        return at + timedelta(minutes=minutes)
    except OverflowError:
        # A positive interval beyond the representable UTC calendar is not due.
        return None


def not_found() -> ApiProblem:
    return ApiProblem(404, "not_found", "The requested record was not found.")


def lock_scope(db: Session, scope_id: UUID, *, read: bool = False, skip_locked: bool = False) -> bool:
    return db.scalar(select(RecordScope.id).where(RecordScope.id == scope_id)
                     .with_for_update(read=read, skip_locked=skip_locked)) is not None


def bump_scope(db: Session, scope_id: UUID) -> ReviewScope:
    """Call with the record scope locked exclusively."""
    state = db.get(ReviewScope, scope_id)
    if state is None:
        state = ReviewScope(scope_id=scope_id)
        db.add(state)
    state.version = uuid4()
    return state


def event_output(event: ReviewEvent) -> dict:
    return {
        "action_id": str(event.action_id), "kind": event.kind,
        "actor_id": str(event.actor_id) if event.actor_id else None, "at": iso(event.at), "reason": event.reason,
        "case_id": str(event.case_id) if event.case_id else None,
        "other_id": str(event.other_id) if event.other_id else None, "details": event.details,
    }


@dataclass
class Source:
    case: Incident
    report: SourceReport
    current: SourceReportRevision
    original: SourceReportRevision | None
    categories: list[str]
    legacy_confirmed: SourceReportRevision | None
    legacy_needs: list[str] | None

    @property
    def first_received(self):
        return self.original.received_at if self.original else None

    def reference(self) -> dict:
        return {
            "case_id": str(self.case.id), "case_version": self.case.case_version,
            "report_id": str(self.report.id), "report_version": self.current.report_version,
            "revision_id": str(self.current.id), "household_id": str(self.report.household_id),
            "household_label": self.current.household_label, "channel": self.current.channel,
            "synthetic": self.current.is_synthetic, "created_at": iso(self.current.created_at),
            "received_at": iso(self.current.received_at),
        }


def load_sources(db: Session, scope_id: UUID) -> dict[UUID, Source]:
    original = aliased(SourceReportRevision)
    latest = (select(SourceReportRevision.id).where(SourceReportRevision.report_id == SourceReport.id)
              .order_by(SourceReportRevision.report_version.desc()).limit(1)
              .correlate(SourceReport).scalar_subquery())
    rows = db.execute(
        select(Incident, SourceReport, SourceReportRevision, original).select_from(Incident)
        .join(SourceReport, SourceReport.incident_id == Incident.id)
        .join(Household, and_(Household.id == SourceReport.household_id, Household.scope_id == Incident.scope_id))
        .join(SourceReportRevision, SourceReportRevision.id == latest)
        .outerjoin(original, and_(original.report_id == SourceReport.id, original.report_version == 1))
        .where(Incident.scope_id == scope_id).order_by(Incident.id, original.received_at.asc().nulls_last(), SourceReport.id)
    ).all()
    if not rows:
        return {}
    current_ids = [row[2].id for row in rows]
    report_ids = [row[1].id for row in rows]
    categories = defaultdict(list)
    for revision_id, category in db.execute(
        select(NeedSnapshot.revision_id, NeedSnapshot.category)
        .where(NeedSnapshot.revision_id.in_(current_ids), NeedSnapshot.confirmation == "reporter_confirmed")
        .order_by(NeedSnapshot.category)
    ):
        categories[revision_id].append(category)
    legacy = {}
    for revision, category in db.execute(
        select(SourceReportRevision, NeedSnapshot.category).join(NeedSnapshot, NeedSnapshot.revision_id == SourceReportRevision.id)
        .where(SourceReportRevision.report_id.in_(report_ids), NeedSnapshot.confirmation == "coordinator_verified")
        .order_by(SourceReportRevision.report_version.desc(), NeedSnapshot.category)
    ):
        saved_revision, needs = legacy.setdefault(revision.report_id, (revision, []))
        if saved_revision.id == revision.id:
            needs.append(category)
    sources = {}
    for case, report, current, first in rows:
        legacy_revision, needs = legacy.get(report.id, (None, None))
        sources.setdefault(case.id, Source(case, report, current, first, categories[current.id], legacy_revision, needs))
    return sources


def clock_flags(created: datetime | None, received: datetime | None, now: datetime) -> list[str]:
    if created is None:
        return ["missing_device_time"]
    if created > now or (received is not None and created > received):
        return ["future_device_time"]
    if created <= DEVICE_EPOCH:
        return ["implausible_device_time"]
    return []


def observations(source: Source) -> dict:
    return {
        "source": source.reference(), "people_count": source.current.people_count,
        "statuses": {key: (source.current.reported_metadata or {}).get(key, "unknown") for key in ASSISTANCE},
        "categories": source.categories,
    }


def conflict_flag(rule: str) -> bool:
    return "conflict" in rule or "mismatch" in rule


def reviewed_finding(finding: dict) -> tuple:
    other = finding["other_source"]
    return finding["rule"], finding["source"]["revision_id"], other["revision_id"] if other else None


def effective_order(order: list[UUID], moves: dict[UUID, int]) -> list[UUID]:
    effective = order.copy()
    for case_id, position in moves.items():
        effective.remove(case_id)
        effective.insert(position - 1, case_id)
    return effective


class ScopeView:
    def __init__(self, db: Session, scope_id: UUID, now: datetime):
        self.id = scope_id
        self.now = now
        self.state = db.get(ReviewScope, scope_id)
        self.policy = self.state.policy if self.state else None
        self.sources = load_sources(db, scope_id)
        self.events = db.scalars(select(ReviewEvent).where(ReviewEvent.scope_id == scope_id)
                                 .order_by(ReviewEvent.sequence)).all()
        self.event_by_id = {event.action_id: event for event in self.events}
        self.review = {item.report_id: item for item in db.scalars(select(SourceReview)
                       .where(SourceReview.report_id.in_([source.report.id for source in self.sources.values()])))}
        self.memberships = {item.member_id: item for item in db.scalars(select(CaseMembership)
                            .where(CaseMembership.scope_id == scope_id))}
        self.priorities = {item.case_id: item for item in db.scalars(select(CasePriority)
                           .where(CasePriority.scope_id == scope_id))}
        self.cycles = {item.case_id: item for item in db.scalars(select(FollowupCycle)
                       .where(FollowupCycle.scope_id == scope_id))}
        self.pairs = {(item.low_id, item.high_id): item for item in db.scalars(select(ReviewPair)
                      .where(ReviewPair.scope_id == scope_id))}
        self.groups = defaultdict(list)
        for source_id in self.sources:
            self.groups[self.anchor(source_id)].append(source_id)
        self.case_history = defaultdict(list)
        self.changed_membership = {}
        for event in self.events:
            affected = {event.case_id, event.other_id} - {None}
            affected.update(UUID(member) for member in event.details.get("members", []))
            for source_id in affected:
                self.case_history[source_id].append(event)
                if event.kind in MEMBERSHIP_EVENTS:
                    self.changed_membership[source_id] = event
        self.candidates = defaultdict(list)
        for (low, high), pair in self.pairs.items():
            if self.event_by_id[pair.latest_id].kind == "candidate":
                self.candidates[low].append(high)
                self.candidates[high].append(low)
        self.households = defaultdict(list)
        for source_id, source in self.sources.items():
            self.households[source.report.household_id].append(source_id)

    def anchor(self, source_id: UUID) -> UUID:
        membership = self.memberships.get(source_id)
        return membership.anchor_id if membership else source_id

    def waiting_since(self, anchor: UUID) -> datetime | None:
        sources = [self.sources[case_id] for case_id in self.groups[anchor]]
        receipts = [source.first_received for source in sources]
        if receipts and all(receipt is not None and receipt <= self.now and receipt <= source.current.received_at
                            for source, receipt in zip(sources, receipts)):
            return min(receipts)
        return None

    def levels(self) -> dict[str, dict]:
        return {level["name"]: level for level in self.policy["levels"]} if self.policy else {}

    def base_order(self) -> list[UUID]:
        levels = {name: index for index, name in enumerate(self.levels())}
        ordering = []
        for anchor in self.groups:
            priority = self.priorities.get(anchor)
            waiting = self.waiting_since(anchor)
            if priority and priority.urgency in levels and waiting is not None:
                ordering.append((levels[priority.urgency], waiting, anchor))
        return [anchor for _, _, anchor in sorted(ordering)]

    def version(self, order: list[UUID] | None = None) -> str:
        revision = str(self.state.version) if self.state else str(self.id)
        order = self.base_order() if order is None else order
        # Includes clock-bound entry of previously invalid future service timestamps.
        return sha256(":".join([revision, *map(str, order)]).encode()).hexdigest()

    def verification(self, source: Source) -> tuple[str, list[str] | None, ReviewEvent | None]:
        review = self.review.get(source.report.id)
        latest = self.event_by_id[review.latest_id] if review else None
        confirmed = self.event_by_id[review.confirmed_id] if review and review.confirmed_id else None
        needs = confirmed.details["verified_needs"] if confirmed else source.legacy_needs
        membership = self.changed_membership.get(source.case.id)
        if latest is not None:
            if latest.details["source"]["revision_id"] != str(source.current.id):
                return "reassessment", needs, confirmed
            if membership and membership.sequence > latest.sequence and latest.kind in {"confirm", "correct"}:
                return "reassessment", needs, confirmed
            return DECISION_STATES[latest.kind], needs, confirmed
        if source.legacy_confirmed:
            state = "confirmed" if source.legacy_confirmed.id == source.current.id and not membership else "reassessment"
            return state, needs, None
        return "pending", None, None

    def current_alert(self, anchor: UUID) -> FollowupCycle | None:
        return next((self.cycles[member] for member in self.groups[anchor]
                     if member in self.cycles and self.cycles[member].alert_anchor_id == anchor), None)

    def group_cycles(self, anchor: UUID) -> list[FollowupCycle]:
        return [self.cycles[member] for member in self.groups[anchor] if member in self.cycles]

    def stale(self, source: Source) -> bool | None:
        revision = source.current
        if not self.policy or clock_flags(revision.created_at, revision.received_at, self.now):
            return None
        deadline = after(revision.created_at, self.policy["stale_minutes"])
        return deadline is not None and self.now >= deadline

    def evidence(self, source_id: UUID) -> list[dict]:
        source = self.sources[source_id]
        current = observations(source)
        revision = source.current
        evidence = []

        def flag(rule, values, other=None):
            evidence.append({
                "rule": rule, "rule_version": 1, "observed_at": iso(self.now),
                "source": current["source"], "other_source": other, "values": values,
            })

        clocks = clock_flags(revision.created_at, revision.received_at, self.now)
        for clock in clocks:
            flag(clock, {"event_at": iso(revision.created_at), "received_at": iso(revision.received_at)})
        if not self.policy:
            flag("staleness_policy_missing", {})
        elif clocks:
            flag("staleness_time_unavailable", {"clock_flags": clocks})
        elif self.stale(source):
            flag("stale_observation", {"stale_minutes": self.policy["stale_minutes"], "event_at": iso(revision.created_at)})
        if source.first_received is None:
            flag("missing_service_receipt", {})
        elif source.first_received > self.now:
            flag("future_service_receipt", {"first_received_at": iso(source.first_received)})
        elif source.first_received > revision.received_at:
            flag("inconsistent_service_receipt", {"first_received_at": iso(source.first_received),
                                                 "current_received_at": iso(revision.received_at)})
        group = self.groups[self.anchor(source_id)]
        comparable = (set(group) | set(self.candidates[source_id]) | set(self.households[source.report.household_id]))
        for other_id in sorted(comparable - {source_id}):
            if other_id not in self.sources:
                continue
            other_source = self.sources[other_id]
            if other_source.current.is_synthetic != revision.is_synthetic:
                continue
            other = observations(other_source)
            if current["source"]["household_id"] != other["source"]["household_id"]:
                flag("household_mismatch", {"current": current["source"]["household_id"],
                                             "other": other["source"]["household_id"]}, other["source"])
                continue
            if current["people_count"] != other["people_count"]:
                flag("people_count_mismatch", {"current": current["people_count"], "other": other["people_count"]},
                     other["source"])
            if (current["source"]["household_label"] and other["source"]["household_label"]
                    and current["source"]["household_label"] != other["source"]["household_label"]):
                flag("household_label_mismatch", {"current": current["source"]["household_label"],
                                                  "other": other["source"]["household_label"]}, other["source"])
            for key, value in current["statuses"].items():
                previous = other["statuses"][key]
                if {previous, value} == {"yes", "no"}:
                    flag(f"{key}_status_conflict", {"current": value, "other": previous}, other["source"])
        _, verified, confirmed = self.verification(source)
        previous = confirmed.details["observation"] if confirmed else None
        if previous is None and source.legacy_confirmed:
            legacy = source.legacy_confirmed
            previous = {
                "source": dict(source.reference(), revision_id=str(legacy.id), report_version=legacy.report_version,
                               created_at=iso(legacy.created_at), received_at=iso(legacy.received_at)),
                "statuses": {key: (legacy.reported_metadata or {}).get(key, "unknown") for key in ASSISTANCE},
                "people_count": legacy.people_count,
            }
        if previous and previous["source"]["revision_id"] != str(revision.id):
            if current["people_count"] != previous["people_count"]:
                flag("confirmed_people_count_mismatch",
                     {"current": current["people_count"], "confirmed_observation": previous["people_count"]},
                     previous["source"])
            for key, value in current["statuses"].items():
                if ASSISTANCE[key] in verified:
                    expected = "yes"
                elif confirmed and confirmed.kind == "correct":
                    expected = "no"
                else:
                    expected = previous["statuses"][key]
                if {expected, value} == {"yes", "no"}:
                    flag(f"confirmed_{key}_status_conflict", {"current": value, "confirmed_observation": expected},
                         previous["source"])
        return evidence

    def active_moves(self, order: list[UUID]) -> dict[UUID, int]:
        ranked = set(order)
        base_order = list(map(str, order))
        moves = sorted(
            (priority for case_id, priority in self.priorities.items()
             if case_id in ranked and priority.override_id is not None
             and self.event_by_id[priority.override_id].details["base_order"] == base_order),
            key=lambda priority: self.event_by_id[priority.override_id].sequence,
        )
        return {move.case_id: move.override_position for move in moves}

    def rows(self, order: list[UUID], *, case_id: UUID | None = None, history: bool = True) -> list[dict]:
        # Always calculate ranks and evidence against the full authorised scope.
        # Only materialise requested rows and their visible history.
        if case_id is not None and case_id not in self.sources:
            raise not_found()
        base_ranks = {case_id: position for position, case_id in enumerate(order, start=1)}
        active_moves = self.active_moves(order)
        effective_ranks = {case_id: position for position, case_id in
                           enumerate(effective_order(order, active_moves), start=1)}
        items = []
        for source_id in (self.sources if case_id is None else (case_id,)):
            source = self.sources[source_id]
            anchor = self.anchor(source_id)
            priority = self.priorities.get(anchor)
            verification, needs, _ = self.verification(source)
            waiting = self.waiting_since(anchor)
            alert = self.current_alert(anchor)
            cycles = self.group_cycles(anchor)
            due_times = [at for cycle in cycles for at in (cycle.due_at, cycle.alert_due_at) if at is not None]
            escalate_times = [at for cycle in cycles for at in (cycle.escalate_at, cycle.alert_escalate_at)
                              if at is not None]
            evidence = self.evidence(source_id)
            flags = {finding["rule"] for finding in evidence}
            changed = self.changed_membership.get(source_id)
            review = self.review.get(source.report.id)
            latest = self.event_by_id[review.latest_id] if review else None
            if changed and (latest is None or latest.sequence < changed.sequence):
                flags.add("membership_reassessment")
            source_cycle = self.cycles.get(source_id)
            if source_cycle and any(
                restored["after"]["cycle_id"] == str(source_cycle.cycle_id)
                for event in self.case_history[source_id]
                for restored in event.details.get("restored_cycles", [])
            ):
                flags.add("shared_followup_reassessment")
            if latest and verification in {"confirmed", "corrected"}:
                reviewed = {reviewed_finding(finding) for finding in latest.details["evidence"]}
                if any(conflict_flag(finding["rule"]) and reviewed_finding(finding) not in reviewed
                       for finding in evidence):
                    verification = "reassessment"
            if alert and any(cycle.alert_due_at and cycle.due_at != cycle.alert_due_at for cycle in cycles):
                flags.add("deadline_reassessment")
            blockers = []
            if not self.policy:
                blockers.append("policy_missing")
            if waiting is None:
                blockers.append("service_receipt_unavailable")
            if priority is None or priority.urgency is None:
                blockers.append("urgency_unconfirmed")
            # Downstream resource and predecessor data are not available in Phase 3.
            blockers.append("operational_readiness_unavailable")
            items.append({
                "scope_id": str(self.id), "id": str(source_id), "report_id": str(source.report.id),
                "case_version": source.case.case_version, "report_version": source.current.report_version,
                "synthetic": source.current.is_synthetic, "anchor_id": str(anchor),
                "members": [str(member) for member in self.groups[anchor]],
                "candidates": sorted(map(str, self.candidates[source_id])),
                "description": source.current.distress_description, "location_label": source.current.location_label,
                "people_count": source.current.people_count, "categories": source.categories,
                "created_at": iso((source.original or source.current).created_at),
                "first_received_at": iso(source.first_received), "verification": verification, "verified_needs": needs,
                "flags": sorted(flags), "stale": self.stale(source),
                "urgency": priority.urgency if priority else None, "rank": base_ranks.get(anchor),
                "effective_rank": effective_ranks.get(anchor), "override_position": active_moves.get(anchor),
                "waiting_since": iso(waiting), "due_at": iso(min(due_times, default=None)),
                "alert_id": str(alert.alert_id) if alert else None,
                "detected_at": iso(alert.detected_at) if alert else None,
                "alert_due_at": iso(alert.alert_due_at) if alert else None,
                "acknowledged": bool(alert and alert.acknowledged_at is not None),
                "escalated": bool(alert and any(cycle.escalated_at for cycle in cycles)),
                "escalate_at": iso(min(escalate_times, default=None)),
                "blockers": blockers, "history": [event_output(event) for event in self.case_history[source_id]] if history else [],
            })
        return items


def response(view: ScopeView, *, filters: Search | None = None, priority: bool = False) -> dict:
    order = view.base_order()
    items = view.rows(order, case_id=filters.case_id if filters else None)
    if filters is None:
        page, page_size, total = 1, max(1, len(items)), len(items)
    else:
        search_rows = items
        if priority and filters.case_id is None:
            items = [item for item in items if item["id"] == item["anchor_id"]]
        matchers = {
            "pending": lambda row: (row["verification"] in {"pending", "deferred", "clarification"}
                                    or row["verified_needs"] is None),
            "conflicting": lambda row: any(map(conflict_flag, row["flags"])),
            "stale": lambda row: row["stale"] is True,
            "duplicates": lambda row: bool(row["candidates"]),
            "reassessment": lambda row: row["verification"] == "reassessment" or bool(
                {"membership_reassessment", "deadline_reassessment", "shared_followup_reassessment"}
                .intersection(row["flags"])),
            "overdue": lambda row: row["alert_id"] is not None,
            "escalated": lambda row: row["escalated"],
            "unranked": lambda row: row["rank"] is None,
        }
        if filters.filter != "all":
            items = [item for item in items if matchers[filters.filter](item)]
        term = filters.search.strip().casefold()
        if term:
            match_key = "anchor_id" if priority and filters.case_id is None else "id"
            matches = {item[match_key] for item in search_rows if any(term in value.casefold() for value in (
                item["id"], item["anchor_id"], item["report_id"], item["description"], item["location_label"] or "",
            ))}
            items = [item for item in items if item[match_key] in matches]
        items.sort(key=lambda row: row["id"])
        if filters.sort != "default":
            with_time = [row for row in items if row["first_received_at"] is not None]
            with_time.sort(key=lambda row: datetime.fromisoformat(row["first_received_at"]),
                           reverse=filters.sort == "newest")
            items = with_time + [row for row in items if row["first_received_at"] is None]
        elif priority:
            items.sort(key=lambda row: (not row["escalated"], row["effective_rank"] is None,
                                        row["effective_rank"] or 0, row["waiting_since"] or ""))
        else:
            items.sort(key=lambda row: (row["first_received_at"] is None, row["first_received_at"] or ""))
        page, page_size, total = filters.page, filters.page_size, len(items)
        start = (page - 1) * page_size
        items = items[start:start + page_size]
        for item in items:
            del item["scope_id"]
    return {
        "items": items, "total": total, "page": page, "page_size": page_size,
        "version": view.version(order), "observed_at": iso(view.now), "policy": view.policy,
        "last_sweep": iso(view.state.last_sweep) if view.state else None,
        "policy_history": [event_output(event) for event in view.events if event.kind == "policy"],
    }


def snapshot(db: Session, scope_id: UUID, now: datetime) -> dict:
    """Return every source under one already-authorised scope at a caller-supplied UTC instant."""
    return response(ScopeView(db, scope_id, now))
