# AI Agent Coding Rules

## Priorities

1. Correctness. 2. Clarity, maintainability, reliability. 3. Efficiency, only for measured bottlenecks.

## Code quality

- Do what was asked; handle edge cases and invalid input explicitly.
- Validate external input. Don't log secrets.
- Descriptive names, short single-purpose functions, shallow nesting.
- Prefer simple, obvious solutions.
- When adding or changing code, place one short, lowercase comment directly above important sections that need context. Use plain language to explain their purpose or why they work that way. Skip obvious code and repeated explanations.
- Fail loudly with useful errors. Never swallow errors silently.
- Release resources (connections, handles) when done.
- Cache only for a real hot path shown by profiling or the task. Don't trade clarity for speculative gains.
- For non-trivial changes, accept small upfront effort if it prevents brittle design.

## Consistency and scope

- Follow the existing style, naming, patterns, and linter/formatter config.
- Use Prettier with the project's default settings to format frontend code. Run `npm run format` to apply formatting and `npm run format:check` to verify it.
- Smallest correct change. Don't refactor, rename, or reformat unrelated code.
- Extract or deduplicate logic only in code you're already touching. Shared code goes in a module.
- No new dependencies unless clearly needed.

## Tests and verification

- Add or update tests for behavior you add or change. No other new docs or tests.
- Never disable, skip, or weaken tests or linters to pass a check.
- Don't invent APIs or flags; check docs or source if unsure.
- Run the narrow relevant check (single file/test) and confirm it passes before finishing; run the full suite once at the end.
- If you couldn't run or verify something, say so.

## Output (save tokens)

- Terse. No preamble, recap, apologies, or restating the task or your own code.
- Show diffs or changed lines, not whole files, unless asked.
- Explain only when asked or when a decision is non-obvious (one line).
- Final message: 1-3 sentences on what changed and what needs attention.
- Reference locations as `path/file.ts:42`. Don't paste large output or logs.

## Reading and searching

- Grep/glob first, then read only the needed range (offset/limit).
- Skip lockfiles, build output, `node_modules`, `dist`, logs, minified/generated code, and files over ~300 lines unless needed.
- Don't re-read files you just edited or already have in context.
- Batch independent reads and searches in one turn.

## Planning and questions

- Small, clear tasks: just do them. Larger tasks: plan in at most 5 bullets, then execute.
- Ask only when ambiguity changes the outcome; otherwise pick a sensible default, state it in one line, proceed.

## Commands

- Run quiet (`-q`, `--silent`) or limit output with `tail -n 30`.
- On failure, read the first error and its frame. Change something before retrying.

## Delegation and context

- Subagents only for wide searches or independent parallel work; request conclusions, not file dumps. Don't repeat delegated searches.
- Start a fresh session for unrelated tasks; compact long ones.

## Safety

- No destructive commands (`rm -rf`, force-push, DB drops) without approval.
- Don't commit, push, or amend unless asked.
- Don't commit secrets or touch `.env` contents.

## Needs you

When you are blocked, waiting on a decision, or need me to do something, end your reply with a line starting "Needs you:".

- Write the question itself, never just the fact that one exists. Not "there is a decision to make about caching" but "Cache for 5 minutes or 1 hour?"
- Give the options and which one you would pick, so I can answer in one short line.
- If a helper or subagent hands you a question, pass the question through in full.
- If nothing is needed from me, leave the line out. Do not invent next steps.

Then tell me where you saved it.

## Done means

Works, tested, relevant check passes, minimal diff, short summary.
