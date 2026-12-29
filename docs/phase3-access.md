# Phase 3 action access

All Phase 3 actions require an active authenticated disaster coordinator,
`incident:read`, the corresponding action grant below, and current membership
of the affected record scope. Grants are assigned to the coordinator role;
account administration alone does not grant incident access.

Workspace navigation and deep links require `incident:read` plus at least
one action on that page: verify or associate for Verification; policy,
priority change or alert management for Priority & Alerts. Each action
still requires its own grant. Directory access alone opens neither workspace.

| Action | Grant | Record requirement |
|---|---|---|
| Inspect verification, priority, alerts | `incident:read` | Current coordinator scope |
| Confirm/correct/defer/request clarification | `incident:verify` | Current scope, source and decision versions |
| Compare/associate/reverse | `incident:associate` | Both current cases in one scope, both versions |
| Configure scoped priority policy | `incident:priority-policy` | Current policy scope and version |
| Change urgency, override or withdraw | `incident:priority-change` | Current scope, queue and case versions |
| Acknowledge/escalate/follow up | `incident:alert-manage` | Current scope and alert cycle |

Service reads must scope **before** counting, filtering and paging. Writes
must recheck the live account, grant and each record in the transaction; a
hidden or out-of-scope record must be indistinguishable from a missing one.
Expired sessions return 401. A signed-in user lacking a grant returns 403.
Read-only incident access never grants an action. These grants do not change
synthetic intake permissions or authorise a broader deployment.
