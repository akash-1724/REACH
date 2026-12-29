"""Scoped, read-only case projections for the coordinator dashboard.

Reported needs are not verification, and separate reports are not duplicate
review decisions. Only accepted revisions are projected as current information.
"""
from datetime import UTC, date, datetime, time, timedelta
from hashlib import sha256
from re import fullmatch
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator
from sqlalchemy import String, cast, func, or_, select, text
from sqlalchemy.orm import Session

from reach_api.http.auth import engine, require_origin, require_permission, settings
from reach_api.http.errors import ApiProblem
from reach_api.http.sos import check_live, creation_scopes, denied, report_access
from reach_api.identity.permissions import Permission, Principal
from reach_api.persistence.models import CaseEvent, CoordinatorScope, Incident, NeedSnapshot, SourceReport, SourceReportRevision
from reach_api.sos_schema import SOSMetadata
from reach_api.coordination import ScopeView, iso

router = APIRouter()
SEARCH_LOCATIONS = (
    SourceReportRevision.location_label,
    SourceReportRevision.reported_metadata['locality'].as_string(),
    SourceReportRevision.reported_metadata['address'].as_string(),
    SourceReportRevision.reported_metadata['landmark'].as_string(),
)
SORT_KEYS = {
    'first_received_at': Incident.id,  # tie breaker for the projected group receipt
    'received_at': SourceReportRevision.received_at,
    'people_count': SourceReportRevision.people_count,
    'id': Incident.id,
}


class Location(BaseModel):
    latitude: float
    longitude: float
    confirmed: bool
    label: str | None


class Payload(BaseModel):
    description: str
    categories: list[str]
    people_count: int
    location: Location
    household_label: str | None
    contact: str | None
    metadata: SOSMetadata | None


class Revision(BaseModel):
    report_version: int
    created_at: datetime
    received_at: datetime
    actor_id: UUID
    channel: str
    synthetic: bool
    payload: Payload


class Summary(BaseModel):
    scope_id: UUID
    coordination: dict
    id: UUID
    report_id: UUID
    report_version: int
    case_version: int
    created_at: datetime
    first_received_at: datetime | None
    received_at: datetime
    delivery_status: str
    team_acceptance_status: str
    rescue_progress: str
    synthetic: bool
    categories: list[str]
    people_count: int
    location_label: str | None
    emergency_type: str | None


class ConflictEvidence(BaseModel):
    message_id: UUID
    expected_case_version: int | None
    people_count: int
    categories: list[str]


class HistoryEvent(BaseModel):
    id: UUID
    actor_id: UUID
    occurred_at: datetime
    kind: str
    report_version: int | None
    case_version: int
    reason: str | None
    conflict_evidence: ConflictEvidence | None = None


class Detail(Summary):
    household_id: UUID
    observed_at: datetime
    can_correct: bool
    original: Revision | None
    current: Revision
    history: list[HistoryEvent]
    verified_needs: list[str]


class Directory(BaseModel):
    items: list[Summary]
    total: int
    page: int
    page_size: int
    synthetic_intake_enabled: bool
    can_create: bool
    observed_at: datetime
    newly_received: int
    period_start: datetime | None
    period_end: datetime | None
    source_count: int
    awaiting_verification: int
    overdue: int | None
    urgencies: list[str]
    snapshot: str
    active: None = None
    resolved: None = None


def query_date(value: object) -> date:
    if not isinstance(value, str) or not fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', value):
        raise ValueError('use YYYY-MM-DD')
    return date.fromisoformat(value)


def query_text(value: object) -> object:
    if isinstance(value, str):
        if '\0' in value:
            raise ValueError('invalid text')
        value.encode('utf-8')
    return value


SearchText = Annotated[str, BeforeValidator(query_text), Field(max_length=200)]
ReceiptDate = Annotated[date, BeforeValidator(query_date)]


