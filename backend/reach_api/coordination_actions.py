"""Transactional coordinator commands and follow-up state transitions."""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import insert, select, text
from sqlalchemy.orm import Session

from reach_api.coordination import ScopeView, after, bump_scope, effective_order, event_output, iso, not_found, observations
from reach_api.coordination_schema import ALERT_KINDS, PAIR_KINDS, PRIORITY_KINDS, REVIEW_KINDS, Command
from reach_api.http.errors import ApiProblem
from reach_api.persistence.coordination import (
    CaseMembership, CasePriority, FollowupCycle, ReviewEvent, ReviewPair, ReviewScope, SourceReview,
)
from reach_api.persistence.models import CoordinatorScope, Incident


def conflict(message="Current information has changed. Refresh and review it before submitting again.") -> ApiProblem:
    return ApiProblem(409, "conflict", message)


def invalid(message: str) -> ApiProblem:
    return ApiProblem(422, "invalid_request", message)


def add_event(db: Session, view: ScopeView, kind: str, reason: str, case: UUID, details: dict) -> ReviewEvent:
    event = ReviewEvent(action_id=uuid4(), scope_id=view.id, kind=kind, reason=reason, case_id=case,
                        at=view.now, details=details)
    db.add(event)
    return event


def priority_for(db: Session, view: ScopeView, case_id: UUID) -> CasePriority:
    priority = view.priorities.get(case_id)
    if priority is None:
        priority = CasePriority(case_id=case_id, scope_id=view.id)
        db.add(priority)
        view.priorities[case_id] = priority
    return priority


def cycle_for(db: Session, view: ScopeView, case_id: UUID) -> FollowupCycle:
    cycle = view.cycles.get(case_id)
    if cycle is None:
        cycle = FollowupCycle(case_id=case_id, scope_id=view.id, cycle_id=uuid4())
        db.add(cycle)
        view.cycles[case_id] = cycle
    return cycle


def validate_targets(view: ScopeView, command: Command) -> None:
    for target in (command.case_id, command.other_id):
        if target is not None and target not in view.sources:
            raise not_found()
    if command.kind in PAIR_KINDS:
        left, right = view.sources[command.case_id], view.sources[command.other_id]
        if left.current.is_synthetic != right.current.is_synthetic:
            raise not_found()


def locked_cases(db: Session, view: ScopeView, command: Command) -> None:
    targets = {member for case in (command.case_id, command.other_id) if case is not None
               for member in view.groups[view.anchor(case)]}
    if command.kind == "policy":
        targets = view.sources.keys()
    if targets:
        db.scalars(select(Incident.id).where(Incident.scope_id == view.id, Incident.id.in_(targets))
                   .order_by(Incident.id).with_for_update()).all()


def review_source(db: Session, view: ScopeView, command: Command, event: ReviewEvent) -> None:
    source = view.sources[command.case_id]
    projection = view.review.get(source.report.id)
    _, prior_needs, confirmed = view.verification(source)
    evidence = view.evidence(command.case_id)
    details = {
        "source": source.reference(), "observation": observations(source),
        "previous_decision_id": str(projection.latest_id) if projection else None,
        "previous_confirmation_id": str(confirmed.action_id) if confirmed else None,
        "previous_verified_needs": prior_needs, "evidence": evidence,
        "evidence_disposition": command.kind, "policy": view.policy,
    }
    if confirmed is None and source.legacy_confirmed:
        details["legacy_confirmation_revision_id"] = str(source.legacy_confirmed.id)
    if projection is None:
        projection = SourceReview(report_id=source.report.id)
        db.add(projection)
    projection.latest_id = command.action_id
    if command.kind in {"confirm", "correct"}:
        details["verified_needs"] = source.categories if command.kind == "confirm" else sorted(command.needs)
        projection.confirmed_id = command.action_id
    elif command.kind == "clarify":
        details["pending_local_followup"] = True
    event.details = details


