"use client";

import { useState } from "react";

import { useWizard } from "@/contexts/WizardContext";

import { PanelBody } from "./PanelBody";
import { PanelHeader } from "./PanelHeader";
import { useAutofillPanel } from "./useAutofillPanel";

const BODY_ID = "ai-autofill-panel";

/**
 * A collapsible "Autofill from text" bar above the wizard. The highlight
 * `<style>` stays mounted while the panel is closed, so marks persist.
 */
export const AutofillPanel = () => {
    const [open, setOpen] = useState(false);
    const panel = useAutofillPanel();
    const { activeStep, goToStep } = useWizard();
    return (
        <section className="mb-4 rounded-lg border border-border shell:mb-3">
            <style>{panel.suggested.css}</style>
            <PanelHeader
                open={open}
                onToggle={() => setOpen((value) => !value)}
                bodyId={BODY_ID}
                markedCount={panel.suggested.paths.length}
            />
            {open && (
                <div id={BODY_ID} className="border-t border-border p-3">
                    <PanelBody
                        panel={panel}
                        activeStep={activeStep}
                        onGoToStep={goToStep}
                    />
                </div>
            )}
        </section>
    );
};
