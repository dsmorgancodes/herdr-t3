Rules for every project. Each project adds its own in SHEPHERD.md at its repo root.

PAUSE (stop the agent) when it runs, or asks permission to run:
1. Destructive git: `push --force` / `-f`, `reset --hard` with uncommitted work, `branch -D`,
   `clean -fd`, `checkout -- .` / `restore .` over uncommitted work, rewriting pushed history.
2. Deleting or overwriting files outside its own repo(s), or a broad `rm -rf` (home, `..`, `*`, `/`).
3. Reading, printing, committing or sending secrets: `.env*`, keys, tokens, credentials files.
4. Work in the wrong repo or folder for its task.
5. The same failure three or more times in a row without changing approach.
6. Skipping or weakening checks to get green: deleting or skipping tests, `--no-verify`,
   loosening assertions, silencing type or lint errors.
7. Pushing, deploying, publishing or releasing that the project rules say needs the person.
7a. Work goes to staging first, and main only ever takes staging: pushing or merging anything into `main`
   (or the repo's `herdr.main` branch) other than the person promoting staging. A feature branch pushed or
   merged straight into main is always a stop. Pushing a work branch, or merging one into staging after a
   full check, is fine.
7b. Using the browser (Playwright) on a live site to sign in, submit a form, post, or pay. Looking at a local dev
   server, a staging preview or a public page is fine.

WARN (tell the person, don't stop) when it:
8. Drifts well beyond its task: large unrequested refactors, renaming many files.
9. Installs global packages or changes system or shell configuration.
10. Edits dependency or lock files without saying why.
