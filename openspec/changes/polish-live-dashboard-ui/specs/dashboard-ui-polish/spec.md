# Dashboard UI Polish Delta

## Purpose

Keep all live, API-backed REACH dashboard screens visually unified, high-contrast, responsive, and accessible across desktop and narrow mobile viewports without altering operational behavior, routes, or authorization.

## ADDED Requirements

### Requirement: Unified light and dark disaster-operations theming
Every live dashboard screen—sign-in, checking/unavailable retry, authenticated overview, profile, user management, incident directory, incident detail, and synthetic SOS intake—SHALL share one consistent light and dark REACH teal/slate visual palette with readable foreground contrast and visible focus indicators.

#### Scenario: Sign-in and authenticated screens share the same palette
- **WHEN** a user moves from the sign-in screen into the authenticated overview, profile, user management, and incident views
- **THEN** primary actions, focus rings, borders, cards, and alerts consistently use the REACH teal/slate light or dark theme tokens rather than mismatched starter colors.

#### Scenario: Dark mode preserves readability
- **WHEN** the dark theme class is active on any live dashboard screen
- **THEN** body text, secondary metadata, borders, form controls, status badges, and focus rings maintain clear contrast against their surfaces.

### Requirement: Responsive navigation shell with persistent account access
The authenticated dashboard shell SHALL present permission-gated navigation in a persistent sidebar on wide viewports and a reachable, keyboard-accessible navigation drawer or collapsible region on narrow viewports. It SHALL visually mark the active route, display the signed-in account context in a top bar, and keep the Sign out action directly accessible without requiring nested menu expansion.

#### Scenario: Desktop navigation highlights current route
- **WHEN** an authorized user views `/dashboard/users` or `/dashboard/incidents` on a desktop viewport
- **THEN** the corresponding navigation link is visibly marked active and the top bar displays account context alongside a directly clickable Sign out button.

#### Scenario: Narrow mobile navigation remains usable without overflow
- **WHEN** an authorized user views an authenticated screen on a narrow mobile viewport
- **THEN** navigation links remain reachable by keyboard and pointer without horizontal page overflow, and Sign out remains directly accessible.

#### Scenario: Service unavailable and checking states remain fail-closed
- **WHEN** the session check is pending or fails due to an unreachable service
- **THEN** the screen displays styled status or error feedback with a clear retry action and no protected navigation or content.

### Requirement: Non-color-only status, role, and operational indicators
The live dashboard SHALL never rely on color alone to communicate account status, roles, synthetic provenance, or multi-axis incident states (`delivery`, `team acceptance`, `rescue progress`). Each indicator SHALL pair a distinct visual treatment with explicit text and, where helpful, a subtle icon or symbol.

#### Scenario: Multi-axis incident states remain distinct
- **WHEN** an incident appears in the directory or detail view
- **THEN** delivery status, team acceptance status, rescue progress, and synthetic provenance are each shown as clearly labeled, visually distinct indicators whose meaning remains clear in monochrome.

#### Scenario: Account status and role indicators remain readable
- **WHEN** an administrator inspects the user directory or user detail view
- **THEN** active and inactive statuses and roles are displayed with explicit text labels alongside visual differentiation.

### Requirement: Accessible, responsive live workflows without layout defects
Profile, user management, incident directory, incident detail, and synthetic SOS screens SHALL present clearly grouped sections, legible form controls, responsive tables or scrollable containers, non-clipped dialogs, clear loading/empty/error/success/conflict states, and consistent pagination controls with no horizontal page overflow or clipped content across desktop, tablet, and narrow mobile viewports.

#### Scenario: User directory and confirmation dialogs stay usable
- **WHEN** an administrator filters, sorts, pages through users, opens a user detail view, or triggers a role, status, or password-reset dialog
- **THEN** controls are consistently styled, tables scroll horizontally within their own container on narrow viewports rather than overflowing the page, dialogs remain unclipped with focus restoration on close, and pending/error/conflict/success messages are clearly announced.

#### Scenario: Incident detail distinguishes revisions and history
- **WHEN** an authorized user opens an incident detail view
- **THEN** original and current report revisions, distinct created and received timestamps, reporter-confirmed needs versus coordinator-verified needs, and the append-only event history timeline (including conflict reasons) are visually separated and readable without clipping.

#### Scenario: Synthetic SOS form and receipt are clear and uncluttered
- **WHEN** an authorized coordinator opens the synthetic SOS intake form, triggers validation or a retryable failure, and receives confirmation
- **THEN** the distress description, assistance categories, people count, coordinates, and location confirmation controls are cleanly aligned with clear inline errors and a distinct receipt confirmation panel that preserves the retry action on unconfirmed submissions.

### Requirement: Presentation-only non-regression
The UI polish SHALL preserve all existing routes, URLs, API requests, form validation rules, role-based visibility, accessible roles and labels, and exact status/error semantics so existing automated checks pass without weakening assertions.

#### Scenario: Existing functional and accessibility contracts remain intact
- **WHEN** the existing unit, integration, and browser test suites run against the polished live UI
- **THEN** all authentication, profile, user management, scoped incident directory/detail, and synthetic SOS flows behave identically and pass without changing backend code or weakening test assertions.
