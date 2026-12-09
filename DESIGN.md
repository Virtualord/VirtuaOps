# VirtuaOps Design System

> **Calm control for consequential work.** A warm, tactile operations workspace where the human decision is always visually sovereign and the system's evidence is legible.

The reference direction is in [`docs/design/reference.png`](./docs/design/reference.png): a bone-white workspace floating in a muted sage room, anchored by a near-black navigation rail, oversized display type, pill controls, chartreuse signal surfaces, and data-dense panels that still breathe.

## 1. Principles

1. **Evidence before action.** Every recommendation shows where it came from: policy source, order state, shipment events, and the exact action proposed.
2. **Human control is a visual object.** Approval is not a toast. It is a dedicated surface with a clear scope, consequences, and an irreversible-feeling confirmation.
3. **Calm density.** Operational software should be fast to scan without feeling aggressive. Use generous outer space, tight inner data, one accent at a time.
4. **Motion explains state.** Animation only signals arrival, transition, progress, or causality. No ambient decoration that competes with live operations.
5. **No fake affordances.** Every button, filter, tab, and menu performs a real action. Disabled controls explain why.
6. **Accessible by default.** Keyboard paths, visible focus, reduced motion, and AA contrast are baseline requirements, not a polish phase.

## 2. Art direction

### Palette

| Token | Value | Use |
| --- | --- | --- |
| `--canvas` | `#e5e7da` | App room / page background |
| `--surface` | `#f6f6ef` | Primary cards and shell |
| `--surface-raised` | `#fdfdf8` | Elevated panels, inputs |
| `--surface-inset` | `#ecede3` | Secondary cards, table headers |
| `--ink` | `#191a16` | Primary text, rail |
| `--ink-secondary` | `#5e6257` | Body secondary text |
| `--ink-tertiary` | `#85897c` | Metadata, timestamps |
| `--rail` | `#1b1c18` | Navigation rail |
| `--rail-ink` | `#f2f3e8` | Rail icons and labels |
| `--signal` | `#d9f56a` | Primary accent, AI surfaces, focus moments |
| `--signal-strong` | `#c7e94c` | Primary button hover |
| `--sage` | `#cfd8c6` | Secondary tint, featured promo |
| `--border` | `#d8dacf` | Hairlines and card borders |
| `--success` | `#2e6b4f` | Resolved, delivered, approved |
| `--warning` | `#9a6514` | Waiting, at-risk SLA |
| `--danger` | `#a94335` | Urgent, failed, rejected |
| `--info` | `#3d6581` | Informational states |

Accent usage is deliberately scarce: signal lime marks the one action or AI insight that matters on a screen. Never use accent color as body text or for large paragraphs.

### Typography

- **Display / UI:** Instrument Sans, variable 400–700. Strong geometric forms, slightly compact tracking at display sizes.
- **Numbers / metadata / code:** JetBrains Mono, 400–600, tabular figures.
- Display scale: 72/64/48 px with `-0.045em` tracking and `0.95` line-height.
- Heading scale: 32/24/20 px.
- Body: 14–16 px, 1.55 line-height.
- Label: 11–12 px uppercase with `0.08em` tracking for metadata headers only.
- All monetary and metric figures use `font-variant-numeric: tabular-nums`.

### Surfaces

- Cards: `border-radius: 28px` for feature panels, `20px` for nested, `12px` for controls; 1px warm border; optional very soft shadow `0 20px 50px -32px rgb(25 26 22 / 0.25)`.
- Large feature cards can be near-black or lime. Never stack two accent cards together.
- Background texture: one low-contrast radial sage wash; no noisy patterns or heavy glass blur.
- Navigation rail is a dark floating pill with a small circular logo, icon buttons, one active state in warm gray, and avatar at bottom.

## 3. Spatial system

- Base spacing unit: 4 px. Primary rhythm: 8 / 12 / 16 / 24 / 32 / 48.
- App frame: 16 px outer margin at desktop, rail 76 px + 10 px gap, content radius 32 px. On mobile, rail becomes a top bar with a slide-out menu.
- Content max width: 1600 px; primary reading column max 760 px.
- Dashboard uses a 12-column grid: 8-column operational chart, 4-column companion panels.
- Tables use 52–64 px rows; numeric columns right-aligned; sticky header on scroll.
- Cards align to an 8 px baseline. Avoid nested cards more than two levels.

## 4. Interaction patterns

### Navigation

A fixed vertical rail: Overview, Tickets, Customers, Orders, AI Runs, Approvals, Knowledge, Analytics, Team, Settings. Active destination uses a soft light-gray rounded square and a 2 px lime indicator. Labels appear on hover/focus in a tooltip; a mobile sheet exposes full labels.

The workspace header contains breadcrumb/current organization, command search, notifications, environment/status, and primary action. The primary action is contextual: "New ticket" in inbox, "Run investigation" in a ticket, "Upload policy" in knowledge.

