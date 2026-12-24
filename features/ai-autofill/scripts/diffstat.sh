#!/usr/bin/env bash
#
# Size of the AI autofill change, split by what the lines are for:
#
#   features/ai-autofill/scripts/diffstat.sh [base]
#
# Compares the merge base of <base> (default: the baseline-upstream tag) and
# HEAD with HEAD, so only committed work counts. Each changed file lands in
# exactly one group; a file no rule names is an existing Invoify file.

set -euo pipefail

base="${1:-baseline-upstream}"

if ! git rev-parse --verify --quiet "${base}^{commit}" >/dev/null; then
    echo "Unknown base '${base}'. Without the tag, pass its commit: diffstat.sh 3859b3c" >&2
    exit 1
fi

cd "$(git rev-parse --show-toplevel)"

git diff --numstat --no-renames "${base}...HEAD" | awk -F '\t' '
    function group_of(path) {
        if (path == "package-lock.json") return "Lockfile"
        if (path ~ /\.md$/ || path == ".env.example") return "Docs"
        if (path ~ /^e2e\/ai-autofill\./) return "Tests and eval"
        if (path ~ /^features\/ai-autofill\//) {
            if (path ~ /\.test\.tsx?$/) return "Tests and eval"
            if (path ~ /\/(testing|fixtures|eval|scripts)\//) return "Tests and eval"
            if (path ~ /\/vitest\.config\.mts$/) return "Tests and eval"
            return "Feature code"
        }
        if (path ~ /^app\/api\/ai-autofill\//) return "Feature code"
        return "Existing Invoify files"
    }

    function row(name, files, added, removed) {
        printf "| %s | %d | +%d | -%d |\n", name, files, added, removed
    }

    {
        group = group_of($3)
        files[group]++
        added[group] += $1
        removed[group] += $2
        if (group == "Existing Invoify files") {
            touched = touched sprintf("\n- %s (+%d, -%d)", $3, $1, $2)
        }
    }

    END {
        count = split("Feature code|Tests and eval|Docs|Existing Invoify files|Lockfile", order, "|")
        print "| Group | Files | Added | Removed |"
        print "| --- | --- | --- | --- |"
        for (i = 1; i <= count; i++) {
            name = order[i]
            row(name, files[name], added[name], removed[name])
            total_files += files[name]
            total_added += added[name]
            total_removed += removed[name]
        }
        row("Total", total_files, total_added, total_removed)
        if (touched != "") print "\nExisting Invoify files:" touched
    }
'
