# ECC-Auswahl (vendored)

Quelle: https://github.com/affaan-m/ECC, Version 2.2.3, Commit `4adeee6`. Lizenz: MIT (`ECC-LICENSE`).

Statt des ganzen Plugins (`ecc@ecc`: 72 Agents, 328 Skills) liegt hier nur eine Auswahl für diesen Stack
(TypeScript, React, Fastify, SQLite, Vite, Playwright). Das spart Kontext-Tokens. Deshalb ist `ecc@ecc`
und Max' lokale Variante `ecc@ecc-kore` (schlanke Kopie für das Python-Projekt KORE, sonst identisch mit 2.2.3)
in `.claude/settings.json` für dieses Projekt ausgeschaltet, sonst gäbe es Dubletten und unpassende Python-Skills.

- Agents (`.claude/agents/`): planner, architect, tdd-guide, typescript-reviewer, react-reviewer, security-reviewer,
  database-reviewer, e2e-runner, build-error-resolver, silent-failure-hunter, performance-optimizer, code-simplifier
- Skills (`.claude/skills/`): typescript-patterns, react-patterns, react-performance, react-testing,
  backend-patterns, api-design, e2e-testing, verification-loop, security-review, database-migrations,
  vite-patterns, i18n-sync, error-handling, frontend-a11y, search-first
- Rules (`.claude/rules/ecc/`): common (coding-style, security, testing, git-workflow, immer geladen),
  typescript/react/web (nur bei passenden Dateien geladen, über `paths:`)
- Hooks: keine ECC-Hooks (brauchen das ECC-Skript-Paket; CI deckt Lint/Typen/Tests ab).

Aktualisieren: ECC klonen, dieselben Dateien neu kopieren, Version/Commit hier anpassen.
