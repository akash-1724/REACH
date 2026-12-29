from datetime import datetime, timezone
from uuid import UUID, uuid4, uuid5, NAMESPACE_URL

from fastapi import APIRouter, Depends, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from reach_api.coordination import bump_scope, lock_scope
from reach_api.http.auth import (
    engine, lock_request_session, recheck_request_session, require_origin, require_permission, require_principal, settings,
)
from reach_api.http.errors import ApiProblem, error
from reach_api.identity.permissions import Permission, Principal, permissions_for_role
from reach_api.identity.roles import Role
from reach_api.persistence.models import (Account, CaseEvent, CoordinatorScope, Household, HouseholdMember,
    Incident, IntakeMessage, NeedSnapshot, SourceReport, SourceReportRevision)
from reach_api.sos_schema import SOSMessageV1, SOSMessageV2, SOSMetadata, SyntheticSOSMessage

_BODY_FIELDS = {
    ('schema_version',), ('message_id',), ('report_id',), ('household_id',), ('report_version',),
    ('expected_case_version',), ('created_at',), ('payload',), ('payload', 'description'),
    ('payload', 'categories'), ('payload', 'people_count'), ('payload', 'household_label'),
    ('payload', 'contact'), ('payload', 'location'),
    *(('payload', 'location', key) for key in ('latitude', 'longitude', 'confirmed', 'label')),
    ('correction_reason',), ('payload', 'metadata'),
    *(('payload', 'metadata', key) for key in SOSMetadata.model_fields),
}


class SOSRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def handle(request: Request):
            try:
                return await handler(request)
            except RequestValidationError as exc:
                if request.method != 'POST':
                    raise
                fields = set()
                for entry in exc.errors():
                    location = tuple(entry.get('loc', ()))
                    if location[:1] != ('body',):
                        continue
                    path = location[1:]
                    if entry.get('type') == 'union_tag_not_found':
                        fields.add(('schema_version',))
                    if path[:1] in (('1',), ('2',)):
                        path = path[1:]
                    for field in _BODY_FIELDS:
                        if path[:len(field)] == field:
                            fields.add(field)
                # Never include submitted input, unrecognized names, or validator messages.
                leaf_fields = [field for field in fields if not any(
                    other != field and other[:len(field)] == field for other in fields)]
                message = 'Check the SOS request.'
                if leaf_fields:
                    message += ' Invalid fields: ' + ', '.join(sorted('.'.join(field) for field in leaf_fields)) + '.'
                return error(request, 422, 'invalid_request', message)

        return handle


router = APIRouter(route_class=SOSRoute)


def denied():
    return ApiProblem(404, 'not_found', 'The requested record was not found.')


def check_live(db, principal, permission, *, lock=True):
    account = db.get(Account, principal.id, with_for_update=lock)
    if account is None or not account.active:
        raise ApiProblem(403, 'forbidden', 'You do not have permission for this action.')
    try:
        grants = permissions_for_role(Role(account.role))
    except ValueError:
        grants = frozenset()
    if permission not in grants:
        raise ApiProblem(403, 'forbidden', 'You do not have permission for this action.')
    return grants


def receipt(message):
    return {'message_id': message.id, 'report_id': message.report_id, 'report_version': message.report_version,
            'case_id': message.case_id, 'case_version': message.accepted_case_version,
            'received_at': message.received_at.astimezone(timezone.utc)}


def report_access(db, report, actor, synthetic, *, lock=True):
    if synthetic:
        query = select(CoordinatorScope.scope_id).join(
            Household, Household.scope_id == CoordinatorScope.scope_id).join(
            Incident, Incident.scope_id == CoordinatorScope.scope_id).where(
                Household.id == report.household_id, Incident.id == report.incident_id,
                CoordinatorScope.user_id == actor)
        if lock:
            query = query.with_for_update(read=True, of=CoordinatorScope)
        return report.reporter_id == actor and db.scalar(query) is not None
    return report.reporter_id == actor and db.get(HouseholdMember, (report.household_id, actor)) is not None


def creation_scopes(db, actor, *, lock=False):
    query = select(CoordinatorScope.scope_id).where(CoordinatorScope.user_id == actor).limit(2)
    if lock:
        query = query.with_for_update(read=True)
    return db.scalars(query).all()