def active_alerts(view: ScopeView, members) -> list[dict]:
    return [cycle_details(view.cycles[member]) for member in sorted(members) if member in view.cycles]


def restore_shared_followup(db: Session, view: ScopeView, link: ReviewEvent, left: UUID, right: UUID) -> dict:
    """Restore individual deadlines when a group follow-up's coverage is ambiguous."""
    shared_followups = [
        event for event in view.case_history[left] if event.kind == "followup" and event.sequence > link.sequence
        and str(right) in event.details["members"]
    ]
    if not shared_followups:
        return {}

    # An original cycle has no preceding follow-up. Later cycles are ordered
    # by the service sequence that created them, even if timestamps tie or a
    # prior split has already reinstated an older cycle.
    origins = {
        cycle_id: event.sequence for event in view.events if event.kind == "followup"
        for cycle_id in event.details["next_cycle_ids"]
    }
    snapshots = {}
    for shared in shared_followups:
        for previous in shared.details["cycles_before"]:
            case = UUID(previous["case_id"])
            if case not in view.sources or view.anchor(case) != left:
                continue
            membership = view.memberships.get(case)
            if membership and view.event_by_id[membership.link_id].sequence > shared.sequence:
                continue
            if previous["due_at"] is None and previous["alert_due_at"] is None:
                continue
            if any(event.kind == "followup" and event.sequence > shared.sequence
                   and event.details["members"] == [str(case)] for event in view.case_history[case]):
                continue
            # For repeated closures of an identical cycle, retain its latest
            # complete state before closure.
            key = (origins.get(previous["cycle_id"], 0), -shared.sequence)
            existing = snapshots.get(case)
            if existing is None or key < existing[0]:
                snapshots[case] = key, shared, previous

    restored = []
    for case, (key, shared, previous) in sorted(snapshots.items()):
        cycle = view.cycles.get(case)
        if cycle and str(cycle.cycle_id) == previous["cycle_id"]:
            continue
        if (cycle and (cycle.due_at is not None or cycle.alert_due_at is not None)
                and origins.get(str(cycle.cycle_id), 0) < key[0]):
            continue
        cycle = cycle or cycle_for(db, view, case)
        before = cycle_details(cycle)
        cycle.cycle_id = UUID(previous["cycle_id"])
        cycle.alert_id = UUID(previous["alert_id"]) if previous["alert_id"] else None
        cycle.alert_anchor_id = None
        for field in ("followed_up_at", "due_at", "escalate_at", "detected_at", "alert_due_at", "alert_escalate_at",
                      "acknowledged_at", "escalated_at"):
            value = previous[field]
            setattr(cycle, field, datetime.fromisoformat(value) if value else None)
        restored.append({"before": before, "after": cycle_details(cycle), "shared_followup_action_id": str(shared.action_id)})
    return {
        "shared_followup_requires_reassessment": True,
        "shared_followup_action_id": str(shared_followups[0].action_id),
        "restored_cycles": restored,
    }


