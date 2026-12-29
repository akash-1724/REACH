# case-associations Specification

## Purpose

Allow coordinators to group reports about a shared incident while preserving the identity and evidence needed to separate them again.

## Requirements

### Requirement: Manual duplicate comparison
Coordinators SHALL be able to select two different permitted cases in one scope, submit a possible duplicate pair for review and compare complete authorised source texts, locations, times, household identifiers and conflicting details without a model.

#### Scenario: Similar descriptions in different households
- **WHEN** two reports look alike but household information differs
- **THEN** both remain separate unless a coordinator explicitly confirms shared incident identity with supporting evidence; keeping them separate records the reason and closes that candidate.

#### Scenario: Repeated transmission
- **WHEN** an accepted message is replayed or multiple copies identify one source report
- **THEN** the service preserves receipt semantics and counts one observation for that source, distinguishes its revisions, and keeps independently originated reports distinguishable even after linking.

### Requirement: Reversible shared case
The service SHALL require explicit confirmation, evidence, reason, current versions and authority over all affected cases for association or reversal. Both actions SHALL be atomic and attributable, preserving original case and report IDs, source timestamps, household conflicts, receipts, decisions and previous associations.

#### Scenario: Associate and inspect
- **WHEN** the coordinator approves a shared case after previewing affected members
- **THEN** one shared entry appears in the operational queue; each original ID still leads to its authorised evidence, own correction path and association history.
- **AND** no verified value or urgency is silently transferred between households.
- **AND** incident summaries, priority queues, overdue alerts and downstream resource demand count the shared case once rather than adding every linked report's needs or people together.

#### Scenario: Reverse a link
- **WHEN** an authorised coordinator confirms reversal of a current link with a reason
- **THEN** distinct membership and queue entries are restored, evidence added since linking remains traceable to its sources and previously shared decisions requiring reassessment are flagged.
- **AND** each original case and report identity, receipt, source revision and attributable decision history remains addressable after reversal; resource demand is recalculated rather than copied from the former group.

#### Scenario: Unsafe or competing link
- **WHEN** a link is self-referential, cyclic, cross-scope, inaccessible, already superseded or based on stale versions
- **THEN** no partial change occurs, restricted identities remain concealed and the service requires fresh review where permitted.
- **AND** exact authorised retries of a committed action produce no second link, reversal or history entry.
