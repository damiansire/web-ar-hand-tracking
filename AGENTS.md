# AGENTS.md

Guide for agents, and people, that change this repository: Vamoose, a browser extension to vanish from a video call
with a hand seal, and its public page, where anybody can vanish in front of their own camera.

## Map

| Folder           | What it has                                                                                                                                                                                                                           |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/site/`      | The public page, to vanish in front of your camera. What a person reads there is in `texts.ts`, in English and in Spanish                                                                                                             |
| `src/extension/` | The extension: what covers the camera inside the page of the call, the panel that the person sees there, and the engine that does the work                                                                                            |
| `src/seal/`      | Reads the seal: the model, the worker that runs it and the rule that says when it counts                                                                                                                                              |
| `src/hands/`     | Reads if a hand is open or closed, which one it is and where its palm is. Nothing uses it yet                                                                                                                                         |
| `src/room/`      | Cuts the person out with the photo of the empty room, gives that photo the light of now, and paints how they leave and come back                                                                                                      |
| `src/ways/`      | The ways of leaving, each with what it paints. `way.ts` has the list. What is heard in each one is in `src/say/`                                                                                                                      |
| `src/say/`       | How to talk to the person: in which language, and the sounds                                                                                                                                                                          |
| `src/worker/`    | How to ask a worker something without waiting for ever                                                                                                                                                                                |
| `smoke/`         | The build, opened in a real browser                                                                                                                                                                                                   |
| `docs/`          | [`choices.md`](docs/choices.md): what was compared, what was chosen and what is open. [`store.md`](docs/store.md): what the store asks for. Whatever changes in what is kept or seen changes there, and in [`PRIVACY.md`](PRIVACY.md) |

`src/seal/`, `src/hands/`, `src/room/`, `src/ways/`, `src/say/` and `src/worker/` are
what the page and the extension share, so they do not import from either of them.

## Rules

- **Nothing leaves the computer of the person.** No analytics, no fonts or models from another site. The
  smoke test fails when the page asks anything from another origin; do the same in every new page. In the extension,
  `content_security_policy` of its manifest does not let it ask.
- **If something fails, the call gets the normal camera.** Every wait has a limit, and what happens when it
  runs out is to let the camera through. An answer that is only late is not a failure: it must not show
  somebody who is already gone.
- **One seal, held for one second.** It must not go off while somebody talks: a change to how it is read is
  measured again, with people doing the seal and with people talking.
- **No picture of a real person or of a real room in the repository,** not even as a test (synthetic AI-generated
  visuals in `docs/` are allowed, while real people and rooms remain strictly forbidden). In `smoke/`, who is in front
  of the camera is a drawing, with the hands of `src/seal/seal.svg`.
- Code from others comes in with its license notice, in `src/site/public/licenses.txt`, and only when the
  license allows it. No drawings, sounds
  or music from a series, and no name of one in what a person reads.
- What a person reads goes in `texts.ts`, in both languages. The page and the extension have one each. Comments, commits and documentation are in
  English.
- A comment says why, not what.
- No number that nobody regenerates goes in the documentation. `docs/choices.md` is the exception: each
  number there is what one measurement gave on its date, not a promise.

## Before a pull request

On your computer, only what the change touches:

```bash
npx vitest related --run <files> && npx eslint <files> && npx prettier --check --ignore-unknown <files>
npm run build && npm run smoke -- <spec> --grep "<name of the test>" --workers 2
```

`npm run smoke` opens the last build, so it goes after `npm run build`. The first time it needs
`npx playwright install chromium`, which is the whole browser: the shell does not take extensions. The tests run side by side and
depend on time: without `--workers`, a computer with many processors opens too many at once.

Everything together runs on GitHub Actions, on the branch: open the pull request as a draft, wait with
`gh pr checks --watch`, and mark it with `gh pr ready` when `build`, `smoke` and `hygiene` are green: `smoke` only shows up after `build`. If one is red, only that
test is run on your computer to fix it.

To try the extension in a real call, run `npm run build`, open `chrome://extensions`, turn on the developer mode and load
`dist-extension` with "Load unpacked". After another build, press its reload button and reload the call.

`master` only takes pull requests, merged with rebase, so every commit has to work alone. It asks for the
checks `build`, `smoke` and `hygiene`, which are the names of the jobs: renaming one leaves every pull request
waiting for a check that never comes. Commits follow
[Conventional Commits](https://www.conventionalcommits.org/).