def association(db: Session, view: ScopeView, command: Command, event: ReviewEvent) -> set[UUID]:
    left, right = command.case_id, command.other_id
    if left == right:
        raise invalid("Choose two different cases.")
    low, high = sorted((left, right))
    pair = view.pairs.get((low, high))
    prior = view.event_by_id[pair.latest_id] if pair else None
    left_anchor, right_anchor = view.anchor(left), view.anchor(right)
    sources = [view.sources[case].reference() for case in (low, high)]
    signature = [source["revision_id"] for source in sources]
    event.details = {
        "sources": sources, "evidence_signature": signature,
        "previous_pair_action_id": str(prior.action_id) if prior else None,
        "different_households": sources[0]["household_id"] != sources[1]["household_id"],
    }
    if command.kind in {"candidate", "separate"}:
        if left_anchor == right_anchor:
            raise conflict("These cases are already associated.")
        if (prior and prior.details["evidence_signature"] == signature
                and (prior.kind == command.kind or (prior.kind == "separate" and command.kind == "candidate"))):
            raise conflict("This pair has already been reviewed against the same evidence.")
    else:
        affected = set(view.groups[left_anchor]) | set(view.groups[right_anchor])
        event.details.update({
            "members": sorted(map(str, affected)), "cycles_before": active_alerts(view, affected),
            "previous_urgency": {
                str(anchor): view.priorities[anchor].urgency for anchor in {left_anchor, right_anchor}
                if anchor in view.priorities
            },
        })
        if command.kind == "link":
            if left != left_anchor or right != right_anchor or len(view.groups[right]) != 1:
                raise conflict("Select an anchor and a standalone member; groups cannot be implicitly merged.")
            if prior and prior.kind == "separate" and prior.details["evidence_signature"] == signature:
                raise conflict("New source evidence is needed to reconsider this keep-separate decision.")
            db.add(CaseMembership(member_id=right, anchor_id=left, scope_id=view.id, link_id=command.action_id))
            priority_for(db, view, left).urgency = None
            priority_for(db, view, right).urgency = None
            event.details["members_after"] = {str(left): sorted(map(str, affected))}
        else:
            membership = view.memberships.get(right)
            if membership is None or membership.anchor_id != left:
                raise conflict("This association is no longer current.")
            event.details["reverses_action_id"] = str(membership.link_id)
            event.details.update(restore_shared_followup(db, view, view.event_by_id[membership.link_id], left, right))
            db.delete(membership)
            for case in (left, right):
                priority = priority_for(db, view, case)
                priority.urgency = priority.standalone_urgency if case == right or len(affected) == 2 else None
            event.details["members_after"] = {str(left): sorted(map(str, affected - {right})), str(right): [str(right)]}
        event.details["shared_decisions_require_reassessment"] = True
    if pair is None:
        pair = ReviewPair(low_id=low, high_id=high, scope_id=view.id)
        db.add(pair)
    pair.latest_id = event.action_id
    return affected if command.kind in {"link", "unlink"} else set()


def check_policy(view: ScopeView, command: Command) -> dict:
    policy = command.policy.model_dump(mode="json")
    levels = {level["name"] for level in policy["levels"]}
    for priority in view.priorities.values():
        for name in (priority.urgency, priority.standalone_urgency):
            if name is not None and name not in levels:
                raise invalid("Reassign existing urgency decisions before removing their levels.")
    return policy


def proposed_deadline(view: ScopeView, levels: dict, anchor: UUID, case: UUID) -> tuple[datetime | None, datetime | None] | None:
    priority = view.priorities.get(anchor)
    level = levels.get(priority.urgency) if priority else None
    waiting = view.waiting_since(anchor)
    if level is None or waiting is None:
        return None
    cycle = view.cycles.get(case)
    basis = (cycle.followed_up_at if cycle else None) or view.sources[case].first_received
    due = after(basis, level["followup_minutes"])
    return (due, after(due, level["escalation_minutes"]) if due else None)


def policy_impact(view: ScopeView, policy: dict) -> dict:
    levels = {level["name"]: level for level in policy["levels"]}
    overdue = 0
    for anchor, members in view.groups.items():
        if view.current_alert(anchor):
            overdue += 1
            continue
        for member in members:
            cycle = view.cycles.get(member)
            proposed = proposed_deadline(view, levels, anchor, member)
            due = proposed[0] if proposed else None
            times = [due, cycle.due_at if cycle else None, cycle.alert_due_at if cycle else None]
            if any(at is not None and at <= view.now for at in times):
                overdue += 1
                break
    return {"affected": len(view.groups) if view.policy != policy else 0, "overdue": overdue}


def preview(view: ScopeView, command: Command) -> dict:
    if command.kind != "policy":
        raise invalid("Only policy changes can be previewed here.")
    if command.version != view.version():
        raise conflict()
    return policy_impact(view, check_policy(view, command))