def submit(request, principal, payload, synthetic):
    config = settings(request)
    permission = Permission.SOS_SYNTHETIC if synthetic else Permission.SOS_SUBMIT
    if synthetic and not config.enable_synthetic_sos:
        raise denied()
    is_v2 = isinstance(payload, SOSMessageV2)
    # Canonical UTC timestamps make equivalent offsets replay identically.
    normalized = payload.model_dump(mode='json')
    normalized['created_at'] = payload.created_at.astimezone(timezone.utc).isoformat()
    normalized['payload']['categories'] = sorted(payload.payload.categories)
    result = None
    conflict = False
    with Session(engine(request)) as db, db.begin():
        live_session = lock_request_session(db, request, principal)
        grants = check_live(db, principal, permission)
        if synthetic:
            if Permission.INCIDENT_READ not in grants:
                raise ApiProblem(403, 'forbidden', 'You do not have permission for this action.')
        # Serialize both message and report identity, in a fixed ordering, even before rows exist.
        for key in sorted(('message:' + str(payload.message_id), 'report:' + str(payload.report_id))):
            db.execute(text('SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))'), {'key': key})
        recheck_request_session(request, live_session)
        report = db.get(SourceReport, payload.report_id)
        if report is not None and not report_access(db, report, principal.id, synthetic):
            raise denied()
        message = db.get(IntakeMessage, payload.message_id)
        if message is not None:
            existing_report = db.get(SourceReport, message.report_id)
            revision = db.scalar(select(SourceReportRevision).where(
                SourceReportRevision.report_id == message.report_id,
                SourceReportRevision.report_version == message.report_version))
            if existing_report is None or revision is None or revision.is_synthetic != synthetic or not report_access(db, existing_report, principal.id, synthetic):
                raise denied()
            if message.actor_id == principal.id and message.normalized_envelope == normalized:
                recheck_request_session(request, live_session)
                return receipt(message), False
            conflict = True
            report = existing_report
        elif db.scalar(select(CaseEvent.id).where(
                CaseEvent.event_type == 'conflict',
                CaseEvent.conflict_evidence['message_id'].astext == str(payload.message_id)
        ).limit(1)) is not None:
            # The message lock serializes this lookup with the first rejection.
            # Accepted receipts above take precedence over later identity conflicts.
            raise ApiProblem(409, 'conflict', 'The report version conflicts with current information.')
        if report is not None:
            scope_id = db.scalar(select(Incident.scope_id).where(Incident.id == report.incident_id))
            if scope_id is None or not lock_scope(db, scope_id):
                raise ApiProblem(503, 'service_unavailable', 'The service is temporarily unavailable.')
            incident = db.get(Incident, report.incident_id, with_for_update=True)
            recheck_request_session(request, live_session)
            latest = db.scalar(select(SourceReportRevision).where(SourceReportRevision.report_id == report.id)
                               .order_by(SourceReportRevision.report_version.desc()).limit(1))
            if incident is None or latest is None:
                raise ApiProblem(503, 'service_unavailable', 'The service is temporarily unavailable.')
            if latest.is_synthetic != synthetic:
                raise denied()
            if not conflict and latest.reported_metadata is not None and not is_v2:
                raise ApiProblem(409, 'conflict', 'This report requires a version 2 correction.')
            if payload.household_id is not None and payload.household_id != report.household_id:
                raise denied()
            if not conflict and (payload.report_version != latest.report_version + 1 or
                                 payload.expected_case_version != incident.case_version):
                conflict = True
            if conflict:
                event_id = uuid5(NAMESPACE_URL, f'reach-conflict:{principal.id}:{payload.message_id}:{incident.id}')
                evidence = None
                # A reused message ID can resolve to another report. Keep that
                # conflict generic rather than attaching the attempted payload.
                if synthetic and payload.report_id == report.id:
                    evidence = {
                        'message_id': str(payload.message_id),
                        'expected_case_version': payload.expected_case_version,
                        'people_count': payload.payload.people_count,
                        'categories': normalized['payload']['categories'],
                    }
                db.execute(insert(CaseEvent).values(id=event_id, incident_id=incident.id, actor_id=principal.id,
                    event_type='conflict', reason='version_or_identity_conflict', report_version=payload.report_version,
                    case_version=incident.case_version, occurred_at=datetime.now(timezone.utc), conflict_evidence=evidence
                    ).on_conflict_do_nothing(index_elements=['id']))
            else:
                incident.case_version += 1
        else:
            if conflict or payload.report_version != 1 or payload.expected_case_version is not None:
                raise ApiProblem(409, 'conflict', 'The report version conflicts with current information.')
            if synthetic:
                if payload.household_id is not None:
                    raise denied()
                scopes = creation_scopes(db, principal.id, lock=True)
                if len(scopes) != 1:
                    raise denied()
                scope_id = scopes[0]
                if not lock_scope(db, scope_id):
                    raise denied()
                recheck_request_session(request, live_session)
                household = Household(id=uuid4(), scope_id=scopes[0], label=payload.payload.household_label)
                db.add(household)
                db.flush()
            else:
                if payload.household_id is None or db.get(HouseholdMember, (payload.household_id, principal.id)) is None:
                    raise denied()
                household = db.get(Household, payload.household_id)
                if household is None:
                    raise denied()
                scope_id = household.scope_id
                if not lock_scope(db, scope_id):
                    raise denied()
                recheck_request_session(request, live_session)
            incident = Incident(id=uuid4(), scope_id=household.scope_id, case_version=1)
            db.add(incident)
            db.flush()
            report = SourceReport(id=payload.report_id, household_id=household.id, incident_id=incident.id, reporter_id=principal.id)
            db.add(report)
            db.flush()
        if not conflict:
            now = datetime.now(timezone.utc)
            p = payload.payload
            revision = SourceReportRevision(id=uuid4(), report_id=report.id, report_version=payload.report_version,
                actor_id=principal.id, channel='synthetic' if synthetic else 'reporter', is_synthetic=synthetic,
                created_at=payload.created_at.astimezone(timezone.utc), received_at=now,
                distress_description=p.description, latitude=p.location.latitude, longitude=p.location.longitude,
                location_label=p.location.label, household_label=p.household_label, contact=p.contact,
                people_count=p.people_count, reported_metadata=normalized['payload']['metadata'] if is_v2 else None)
            db.add(revision)
            db.flush()
            db.add_all([NeedSnapshot(id=uuid4(), revision_id=revision.id, category=c, confirmation='reporter_confirmed') for c in p.categories])
            message = IntakeMessage(id=payload.message_id, report_id=report.id, report_version=payload.report_version,
                actor_id=principal.id, normalized_envelope=normalized, case_id=incident.id,
                accepted_case_version=incident.case_version, received_at=now)
            db.add(message)
            db.add(CaseEvent(id=uuid4(), incident_id=incident.id, actor_id=principal.id,
                              event_type='report_received' if payload.report_version == 1 else 'report_corrected',
                              reason=payload.correction_reason if is_v2 else None,
                               case_version=incident.case_version, report_version=payload.report_version, occurred_at=now))
            bump_scope(db, scope_id)
            db.flush()
            result = receipt(message)
        recheck_request_session(request, live_session)
    if conflict:
        raise ApiProblem(409, 'conflict', 'The report version conflicts with current information.')
    return result, True


