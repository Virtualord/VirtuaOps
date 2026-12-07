# Design references

`reference.png` is the visual brief used for the workspace: bone/sage canvas, near-black navigation rail, chartreuse emphasis, Instrument Sans headings, generous rounded cards and restrained motion.

The implemented design system is documented in [DESIGN.md](../../DESIGN.md). It covers:

- colour, typography, spacing, elevation and motion tokens;
- component patterns for the rail, cards, tables, dialogs, sheets and forms;
- accessibility and responsive intent;
- the mapping from the reference image to the shipped screens.

Implementation tokens live in `apps/web/src/app/globals.css`; shared primitives live in `apps/web/src/components/ui`. The reference image is not shipped as an asset in the product UI; it exists to keep design decisions reviewable.
