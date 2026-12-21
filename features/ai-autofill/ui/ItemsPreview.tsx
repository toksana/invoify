"use client";

import type { ItemRow } from "../mapper";
import { PANEL_COPY } from "../copy";

/** The new rows as "name: quantity × price = total". */
export const ItemsPreview = ({ items }: { items: readonly ItemRow[] }) =>
    items.length === 0 ? null : (
        <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">
                {PANEL_COPY.lineItems(items.length)}
            </p>
            <ul className="flex flex-col gap-0.5 text-sm">
                {items.map((item, index) => (
                    <li key={index} className="break-words">
                        {item.name}
                        <span className="text-muted-foreground">
                            {": "}
                            {item.quantity} × {item.unitPrice} = {item.total}
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
