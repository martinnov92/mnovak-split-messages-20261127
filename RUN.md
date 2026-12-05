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

## Verify all 8 mutant patches (every patch must fail the test suite)

```bash
for patch in mutants/*.patch; do
  echo "=== Testing $patch ==="
  git apply "$patch"
  if IMPL=solution node --test tests/split-message.test.ts >/dev/null 2>&1; then
    echo "FAIL: $patch survived!"
    git apply -R "$patch"
    exit 1
  else
    echo "CAUGHT: $patch"
  fi
  git apply -R "$patch"
done
```