def priority_change(db: Session, view: ScopeView, command: Command, event: ReviewEvent) -> None:
    case = command.case_id
    if view.anchor(case) != case:
        raise conflict("Select the current shared case anchor.")
    priority = priority_for(db, view, case)
    members = list(map(str, view.groups[case]))
    event.details = {"members": members, "policy": view.policy, "source": view.sources[case].reference()}
    if command.kind == "urgency":
        if command.urgency not in view.levels():
            raise invalid("Select a level from the current scope policy.")
        event.details.update({"previous_urgency": priority.urgency, "urgency": command.urgency})
        priority.urgency = command.urgency
        if len(members) == 1:
            priority.standalone_urgency = command.urgency
        return

    order = view.base_order()
    moves = view.active_moves(order)
    previous_position = moves.get(case)
    if command.kind == "override":
        if case not in order or command.position > len(order):
            raise invalid("Choose a valid position in the ranked queue.")
    elif previous_position is None:
        raise conflict("This case has no current override.")

    event.details.update({
        "previous_position": previous_position, "base_rank": order.index(case) + 1,
        "base_order": list(map(str, order)), "previous_effective_rank": effective_order(order, moves).index(case) + 1,
    })
    moves.pop(case, None)
    if command.kind == "override":
        event.details.update({"position": command.position,
                              "supersedes_action_id": str(priority.override_id) if priority.override_id else None})
        moves[case] = command.position
        priority.override_position, priority.override_id = command.position, command.action_id
    else:
        event.details["withdraws_action_id"] = str(priority.override_id)
        priority.override_position = priority.override_id = None
    event.details["effective_rank"] = effective_order(order, moves).index(case) + 1


def expire_overrides(db: Session, view: ScopeView, causes: set[UUID], reason: str, *, all_moves=False) -> bool:
    order = list(map(str, view.base_order()))
    changed = False
    for case, priority in view.priorities.items():
        if priority.override_id is None:
            continue
        previous = view.event_by_id[priority.override_id]
        if all_moves or case in causes or previous.details["base_order"] != order:
            add_event(db, view, "override_expired", reason, case, {
                "override_action_id": str(priority.override_id), "previous_position": priority.override_position,
                "members": list(map(str, view.groups[view.anchor(case)])),
            })
            priority.override_id = None
            priority.override_position = None
            changed = True
    return changed


def cycle_details(cycle: FollowupCycle) -> dict:
    return {
        "case_id": str(cycle.case_id), "cycle_id": str(cycle.cycle_id),
        "alert_id": str(cycle.alert_id) if cycle.alert_id else None,
        "due_at": iso(cycle.due_at), "escalate_at": iso(cycle.escalate_at),
        "detected_at": iso(cycle.detected_at), "alert_due_at": iso(cycle.alert_due_at),
        "alert_escalate_at": iso(cycle.alert_escalate_at), "followed_up_at": iso(cycle.followed_up_at),
        "acknowledged_at": iso(cycle.acknowledged_at), "escalated_at": iso(cycle.escalated_at),
    }


def schedule(db: Session, view: ScopeView, anchors, reason: str) -> bool:
    levels = view.levels()
    changed = False
    for anchor in sorted(anchors):
        members = view.groups[anchor]
        for member in members:
            proposed = proposed_deadline(view, levels, anchor, member)
            if proposed is None:
                continue
            due, escalation = proposed
            cycle = cycle_for(db, view, member)
            if (cycle.due_at, cycle.escalate_at) != (due, escalation):
                before = cycle_details(cycle)
                cycle.due_at, cycle.escalate_at = due, escalation
                add_event(db, view, "deadline_scheduled", reason, anchor, {
                    "members": list(map(str, members)), "before": before, "after": cycle_details(cycle),
                    "policy": view.policy, "waiting_since": iso(view.waiting_since(anchor)),
                })
                changed = True
    return changed


