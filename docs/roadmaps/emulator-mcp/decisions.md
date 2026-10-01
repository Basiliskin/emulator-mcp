# Decisions — emulator-mcp (append-only, binding)
- 2026-10-01 | horizon 1 | Plan as business-shaped with ONE bounded context (Device Automation) and four layers; keep the domain layer thin — because the work is mostly machinery and heavy DDD would be ceremony
- 2026-10-01 | horizon 1 | Layer direction (domain <- application <- infrastructure <- interface) is enforced by an ESLint import-boundary rule, never by convention — because unenforced layering erodes unnoticed
- 2026-10-01 | horizon 1 | Every external program runs only through the Command Runner: argument array, no shell, mandatory timeout; it is an infrastructure mechanism, not a domain port — because agent input reaches command lines
- 2026-10-01 | horizon 1 | The Tool Result envelope and error-to-envelope mapping live in the application layer; the domain holds only ErrorCode and DomainError — because the envelope is a use-case return shape, not a domain concept
- 2026-10-01 | horizon 1 | An error code is added to ErrorCode only by the tool that first emits it (names from spec section 25) — because unused codes are untested guesswork
- 2026-10-01 | horizon 1 | Device.name is the stable identity across boot (Android: AVD name); Android id = adb serial when running, AVD name when shut down — because agents must match a device before and after boot
- 2026-10-01 | horizon 1 | Ports are split by capability and created only by the phase that consumes them; no fat driver interface whose iOS half throws — because interface segregation and YAGNI
- 2026-10-01 | horizon 1 | Tooling: ESM, strict TypeScript, Vitest, ESLint flat config, package/bin emulator-mcp, src/{domain,application,infrastructure,interface}; logs to stderr only — because stdout carries the MCP protocol
- 2026-10-01 | horizon 1 | Automated gates use a faked Command Runner and need no emulator; each horizon also does a manual smoke run on a real device — because fakes prove command building, not that commands work
