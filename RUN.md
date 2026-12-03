## Prerequisites

- Node.js 22.18+ (uses native TypeScript type stripping; tested on Node.js 26.12.1 with TypeScript 5.9.3)
- npm (only required to install `typescript` and `@types/node` for static type checking; runtime has zero third-party dependencies)

## Type-check (starter, solution, and tests)

```bash
npm install
npm run typecheck
```

## Run tests against the solution (all tests must pass)

```bash
IMPL=solution node --test tests/split-message.test.ts
```

## Run tests against the starter (every test must fail)

```bash
IMPL=starter node --test tests/split-message.test.ts
```