def reconcile_alerts(db: Session, view: ScopeView) -> bool:
    winners = {}
    for anchor in view.groups:
        detected = [cycle for cycle in view.group_cycles(anchor) if cycle.alert_id is not None]
        if detected:
            winners[anchor] = min(detected, key=lambda cycle: (cycle.detected_at, cycle.alert_due_at, cycle.case_id))
    cleared = False
    for cycle in view.cycles.values():
        if cycle.alert_anchor_id is not None and winners.get(cycle.alert_anchor_id) is not cycle:
            cycle.alert_anchor_id = None
            cleared = True
    if cleared:
        db.flush()  # Clear old unique keys before transferring the active rows.
    changed = cleared
    for anchor, cycle in winners.items():
        if cycle.alert_anchor_id != anchor:
            cycle.alert_anchor_id = anchor
            changed = True
    return changed


def evaluate(db: Session, view: ScopeView) -> bool:
    """Materialise newly due conditions; caller owns the scope lock."""
    changed = reconcile_alerts(db, view)
    for anchor, members in view.groups.items():
        cycles = view.group_cycles(anchor)
        for cycle in cycles:
            if cycle.due_at is not None and view.now >= cycle.due_at and cycle.alert_due_at is None:
                cycle.alert_due_at, cycle.alert_escalate_at = cycle.due_at, cycle.escalate_at
                changed = True
        alert = view.current_alert(anchor)
        if alert is None:
            due = [cycle for cycle in cycles if cycle.alert_due_at is not None]
            if due:
                alert = min(due, key=lambda cycle: (cycle.alert_due_at, cycle.case_id))
                alert.alert_id, alert.alert_anchor_id, alert.detected_at = uuid4(), anchor, view.now
                add_event(db, view, "alert_detected", "Follow-up deadline reached.", anchor, {
                    "members": list(map(str, members)), "cycle": cycle_details(alert), "policy": view.policy,
                    "waiting_since": iso(view.waiting_since(anchor)),
                })
                changed = True
        if alert is None:
            continue
        for cycle in cycles:
            if cycle.alert_due_at is None or cycle.escalated_at is not None:
                continue
            threshold = min((at for at in (cycle.alert_escalate_at, cycle.escalate_at) if at is not None), default=None)
            if threshold is not None and view.now >= threshold:
                cycle.escalated_at = view.now
                add_event(db, view, "auto_escalate", "Outstanding follow-up reached its escalation threshold.",
                          cycle.case_id, {
                              "members": list(map(str, members)), "cycle": cycle_details(cycle),
                              "alert_id": str(alert.alert_id), "threshold_at": iso(threshold), "policy": view.policy,
                          })
                changed = True
    return changed


def alert_action(view: ScopeView, command: Command, event: ReviewEvent) -> None:
    anchor = view.anchor(command.case_id)
    alert = view.current_alert(anchor)
    if alert is None or alert.alert_id != command.alert_id:
        raise conflict("This alert is no longer current.")
    cycles = view.group_cycles(anchor)
    event.details = {
        "members": list(map(str, view.groups[anchor])), "alert_id": str(alert.alert_id),
        "cycles_before": [cycle_details(cycle) for cycle in cycles], "policy": view.policy,
        "waiting_since": iso(view.waiting_since(anchor)),
    }
    if command.kind == "acknowledge":
        for cycle in cycles:
            if cycle.alert_id is not None and cycle.acknowledged_at is None:
                cycle.acknowledged_at = view.now
    elif command.kind == "escalate":
        if alert.escalated_at is None:
            alert.escalated_at = view.now
    else:
        for cycle in cycles:
            cycle.cycle_id, cycle.followed_up_at = uuid4(), view.now
            cycle.due_at = cycle.escalate_at = cycle.detected_at = None
            cycle.alert_id = cycle.alert_anchor_id = cycle.alert_due_at = cycle.alert_escalate_at = None
            cycle.acknowledged_at = cycle.escalated_at = None
        event.details["next_cycle_ids"] = [str(cycle.cycle_id) for cycle in cycles]


