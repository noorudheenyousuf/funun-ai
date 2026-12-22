# Workspace Rules — FUNOON AI

## Auto-Push Verified Changes to GitHub
- After completing and verifying code changes (e.g., `npx tsc --noEmit` passes) in any task, automatically stage only the relevant modified/created source files, commit with a concise descriptive message, and run `git push` to GitHub without asking for confirmation first.
- Never stage or commit secrets (`.env*`), temporary staging/cache directories (`__pycache__/`, `hf_staging/`, `.next/`), or unrelated untracked files.
- Skip committing/pushing during read-only planning turns (`/plan`) or when no repository source files were modified.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
