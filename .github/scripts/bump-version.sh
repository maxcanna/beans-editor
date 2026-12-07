#!/usr/bin/env bash
# Raises the patch version. Used by pr_version_bump.yml and by Renovate (postUpgradeTasks),
# so that the pull request of Renovate is already bumped.
set -euo pipefail

yarn version patch
