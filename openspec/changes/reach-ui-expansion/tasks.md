# Tasks

## 1. Publish the roadmap for contributors

- [ ] 1.0 Include the light-theme guidance and relevant design skills in the contributor roadmap. Verify it includes a reusable checklist for skill selection, accessible contrast, responsive screenshots and dark-theme review, and check Phase 2 against it.

- [ ] 1.1 Publish the roadmap from `design.md` in `docs/REACH_UI_ROADMAP.md` and link it from the README. Verify the link resolves, the document covers phases 1–12 in order, and all 17 pages and five additional role interfaces have an owner and dependency.
- [ ] 1.2 Add an evidence table to the roadmap with change IDs, SRS coverage, verification references, outstanding findings and deferred work. Check current progress against `openspec list --json` and archived changes; distinguish proposed work, verified implementation and archival. Confirm the three Phase 1 findings are assigned to Phase 2.

## 2. Check planning boundaries

- [ ] 2.1 Document how to update a phase after independent verification, including later integration of dependent controls. Check cross-references against the Phase 2 proposal and existing Android and authentication checklists, run `openspec validate reach-ui-expansion --strict`, and confirm this change's diff contains documentation only.

## Workflow follow-up

- Review each implementation proposal independently. Use `expand-sos-and-incident-management` for the Phase 2 implementation.
