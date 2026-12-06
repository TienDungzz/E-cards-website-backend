# Project workflow

- Use the layered structure documented in docs/backend/README.md: routes, controllers, validation, services, repositories, gateways and middlewares.
- Application code in src/ uses strict TypeScript and ESM .js import specifiers. Keep typecheck enabled; do not introduce any or compiler suppressions to bypass errors. Runtime input validation remains required. Tooling and test harnesses may stay .mjs; tests exercise built dist/ artifacts.
- Before reporting a code, configuration or documentation change as complete, run `npm run check:config` and `npm run check` from the repository root. In PowerShell use `npm.cmd` if npm.ps1 is blocked.
- If a required check fails, fix it and rerun the affected checks before completion. Report any check that could not run; do not report it as passed.
- For changes affecting authentication, database transactions, email delivery or queue/worker behavior, also run the isolated Docker integration suite described in docs/backend/docker.md. Do not run integration tests against user or production data.
- After the checks pass, repeat them only if subsequent changes or unresolved failures warrant it. Include the check results in the final report.

- Keep shared architecture, documentation and development-tooling work on a separate chore branch based on main. Merge that branch into main, then merge main into the active phase branch; keep phase functionality on its phase branch.