class SearchFilters(BaseModel):
    model_config = ConfigDict(extra='forbid')

    search: SearchText = ''
    location: SearchText = ''
    category: Annotated[str, BeforeValidator(query_text), Field(max_length=64)] = ''
    delivery: Annotated[str, BeforeValidator(query_text), Field(max_length=32)] = ''
    team: Annotated[str, BeforeValidator(query_text), Field(max_length=32)] = ''
    rescue: Annotated[str, BeforeValidator(query_text), Field(max_length=32)] = ''
    verification: Literal['', 'initial', 'pending', 'confirmed', 'corrected', 'deferred',
                          'clarification', 'reassessment'] = ''
    urgency: SearchText = ''
    initial_review: bool = False
    overdue: bool | None = None
    from_date: ReceiptDate | None = None
    to_date: ReceiptDate | None = None
    sort: Literal['first_received_at', 'received_at', 'people_count', 'id'] = 'received_at'
    direction: Literal['asc', 'desc'] = 'desc'
    page: int = Field(default=1, strict=True, ge=1, le=2147483647)
    page_size: int = Field(default=25, strict=True, ge=1, le=100)

    @model_validator(mode='after')
    def ordered_dates(self):
        if self.from_date is not None and self.to_date is not None and self.from_date >= self.to_date:
            raise ValueError('from_date must precede to_date')
        return self


class LegacyFilters(SearchFilters):
    model_config = ConfigDict(extra='ignore')
    status: Annotated[str, BeforeValidator(query_text), Field(max_length=32)] = ''
    page: int = Field(default=1, ge=1, le=2147483647)
    page_size: int = Field(default=25, ge=1, le=100)


def summary(incident: Incident, report: SourceReport, revision: SourceReportRevision,
            first_received_at: datetime | None, state: dict, *, detail=False) -> Summary:
    metadata = revision.reported_metadata or {}
    location = revision.location_label or metadata.get('locality') or metadata.get('address') or metadata.get('landmark')
    # The directory must not expose review notes, descriptions or private evidence.
    public_fields = ('anchor_id', 'members', 'verification', 'urgency', 'effective_rank',
                     'rank', 'alert_id', 'escalated', 'waiting_since', 'due_at')
    return Summary(scope_id=incident.scope_id,
                   coordination=state if detail else {k: state[k] for k in public_fields},
                   id=incident.id, report_id=report.id, report_version=revision.report_version,
                   case_version=incident.case_version, created_at=revision.created_at,
                   first_received_at=first_received_at, received_at=revision.received_at,
                   delivery_status=incident.delivery_status,
                   team_acceptance_status=incident.team_acceptance_status,
                   rescue_progress=incident.rescue_progress_status, synthetic=revision.is_synthetic,
                   categories=state['categories'], people_count=revision.people_count,
                   location_label=location, emergency_type=metadata.get('emergency_type'))


def revision_output(revision: SourceReportRevision, categories: list[str]) -> Revision:
    return Revision(report_version=revision.report_version, created_at=revision.created_at,
                    received_at=revision.received_at, actor_id=revision.actor_id,
                    channel=revision.channel, synthetic=revision.is_synthetic,
                    payload=Payload(description=revision.distress_description,
                         categories=categories,
                        people_count=revision.people_count,
                        location=Location(latitude=revision.latitude, longitude=revision.longitude,
                                          confirmed=True, label=revision.location_label),
                         household_label=revision.household_label, contact=revision.contact,
                         metadata=revision.reported_metadata))


def filtered_cases(actor: UUID, filters: SearchFilters, status: str, revision_ids: list[UUID]):
    # Use the same scoped latest revisions as the coordination projection.
    # Avoid resolving the first and latest revision again for each page.
    query = (select(Incident.id).select_from(Incident)
             .join(SourceReport, SourceReport.incident_id == Incident.id)
             .join(SourceReportRevision, SourceReportRevision.report_id == SourceReport.id)
             .join(CoordinatorScope, CoordinatorScope.scope_id == Incident.scope_id)
             .where(CoordinatorScope.user_id == actor, SourceReportRevision.id.in_(revision_ids)))
    if term := filters.search.strip():
        fields = (cast(Incident.id, String), cast(SourceReport.id, String), *SEARCH_LOCATIONS)
        query = query.where(or_(*(field.icontains(term, autoescape=True) for field in fields)))
    if term := filters.location.strip():
        query = query.where(or_(*(field.icontains(term, autoescape=True) for field in SEARCH_LOCATIONS)))
    if filters.category:
        query = query.where(select(NeedSnapshot.id).where(
            NeedSnapshot.revision_id == SourceReportRevision.id,
            NeedSnapshot.confirmation == 'reporter_confirmed', NeedSnapshot.category == filters.category).exists())
    if status:
        query = query.where(or_(Incident.delivery_status == status, Incident.team_acceptance_status == status,
                                Incident.rescue_progress_status == status))
    for field, value in ((Incident.delivery_status, filters.delivery), (Incident.team_acceptance_status, filters.team),
                         (Incident.rescue_progress_status, filters.rescue)):
        if value:
            query = query.where(field == value)
    return query


def midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=UTC)


def directory(request: Request, response: Response, principal: Principal, filters: SearchFilters, status: str = ''):
    with Session(engine(request)) as db, db.begin():
        db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
        grants = check_live(db, principal, Permission.INCIDENT_READ, lock=False)
        observed_at = db.scalar(select(func.statement_timestamp())).astimezone(UTC)
        period_start = midnight(filters.from_date) if filters.from_date is not None else None
        period_end = midnight(filters.to_date) if filters.to_date is not None else None
        explicit_period = period_start is not None or period_end is not None
        if period_start is None and period_end is None:
            period_start = midnight(observed_at.date())
            period_end = period_start + timedelta(days=1)
        scopes = db.scalars(select(CoordinatorScope.scope_id).where(
            CoordinatorScope.user_id == principal.id).order_by(CoordinatorScope.scope_id)).all()
        projections = [ScopeView(db, scope, observed_at) for scope in scopes]
        sources = {key: source for projection in projections for key, source in projection.sources.items()}
        views = []
        for projection in projections:
            order = projection.base_order()
            views.append({"items": projection.rows(order, history=False), "version": projection.version(order),
                          "policy": projection.policy,
                          "last_sweep": iso(projection.state.last_sweep) if projection.state else None})
        query = filtered_cases(principal.id, filters, status, [s.current.id for s in sources.values()])
        states = {item['id']: item for view in views for item in view['items']}
        levels = list(dict.fromkeys(level['name'] for view in views if view['policy']
                                    for level in view['policy']['levels']))
        initial = {s['anchor_id'] for s in states.values() if s['verified_needs'] is None}
        overdue_groups = {s['anchor_id'] for s in states.values() if s['alert_id']}
        first = {s['anchor_id']: datetime.fromisoformat(s['waiting_since']) if s['waiting_since'] else None
                 for s in states.values()}
        in_period = {anchor for anchor, received in first.items()
                     if received is not None and (period_start is None or received >= period_start)
                     and (period_end is None or received < period_end)}
        # Group receipts are sorted below; select the representative by source receipt.
        key = SORT_KEYS[filters.sort]
        order_columns = (key,) if filters.sort in ('id', 'first_received_at') else (key, Incident.id)
        ordering = [column.asc() if filters.direction == 'asc' else column.desc() for column in order_columns]
        # Select one matching source per group BEFORE pagination. Exact member ID
        # searches can still return the linked source instead of its anchor.
        matches = {}
        source_count = 0
        matching_ids = list(db.scalars(query.order_by(*ordering)))
        if filters.sort == 'first_received_at':
            matching_ids.sort(key=lambda key: sources[key].first_received or observed_at,
                              reverse=filters.direction == 'desc')
        for case_id in matching_ids:
            state = states[str(case_id)]
            anchor = state['anchor_id']
            if explicit_period and anchor not in in_period:
                continue
            if (filters.initial_review or filters.verification == 'initial') and anchor not in initial:
                continue
            if filters.verification not in ('', 'initial', state['verification']):
                continue
            if filters.urgency and filters.urgency != states[anchor]['urgency']:
                continue
            if filters.overdue is not None and filters.overdue != (anchor in overdue_groups):
                continue
            source_count += 1
            matches.setdefault(anchor, case_id)
        total = len(matches)
        newly_received = len(in_period.intersection(matches))
        offset = (filters.page - 1) * filters.page_size
        groups = list(matches)
        if filters.sort == 'first_received_at':
            groups.sort(key=lambda anchor: (first[anchor] or observed_at, anchor), reverse=filters.direction == 'desc')
            groups.sort(key=lambda anchor: first[anchor] is None)
        ids = [matches[group] for group in groups[offset:offset + filters.page_size]]
        items = [summary(sources[key].case, sources[key].report, sources[key].current,
                         first[states[str(key)]['anchor_id']], states[str(key)]) for key in ids]
        cadence = settings(request).followup_sweep_seconds
        available = bool(views and cadence) and all(
            v['policy'] and v['last_sweep'] and
            observed_at - timedelta(seconds=2 * cadence) <= datetime.fromisoformat(v['last_sweep']) <= observed_at
            for v in views)
        if filters.overdue is not None and not available:
            raise ApiProblem(409, "overdue_unavailable", "A current deadline check is required for all scopes.")
        token = sha256('|'.join([str(available), *(v['version'] for v in views)]).encode()).hexdigest()
        enabled = settings(request).enable_synthetic_sos
        can_create = enabled and Permission.SOS_SYNTHETIC in grants and len(creation_scopes(db, principal.id)) == 1
        response.headers['Cache-Control'] = 'no-store'
        return Directory(items=items, total=total, page=filters.page, page_size=filters.page_size,
                         source_count=source_count, snapshot=token, urgencies=levels,
                         awaiting_verification=len(initial.intersection(matches)),
                         overdue=len(overdue_groups.intersection(matches)) if available else None,
                         synthetic_intake_enabled=enabled, can_create=can_create, observed_at=observed_at,
                         newly_received=newly_received, period_start=period_start, period_end=period_end)


