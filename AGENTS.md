# Workspace Rules — FUNOON AI

## Auto-Push Verified Changes to GitHub
- After completing and verifying code changes (e.g., `npx tsc --noEmit` passes) in any task, automatically stage only the relevant modified/created source files, commit with a concise descriptive message, and run `git push` to GitHub without asking for confirmation first.
- Never stage or commit secrets (`.env*`), temporary staging/cache directories (`__pycache__/`, `hf_staging/`, `.next/`), or unrelated untracked files.
- Skip committing/pushing during read-only planning turns (`/plan`) or when no repository source files were modified.