@router.post('/sos/messages', dependencies=[Depends(require_origin)])
def post_message(payload: SOSMessageV1, request: Request, response: Response,
                 principal: Principal = Depends(require_permission(Permission.SOS_SUBMIT))):
    data, created = submit(request, principal, payload, False)
    response.status_code = 201 if created else 200
    response.headers['Cache-Control'] = 'no-store'
    return data


def require_synthetic_intake(request: Request) -> None:
    if not settings(request).enable_synthetic_sos:
        raise denied()


@router.post('/sos/synthetic/messages', dependencies=[Depends(require_synthetic_intake), Depends(require_origin)])
def post_synthetic(payload: SyntheticSOSMessage, request: Request, response: Response,
                   principal: Principal = Depends(require_permission(Permission.SOS_SYNTHETIC))):
    data, created = submit(request, principal, payload, True)
    response.status_code = 201 if created else 200
    response.headers['Cache-Control'] = 'no-store'
    return data


@router.get('/sos/messages/{message_id}/receipt')
def get_receipt(message_id: UUID, request: Request, response: Response,
                 principal: Principal = Depends(require_principal)):
    with Session(engine(request)) as db, db.begin():
        live_session = lock_request_session(db, request, principal)
        account = db.get(Account, principal.id)
        try:
            grants = permissions_for_role(Role(account.role)) if account is not None and account.active else frozenset()
        except ValueError:
            grants = frozenset()
        if not ({Permission.SOS_SUBMIT, Permission.SOS_SYNTHETIC} & grants):
            raise ApiProblem(403, 'forbidden', 'You do not have permission for this action.')
        message = db.get(IntakeMessage, message_id)
        if message is None:
            raise denied()
        report = db.get(SourceReport, message.report_id)
        revision = db.scalar(select(SourceReportRevision).where(
            SourceReportRevision.report_id == message.report_id,
            SourceReportRevision.report_version == message.report_version))
        if report is None or revision is None:
            raise denied()
        permission = Permission.SOS_SYNTHETIC if revision.is_synthetic else Permission.SOS_SUBMIT
        check_live(db, principal, permission)
        if revision.is_synthetic and not settings(request).enable_synthetic_sos:
            raise denied()
        if not report_access(db, report, principal.id, revision.is_synthetic):
            raise denied()
        recheck_request_session(request, live_session)
        response.headers['Cache-Control'] = 'no-store'
        return receipt(message)
