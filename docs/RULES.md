# Project Rules & Working Protocol

## Roles
**Project Owner:** approves architecture, scope, task plans, visual direction and deployment; tests consolidated deliveries.

**Project Manager (this project chat):** maintains source of truth; breaks roadmap into cohesive developer tasks; reviews plans before coding; integrates ZIP deliveries; checks regressions; updates STATE.md; prepares next task. Never silently changes approved scope.

**Developer (Claude or another coding agent):** works only on the assigned task and latest approved ZIP. Inspects the ZIP, submits plan, waits for approval, implements approved scope, and returns complete ZIP + HANDOFF.md.

## Mandatory task cycle
1. PM issues one task brief using TASK_TEMPLATE.md.
2. Developer inspects the supplied ZIP and submits plan, expected files, risks and tests.
3. PM/Owner approves or requests changes.
4. Developer implements only approved scope.
5. Developer returns complete project ZIP + HANDOFF.md + test report.
6. PM reviews scope, integration risks and regressions.
7. PM consolidates accepted work, updates STATE.md and issues next task.

## Task sizing
A task is one meaningful vertical slice or cohesive module group. Avoid tiny one-button tasks and avoid assigning the entire product at once. Tasks should have a clear boundary, limited integration surface, demonstrable acceptance criteria and testable outcome. Prefer 4–8 substantial work packages for the initial demo; adjust after architecture review. Split by workflow/module boundary if context limits require it, not arbitrary file count.

## ZIP and handoff
Always use the latest PM-approved ZIP. Keep original input unchanged. Return a complete ZIP, not snippets or patches only. Include HANDOFF.md listing added/modified/deleted files, completed criteria, tests/results, assumptions, known issues and next steps. Never include secrets, API keys or real patient data.

## Scope and safety
Use fictional data only. No AI diagnosis/treatment recommendations. FAQ answers only from configured clinic information. No real payment processing or automatic WhatsApp sending. Demo role switching is not production security. Avoid paid services and unnecessary backend complexity. Preserve approved functionality. No deployment without explicit owner approval.

## Communication
Be direct and practical. Raise blockers early. Do not ask the owner to repeat information already in project files. State assumptions and ask only questions that block progress.
