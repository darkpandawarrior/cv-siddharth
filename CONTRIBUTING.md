# Contributing

This site has a Compose twin, [cv-siddharth-kmp](https://github.com/darkpandawarrior/cv-siddharth-kmp).
Generated Kotlin in the twin comes from data in this repo, so one change can need two pull requests.

## Twin pull requests

1. Use the same branch name in both repos.
2. Open the site PR and the twin PR. CI on the site PR checks out the twin branch with that name
   (it falls back to the twin's `main` when none exists), so `npm run check:generated` compares
   against the twin PR's files, not the old ones. The run summary says which twin ref it used.
3. Merge the site PR first, then the twin PR. Or merge both once each is green.

Merging in the other order turned main red three times on 2026-12-11 (twin #85, #86, #87
against site #337, #338, #339): the site check compared against twin `main`, which did not
have the twin change yet.

## Generated files

Never hand-edit a generated file. After changing data or a generator:

```
npm run regen
```

It runs every offline generator in dependency order, including the stamped ones that
`check:generated` leaves out (`gen:ops`), then writes the twin's Kotlin into `../cv-siddharth-kmp`
(or `CV_SIDDHARTH_KMP_ROOT`). Sibling repos for the sibling-kind generators come from
`CV_REPOS_ROOT` (default `../..`). Commit the site diff here and the twin diff in the twin.
Network generators are not part of it: use `npm run refresh`. When `check:generated` fails, its
message prints this command with the same environment variables the failing run used.

## Gates

See the Gates section of [README.md](README.md) and `.github/workflows/ci.yml`. The `ci-guards`
job comes from `darkpandawarrior/kmp-build-logic` (actionlint, retired runners, PR concurrency).
