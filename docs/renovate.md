# Renovate

- Dependencies are updated monthly by Renovate (`.github/workflows/renovate.yml`, configured in `default.json`) in a single pull request from `renovate-update-dependencies`; it already carries the version bump, made by `.github/scripts/bump-version.sh`.
- A pull request labelled `dependencies` is merged by the `merge` job of `.github/workflows/ci.yml` once all the checks pass; the job uses the `PAT` secret, so that the merge starts the workflows of `master`.
- Do not commit to that branch: Renovate commits with the same author and may overwrite the changes.