@router.get('/incidents', response_model=Directory)
def list_incidents(request: Request, response: Response, filters: Annotated[LegacyFilters, Query()],
                   principal: Principal = Depends(require_permission(Permission.INCIDENT_READ))):
    return directory(request, response, principal, filters, filters.status)


@router.post('/incidents/search', response_model=Directory, dependencies=[Depends(require_origin)])
def search_incidents(filters: SearchFilters, request: Request, response: Response,
                     principal: Principal = Depends(require_permission(Permission.INCIDENT_READ))):
    return directory(request, response, principal, filters)


@router.get('/incidents/{incident_id}', response_model=Detail)
def incident_detail(incident_id: UUID, request: Request, response: Response,
                    principal: Principal = Depends(require_permission(Permission.INCIDENT_READ))):
    with Session(engine(request)) as db, db.begin():
        db.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY'))
        grants = check_live(db, principal, Permission.INCIDENT_READ, lock=False)
        observed_at = db.scalar(select(func.statement_timestamp())).astimezone(UTC)
        scope_id = db.scalar(select(Incident.scope_id)
                             .join(CoordinatorScope, CoordinatorScope.scope_id == Incident.scope_id)
                             .where(Incident.id == incident_id, CoordinatorScope.user_id == principal.id))
        if scope_id is None:
            raise denied()
        projection = ScopeView(db, scope_id, observed_at)
        source = projection.sources.get(incident_id)
        if source is None:
            raise denied()
        incident, report, current, original = source.case, source.report, source.current, source.original
        can_correct = (settings(request).enable_synthetic_sos and Permission.SOS_SYNTHETIC in grants
                       and current.is_synthetic and report_access(db, report, principal.id, True, lock=False))
        events = db.scalars(select(CaseEvent).where(CaseEvent.incident_id == incident.id)
                            .order_by(CaseEvent.occurred_at, CaseEvent.id)).all()
        history = [HistoryEvent(id=e.id, actor_id=e.actor_id, occurred_at=e.occurred_at,
                                kind=e.event_type, report_version=e.report_version,
                                case_version=e.case_version, reason=e.reason,
                                conflict_evidence=(e.conflict_evidence if can_correct and e.event_type == 'conflict'
                                                   and e.actor_id == principal.id else None))
                   for e in events]
        response.headers['Cache-Control'] = 'no-store'
        state = projection.rows(projection.base_order(), case_id=incident_id)[0]
        # ScopeView already loaded current categories and legacy confirmations.
        latest = revision_output(current, source.categories)
        first = None
        if original is not None:
            first = latest if original.id == current.id else revision_output(original, list(db.scalars(
                select(NeedSnapshot.category).where(NeedSnapshot.revision_id == original.id,
                                                    NeedSnapshot.confirmation == 'reporter_confirmed')
                .order_by(NeedSnapshot.category))))
        return Detail(**summary(incident, report, current, source.first_received, state, detail=True).model_dump(),
                      household_id=report.household_id, observed_at=observed_at, can_correct=can_correct,
                      original=first, current=latest, history=history, verified_needs=state['verified_needs'] or [])