def apply(db: Session, view: ScopeView, command: Command, actor: UUID) -> dict:
    """Apply one currently authorised command under the exclusive scope lock."""
    validate_targets(view, command)
    # Action IDs are global. Scopes may race on the same ID without blocking unrelated writes.
    db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
               {"key": f"coordination-action:{command.action_id}"})
    normalized = command.model_dump(mode="json")
    receipt = db.get(ReviewEvent, command.action_id)
    if receipt is not None:
        if receipt.scope_id != view.id and db.get(CoordinatorScope, (receipt.scope_id, actor)) is None:
            raise not_found()
        if receipt.scope_id == view.id and receipt.actor_id == actor and receipt.command == normalized:
            return event_output(receipt)
        raise conflict("This action ID has already been used.")
    if command.version != view.version():
        raise conflict()
    locked_cases(db, view, command)
    event = ReviewEvent(action_id=command.action_id, scope_id=view.id, at=view.now, actor_id=actor,
                        kind=command.kind, reason=command.reason, case_id=command.case_id,
                        other_id=command.other_id, command=normalized, details={})
    affected = set()
    configure = command.kind == "policy"
    changes_group = command.kind in {"link", "unlink"}
    changes_urgency = command.kind == "urgency"
    if configure or changes_group or changes_urgency:
        # Preserve a due condition even when the threshold changes between scheduled sweeps.
        evaluate(db, view)
        db.flush()
    if command.kind in REVIEW_KINDS:
        review_source(db, view, command, event)
    elif command.kind in PAIR_KINDS:
        affected = association(db, view, command, event)
    elif configure:
        policy = check_policy(view, command)
        event.details = {"previous_policy": view.policy, "policy": policy, "impact": policy_impact(view, policy)}
        state = bump_scope(db, view.id)
        state.policy = policy
    elif command.kind in PRIORITY_KINDS:
        priority_change(db, view, command, event)
    elif command.kind in ALERT_KINDS:
        if command.kind == "followup" and view.current_alert(view.anchor(command.case_id)):
            for member in view.groups[view.anchor(command.case_id)]:
                cycle_for(db, view, member)
        alert_action(view, command, event)
    # Insert the complete immutable receipt before flushing projections that reference it.
    with db.no_autoflush:
        db.execute(insert(ReviewEvent).values(
            action_id=event.action_id, scope_id=event.scope_id, at=event.at, actor_id=event.actor_id,
            kind=event.kind, reason=event.reason, case_id=event.case_id, other_id=event.other_id,
            command=event.command, details=event.details,
        ))
    db.flush()
    if configure or changes_group or changes_urgency or command.kind == "followup":
        updated = ScopeView(db, view.id, view.now)
        anchors = updated.groups.keys() if configure else {updated.anchor(case) for case in affected | {command.case_id}}
        if configure or changes_group or changes_urgency:
            expire_overrides(
                db, updated, affected, "Ordering inputs changed.",
                all_moves=(configure and event.details["previous_policy"] != updated.policy)
                or (changes_urgency and event.details["previous_urgency"] != command.urgency and
                    command.case_id in updated.base_order()),
            )
        schedule(db, updated, anchors, "Follow-up timing recalculated.")
        evaluate(db, updated)
    bump_scope(db, view.id)
    db.flush()
    return event_output(event)


def sweep(db: Session, scope_id: UUID, now: datetime) -> None:
    view = ScopeView(db, scope_id, now)
    changed = expire_overrides(db, view, set(), "Ranked membership or ordering changed.")
    scheduled = schedule(db, view, view.groups.keys(), "Current confirmed urgency supplies follow-up timing.")
    if evaluate(db, view) or changed or scheduled:
        state = bump_scope(db, scope_id)
    else:
        state = view.state
        if state is None:
            state = ReviewScope(scope_id=scope_id, version=scope_id)
            db.add(state)
    if state.last_sweep is None or state.last_sweep < now:
        state.last_sweep = now
