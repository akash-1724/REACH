"""Scoped, read-only case projections for the coordinator dashboard.

Reported needs are not verification, and separate reports are not duplicate
review decisions. Only accepted revisions are projected as current information.
"""
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.orm import Session, aliased

from reach_api.http.auth import engine, require_permission, settings
from reach_api.http.sos import check_live, denied
from reach_api.identity.permissions import Permission, Principal
from reach_api.persistence.models import CaseEvent, CoordinatorScope, Incident, NeedSnapshot, SourceReport, SourceReportRevision

router = APIRouter()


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


class Revision(BaseModel):
    report_version: int
    created_at: datetime
    received_at: datetime
    actor_id: UUID
    channel: str
    synthetic: bool
    payload: Payload


class Summary(BaseModel):
    id: UUID
    report_id: UUID
    report_version: int
    case_version: int
    created_at: datetime
    received_at: datetime
    delivery_status: str
    team_acceptance_status: str
    rescue_progress: str
    synthetic: bool
    categories: list[str]


class HistoryEvent(BaseModel):
    id: UUID
    actor_id: UUID
    occurred_at: datetime
    kind: str
    report_version: int | None
    case_version: int
    reason: str | None


class Detail(Summary):
    original: Revision
    current: Revision
    history: list[HistoryEvent]
    verified_needs: list[str]


class Directory(BaseModel):
    items: list[Summary]
    total: int
    page: int
    page_size: int
    synthetic_intake_enabled: bool


def scoped_cases(principal_id: UUID):
    # One deterministic source per case: earliest received report, then report ID.
    # This slice creates one report per case; no duplicate merge is implied.
    report = aliased(SourceReport)
    revision = aliased(SourceReportRevision)
    source_id = (select(report.id).join(revision, revision.report_id == report.id)
                 .where(report.incident_id == Incident.id, revision.report_version == 1)
                 .order_by(revision.received_at, report.id).limit(1).correlate(Incident).scalar_subquery())
    latest_version = (select(func.max(revision.report_version))
                      .where(revision.report_id == SourceReport.id)
                      .correlate(SourceReport).scalar_subquery())
    return (select(Incident, SourceReport, SourceReportRevision)
            .select_from(Incident)
            .join_from(Incident, SourceReport, SourceReport.id == source_id)
            .join_from(SourceReport, SourceReportRevision, (SourceReportRevision.report_id == SourceReport.id) &
                  (SourceReportRevision.report_version == latest_version))
            .where(select(CoordinatorScope.scope_id).where(
                CoordinatorScope.user_id == principal_id,
                CoordinatorScope.scope_id == Incident.scope_id).exists()))


def needs(db: Session, revision_id: UUID, confirmation: str) -> list[str]:
    return list(db.scalars(select(NeedSnapshot.category).where(
        NeedSnapshot.revision_id == revision_id, NeedSnapshot.confirmation == confirmation
    ).order_by(NeedSnapshot.category)))


def summary(db: Session, incident: Incident, report: SourceReport, revision: SourceReportRevision) -> Summary:
    return Summary(id=incident.id, report_id=report.id, report_version=revision.report_version,
                   case_version=incident.case_version, created_at=revision.created_at,
                   received_at=revision.received_at, delivery_status=incident.delivery_status,
                   team_acceptance_status=incident.team_acceptance_status,
                   rescue_progress=incident.rescue_progress_status, synthetic=revision.is_synthetic,
                   categories=needs(db, revision.id, 'reporter_confirmed'))


def revision_output(db: Session, revision: SourceReportRevision) -> Revision:
    return Revision(report_version=revision.report_version, created_at=revision.created_at,
                    received_at=revision.received_at, actor_id=revision.actor_id,
                    channel=revision.channel, synthetic=revision.is_synthetic,
                    payload=Payload(description=revision.distress_description,
                        categories=needs(db, revision.id, 'reporter_confirmed'),
                        people_count=revision.people_count,
                        location=Location(latitude=revision.latitude, longitude=revision.longitude,
                                          confirmed=True, label=revision.location_label),
                        household_label=revision.household_label, contact=revision.contact))


@router.get('/incidents', response_model=Directory)
def list_incidents(request: Request, response: Response, search: str = Query('', max_length=200),
                   category: str = Query('', max_length=64), status: str = Query('', max_length=32),
                   page: int = Query(1, ge=1), page_size: int = Query(25, ge=1, le=100),
                   principal: Principal = Depends(require_permission(Permission.INCIDENT_READ))):
    with Session(engine(request)) as db:
        check_live(db, principal, Permission.INCIDENT_READ)
        query = scoped_cases(principal.id)
        if search.strip():
            term = search.strip().lower().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
            pattern = '%' + term + '%'
            query = query.where(or_(func.lower(cast(Incident.id, String)).like(pattern, escape='\\'),
                                    func.lower(cast(SourceReport.id, String)).like(pattern, escape='\\')))
        if category:
            query = query.where(select(NeedSnapshot.id).where(
                NeedSnapshot.revision_id == SourceReportRevision.id,
                NeedSnapshot.confirmation == 'reporter_confirmed', NeedSnapshot.category == category).exists())
        if status:
            query = query.where(or_(Incident.delivery_status == status,
                                    Incident.team_acceptance_status == status,
                                    Incident.rescue_progress_status == status))
        total = db.execute(select(func.count()).select_from(query.order_by(None).subquery())).scalar_one()
        rows = db.execute(query.order_by(SourceReportRevision.received_at.desc(), Incident.id.desc())
                          .offset((page - 1) * page_size).limit(page_size)).all()
        items = [summary(db, *row) for row in rows]
        response.headers['Cache-Control'] = 'no-store'
        return Directory(items=items, total=total, page=page, page_size=page_size,
                         synthetic_intake_enabled=settings(request).enable_synthetic_sos)


@router.get('/incidents/{incident_id}', response_model=Detail)
def incident_detail(incident_id: UUID, request: Request, response: Response,
                    principal: Principal = Depends(require_permission(Permission.INCIDENT_READ))):
    with Session(engine(request)) as db:
        check_live(db, principal, Permission.INCIDENT_READ)
        row = db.execute(scoped_cases(principal.id).where(Incident.id == incident_id)).first()
        if row is None:
            raise denied()
        incident, report, current = row
        original = db.scalar(select(SourceReportRevision).where(
            SourceReportRevision.report_id == report.id, SourceReportRevision.report_version == 1))
        if original is None:
            raise denied()
        events = db.scalars(select(CaseEvent).where(CaseEvent.incident_id == incident.id)
                            .order_by(CaseEvent.occurred_at, CaseEvent.id)).all()
        history = [HistoryEvent(id=e.id, actor_id=e.actor_id, occurred_at=e.occurred_at,
                                kind=e.event_type, report_version=e.report_version,
                                case_version=e.case_version, reason=e.reason) for e in events]
        response.headers['Cache-Control'] = 'no-store'
        return Detail(**summary(db, incident, report, current).model_dump(),
                      original=revision_output(db, original), current=revision_output(db, current),
                      history=history, verified_needs=needs(db, current.id, 'coordinator_verified'))