### Ticket workspace

Three-zone layout: list (320 px), conversation (fluid), context panel (340 px). On narrow screens the context panel becomes a slide-over and the list becomes a route.

- Conversation messages are public vs internal notes, clearly differentiated by surface and icon, never by color alone.
- AI insight panel has a distinct lime-tinted top edge and always includes "Why this recommendation" evidence.
- The composer keeps draft text locally until sent; command+enter sends.
- Status/priority/assignee changes are optimistic, with a rollback toast on failure.

### Approval center

Approval detail shows: proposed action, amount/recipient/order scope, policy citations, agent reasoning summary (not hidden chain-of-thought), risk level, and a timeline. Approve uses a confirmation dialog restating the exact side effect. Reject requires a short reason. Buttons enter a pending state and cannot be double-submitted.

### AI execution center

Live runs show state as a vertical reasoning ledger: classified, retrieved, investigated, proposed, waiting for approval. Steps expand into inputs and outputs. Running states use a restrained pulse; no fake percentage progress. The elapsed time is real.

### Motion

- Fast feedback: 120 ms.
- Control transitions: 180 ms.
- Panels/sheets: 280 ms, `cubic-bezier(0.22, 1, 0.36, 1)`.
- Page content arrival: 12 px rise + fade, 360 ms, stagger 35 ms for up to 6 items.
- Lists: layout animations preserve position on reorder; no spring overshoot above 1.02 scale.
- Loading: skeletons retain final geometry to prevent layout shift.
- Respect `prefers-reduced-motion`; replace transforms with opacity, never remove state feedback.

## 5. Components

- **Pill tabs** for in-page segmentation; active tab inverted near-black.
- **Buttons**: primary lime-on-ink or ink-on-lime depending on surface; 40–44 px height; 999 px radius for actions, 12 px for form controls. Icon-only buttons have accessible labels and 40 px hit area.
- **Status badges**: subtle tinted backgrounds with a dot marker; include text. Ticket priority URGENT uses a solid danger treatment.
- **Data cards**: small label, large tabular figure, comparison delta, and a small sparkline only when the data is real.
- **Charts**: Recharts, 2 px strokes, no gridline noise, rounded bar caps, one lime series and one ink series. Direct labels instead of legends when possible.
- **Command palette** (`⌘K`): navigate, search tickets/customers, trigger "new ticket" and "new policy".
- **Toasts**: bottom-right, max 3, no auto-dismiss for failures.
- **Empty states** contain a real next action, not an illustration alone.

## 6. Content voice

- Direct, warm, operationally precise. "Approve ₹4,299 refund" not "Are you sure you want to proceed?"
- Use Indian English, INR with the ₹ symbol and Indian digit grouping. Never show a dollar amount or a cents value.
- Name the consequence and scope. Show the order and customer.
- Avoid anthropomorphizing the model. Use "AI investigation" and "Recommended action", never "thinking" or "wants".
- Dates: `6 Dec 2026, 14:32 IST` in the organization timezone. Relative timestamps for activity feeds.
- Currency and identifiers are monospaced.

## 7. Accessibility

- WCAG 2.2 AA target. Body text contrast ≥ 4.5:1; focus indicators ≥ 3:1.
- Semantic landmarks, one `h1` per screen, skip-to-content link.
- All icon-only controls have `aria-label`; decorative icons are `aria-hidden`.
- Dialog focus is trapped and returned; Escape closes; background scroll locks.
- Live updates announced through an `aria-live` region with a throttled summary, never per-message.
- Full keyboard operation for inbox, tabs, menus, and approval dialogs.
- Touch targets ≥ 44×44 px. Mobile layout tested at 375 px.
- A global reduced-motion override makes all durations effectively 0.

## 8. Responsive behavior

| Breakpoint | Behavior |
| --- | --- |
| `< 640` | Rail becomes top bar + sheet; single column; ticket list/workspace is a route; context becomes a slide-over |
| `640–1024` | Two-column dashboard; context panel collapses; tables allow horizontal scroll with sticky first column |
| `1024–1440` | Full rail; three-column ticket workspace; 12-column dashboard |
| `> 1440` | Wider gutters, content max 1600; chart cards gain one extra insight column |

## 9. Implementation rules

- All tokens live in `apps/web/src/app/globals.css`; no ad-hoc hex values in feature components.
- shadcn-style primitives live in `apps/web/src/components/ui` and are extended, not duplicated.
- Reuse page shell and workspace header; never reimplement navigation.
- Charts and data use actual API responses; demo seed data is visibly identified as demo.
- No placeholder button without an action. If functionality is pending, omit it or label it clearly.
- Verify every screen at 1440×900, 1024×768, and 375×812, including keyboard focus and reduced motion.
