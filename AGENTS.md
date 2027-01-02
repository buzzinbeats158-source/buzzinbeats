# graphify
- **graphify** (`~/.Codex/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
When the user types `/graphify`, invoke the Skill tool with `skill: "graphify"` before doing anything else.

# Frontend design and usability

- Automatically use `$ui-ux-pro-max` for frontend design, component selection, interaction patterns, responsive layouts, and design system decisions. Follow the project's existing visual language and stack.
- Automatically use `$impeccable` for usability reviews, accessibility, visual hierarchy, UX copy, and interface polish. Use both skills when designing and reviewing a new interface.
- For review-only requests, report findings without editing the interface. For UI changes, use Playwright MCP against a local preview when available to verify affected flows, keyboard navigation, and mobile and desktop layouts.

# BuzzinBeats release rules

- Start by reporting branch, HEAD and status. Inspect worktrees, preserve unfinished files privately and fetch origin. Announce switches first. Never discard edits, force push or replace newer features with older versions.
- Local Codex uses git merge --ff-only origin/staging on clean staging. For dirty or divergent checkouts use a separate worktree from origin/staging and reconcile explicitly. Use temporary branches for risky work. Preview localhost, test, commit approved files and push approved work directly to staging after fetching again. Integrate any concurrent changes and retest first.
- Cloud Codex must record the fetched staging SHA and branch from it. Test and push a temporary branch, open a PR into staging and verify a Vercel Preview with isolated staging services. Give the working URL for mobile review. Keep revisions on that PR and update previews. Wait for explicit approval. Compare with freshly fetched staging, reconcile and retest. Renew preview approval for changed implementations. Merge only approved work, verify staging and then remove the temporary branch.
- Verify Vercel Ready status, staging alias and deployed SHA after every staging push or merge. Keep localhost and staging on shared staging Supabase, staging R2 and Razorpay test mode. Check preview configuration before use. Obtain approval before database migrations.
- Release only through verified staging to main with explicit production release approval. Never push to main or deploy production during development.
- Report starting branch and SHA, working branch, modified files, tests, final SHA, push, PR, preview URL, merge and deployment status.
- Recovery: verify a private git bundle with git bundle verify, clone it to a fresh directory, restore the recorded base, apply the matching binary patch with git apply and extract the inspected untracked archive there. Keep the original checkout until verified. Restore published fixes through reviewed forward commits.
