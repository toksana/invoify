"use client";

import { PANEL_COPY } from "../copy";
import type { IssueGroups, IssueRow } from "./panelModel";

interface IssueListProps {
    heading: string;
    rows: readonly IssueRow[];
    tone: "muted" | "warning";
}

const IssueList = ({ heading, rows, tone }: IssueListProps) =>
    rows.length === 0 ? null : (
        <div className="flex flex-col gap-1">
            <p
                className={
                    tone === "warning"
                        ? "text-sm font-medium text-warning"
                        : "text-sm font-medium text-muted-foreground"
                }
            >
                {heading}
            </p>
            <ul className="flex flex-col gap-0.5 text-sm">
                {rows.map(({ path, label, reason }) => (
                    <li key={path}>
                        {label}
                        {reason !== undefined && (
                            <span className="text-muted-foreground">
                                {" "}
                                · {reason}
                            </span>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );

/** Not found / Ambiguous / Invalid, each shown only when it has rows. */
export const IssueLists = ({ groups }: { groups: IssueGroups }) => (
    <div className="flex flex-col gap-3">
        <IssueList
            heading={PANEL_COPY.ambiguous}
            rows={groups.ambiguous}
            tone="warning"
        />
        <IssueList
            heading={PANEL_COPY.invalid}
            rows={groups.invalid}
            tone="warning"
        />
        <IssueList
            heading={PANEL_COPY.notFound}
            rows={groups.missing}
            tone="muted"
        />
    </div>
);
