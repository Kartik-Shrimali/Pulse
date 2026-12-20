# Pulse UI Specification

This document describes how the Pulse frontend must look and behave. It is written from the approved design in Claude Design (four screens: Dashboard, Monitor detail, Add monitor, Log in). Screenshots of those screens are saved in `docs/design/`. When this file and a screenshot disagree, this file wins.

Build every page from the tokens and components below. Do not invent new colours, sizes or component styles.

## 1. Look and feel

- Dark, calm developer tool. Mostly near-black surfaces, light text, one green accent.
- Colour carries meaning only: green for up and primary actions, red for down and danger, amber for pending, grey for paused and secondary text.
- Status is never shown by colour alone. Every status also has a text label (and paused has a pause icon).
- Numbers, URLs, times and error codes use a monospace font so they line up and read as data.
- No gradients, no emoji, no drop shadows, no coloured left borders on cards. Separation comes from 1px borders and slightly lighter surfaces.

## 2. Design tokens

### 2.1 Colours

| Token | Hex | Use |
|---|---|---|
| `bg` | `#0B0D10` | Page background, input background |
| `bg-header` | `#0E1014` | Top header bar |
| `surface` | `#12151A` | Cards, tables, stat tiles, form card |
| `border` | `#22262E` | Card borders, table header divider, header bottom border |
| `border-strong` | `#2A2F38` | Inputs, secondary buttons |
| `divider` | `#1C2027` | Lines between table rows inside cards |
| `text` | `#E6E8EB` | Main text, headings |
| `text-secondary` | `#C9CED6` | Secondary button text, table values |
| `text-muted` | `#9BA3AF` | Labels, helper text, URLs, timestamps |
| `text-faint` | `#7D8590` | Text inside paused rows |
| `accent` | `#4ADE9B` | Primary buttons, up status, chart line, logo |
| `accent-hover` | `#7EE2B8` | Link hover, selected option text |
| `accent-on` | `#06281A` | Text on top of `accent` (primary button label) |
| `accent-tint` | `rgba(74,222,155,0.12)` | Up badge background, selected option background (0.10) |
| `logo-bg` | `#13261F` | Background square of the logo |
| `danger` | `#FF7B72` | Down status, danger button text, invalid input border |
| `danger-text` | `#FF9B93` | Error messages, incident lines, error codes |
| `danger-text-strong` | `#FFB3AC` | Title of incident banner and alert |
| `danger-text-soft` | `#D7A9A4` | Secondary text inside incident banner |
| `danger-surface` | `#1A1214` | Incident banner, alert, down stat tile |
| `danger-row` | `#171013` | Background of a down row in the dashboard table |
| `danger-border` | `#4A2227` | Border of danger surfaces and danger button |
| `danger-tint` | `rgba(248,81,73,0.16)` | Down badge background |
| `warning` | `#E3B341` | Pending status |
| `warning-tint` | `rgba(227,179,65,0.14)` | Pending badge background |
| `paused` | `#B4BBC5` | Paused badge text |
| `paused-tint` | `rgba(155,163,175,0.14)` | Paused badge background |

Set these up in `tailwind.config.js` under `theme.extend.colors` with the same names (for example `bg-surface`, `text-muted`, `border-strong`), and use only these classes.

### 2.2 Typography

- **Fonts:** Inter (400, 500, 600, 700) for all interface text, JetBrains Mono (400, 500) for data. Load both from Google Fonts in `index.html`.
- **Base:** 14px, line height 1.5, colour `text`.

| Style | Size | Weight | Other |
|---|---|---|---|
| Page title (h1) | 28px | 700 | letter-spacing -0.02em |
| Login title | 26px | 700 | letter-spacing -0.02em |
| Section title (h2) | 16px | 600 | |
| Brand name in header | 18px | 700 | |
| Stat tile value | 26px dashboard, 24px detail | 700 | Mono on the detail page |
| Body and labels | 14px | 400, labels 500 | |
| Small text and helper text | 13px | 400 | `text-muted` |
| Table header | 12px | 500 | uppercase with 0.06em letter-spacing on the dashboard, normal case on the detail page |
| Badge | 12px | 600 | |
| Tiny labels (chart axes, field hints) | 11px to 12px | 400 | `text-muted` |

**Monospace is used for:** URLs, uptime percentages, response times, status codes, check times in tables, durations in the incident list, error codes, chart axis labels, and URL input text.

### 2.3 Spacing, sizes and shapes

- Spacing is based on 4px steps. Common values: 4, 6, 8, 10, 12, 16, 18, 20, 24, 28, 32, 40, 64.
- **Radius:** 12px for cards, tiles, tables and banners. 8px for buttons, inputs and options. Fully rounded (999px) for badges.
- **Page container:** max width 1200px, centred, horizontal padding 32px. Form page container max width 600px with 24px padding.
- **Header:** padding 16px 32px, bottom border `border`.
- **Main content:** padding 40px 32px 64px (32px top on the detail page), vertical gap 24px to 28px between blocks.
- **Card padding:** stat tiles 18px 20px, form card 28px, section cards have a 18px 24px title bar with a bottom border.
- **Table cells:** 16px 20px on the dashboard, 10px 24px on the detail page.
- Buttons and inputs are at least 44px tall in practice (11px vertical padding plus line height).

## 3. Components

Each component lives in `client/src/components/`.

### 3.1 `Logo`
A 28px rounded square (`logo-bg`, radius 8) containing a green heartbeat line (`accent`, 2px stroke, round caps), followed by the word "Pulse". On the login page the icon is 48px and shown alone above the title.

SVG used in the design:
```html
<svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true">
  <rect width="28" height="28" rx="8" fill="#13261F"/>
  <path d="M4 15h5l2.5-6 4 11 3-8 1.5 3H24" stroke="#4ADE9B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
```

### 3.2 `Header`
Full width bar with `bg-header` and a bottom border. Inside the page container: Logo on the left (links to the dashboard), on the right the user's name in `text-muted` and a secondary "Log out" button. Wraps on small screens. Shown on every logged-in page.

### 3.3 Buttons
| Variant | Background | Text | Border |
|---|---|---|---|
| Primary | `accent` | `accent-on`, weight 600 | none |
| Secondary | transparent | `text-secondary`, weight 500 | 1px `border-strong` |
| Danger | transparent | `danger`, weight 500 | 1px `danger-border` |

Padding 11px 18px (10px 16px for the detail page action buttons), radius 8. The "Add monitor" primary button has a plus icon before the label. Disabled buttons drop to 50% opacity. A button that submits shows "Saving..." or "Logging in..." while waiting and is disabled.

### 3.4 `StatusBadge`
Pill with a 7px dot and a label. Props: `status` (`up`, `down`, `pending`) and `isPaused`.

| Shown as | Background | Text and dot | Label |
|---|---|---|---|
| Up | `accent-tint` | `accent` | Up |
| Down | `danger-tint` | `danger` | Down |
| Pending | `warning-tint` | `warning` | Pending |
| Paused | `paused-tint` | `paused` | Paused (pause icon instead of a dot) |

If `isPaused` is true, always show Paused, whatever `status` says.

### 3.5 `StatTile`
Card (`surface`, border, radius 12, padding 18px 20px) with a 13px muted label and a large value. The "Down" tile on the dashboard, when its count is 1 or more, uses `danger-surface`, `danger-border`, label colour `#F3A7A0` and value colour `danger`. With a count of 0 it looks like the Total tile (`surface`, normal label and value colours). The "Up" value is `accent`, the "Paused" value is `text-muted`.

### 3.6 Card and table
- Cards: `surface` background, 1px `border`, radius 12, `overflow: hidden`.
- Tables sit inside a card, inside a wrapper with `overflow-x: auto` and a minimum table width (760px dashboard, 520px detail) so they scroll sideways on phones instead of squashing.
- Header row text is `text-muted`. Rows are separated by 1px lines.
- Numeric columns (uptime, response time, last check) are right aligned.

### 3.7 Form fields
- Label above the input, weight 500, 6px gap.
- Input: `bg` background, 1px `border-strong`, radius 8, padding 11px 14px, text `text`.
- Focus: border `accent` and a visible focus ring. Never remove outlines without replacing them.
- Invalid: border `danger`, `aria-invalid="true"`, and an error message under the field in `danger-text` at 13px, with a small circle icon, linked with `aria-describedby`.
- Helper text under a field: 12px `text-muted`.
- Number input with a unit (timeout): the unit "seconds" sits inside the field on the right in `text-muted`.
- Optional fields show "(optional)" in `text-muted` after the label.

### 3.8 Interval picker
A `fieldset` with legend "Check every" and three radio options (1 min, 5 min, 10 min) in a 3 column grid. Each option is a label wrapping a real radio input. Selected option: border `accent`, background `accent-tint`, text `accent-hover`, weight 600. Unselected: border `border-strong`, text `text-secondary`.

### 3.9 `Alert` and `IncidentBanner`
- `Alert`: `danger-surface`, 1px `danger-border`, radius 8, padding 10px 14px, 13px text in `danger-text-strong`, small circle icon, `role="alert"`. Used for form level errors such as "Email or password is incorrect".
- `IncidentBanner`: same colours with radius 12 and padding 16px 20px. Warning triangle icon, title "Incident ongoing for {duration}" in `danger-text-strong` weight 600, and a second line "Started {time} after 2 failed checks in a row · cause {cause}" in `danger-text-soft`. Shown on the detail page only when `openIncident` is not null.

### 3.10 `ResponseTimeChart`
Built with Recharts inside a section card titled "Response time, last 24 hours", with a small legend on the right (green line "Response time", red box "Downtime").

- Line: `accent`, 2px, no dots.
- Grid: horizontal lines only, colour `border`.
- Axes: tick labels 11px mono `text-muted`. Y axis in ms. X axis shows time across the last 24 hours.
- Failed checks have no response time, so the line breaks there (use `connectNulls={false}`).
- Periods with failed checks are shaded with `ReferenceArea` in `rgba(248,81,73,0.18)`.
- Chart height 240px, full width of the card.
- Empty state: "No checks in the last 24 hours yet" centred in muted text.

### 3.11 Loading, empty and error states
Every page that loads data handles all three:
- **Loading:** a simple centred spinner or muted "Loading..." text inside the area being loaded. Do not show stale zeros.
- **Empty:** dashboard with no monitors shows a card with a short line ("No monitors yet. Add your first URL and Pulse will start checking it.") and the primary "Add monitor" button.
- **Error:** an `Alert` with a short message and a secondary "Try again" button.
- Stats with no data show "No data yet" in `text-muted`, never "0%".

## 4. Pages

### 4.1 Log in (`/login`) and Sign up (`/signup`)
- No header. Content centred on the page, max width 420px.
- Logo icon (48px), title "Log in to Pulse" (or "Create your Pulse account"), subtitle "Know when your services go down, before your users do." in `text-muted`.
- Form card with: optional `Alert` for API errors, Email, Password (Sign up also has Name first), full width primary button.
- Under the card: "No account yet? Sign up" (or "Already have an account? Log in") with the link in `accent-hover`, weight 600.
- Field errors from the API appear under the matching field.

### 4.2 Dashboard (`/`)
Top to bottom:
1. Header.
2. Title row: "Monitors" h1 with a muted line under it ("{count} of 10 monitors · updates every 30 seconds"), and the primary "Add monitor" button on the right.
3. Four `StatTile`s in a 4 column grid: Total, Up, Down, Paused. Counts come from the monitors list. On phones the grid becomes 2 columns.
4. Monitors table with columns: Monitor, Status, Uptime 24h, Avg response, Last check.
   - Monitor cell: name (weight 600, links to the detail page) with the URL under it in 12px mono `text-muted`.
   - A down monitor's row has the `danger-row` background and a third line "Incident ongoing" in `danger-text`, 12px. (The design mockup also shows duration and cause here, but `GET /monitors` does not return incident details, so the built version shows only "Incident ongoing". The full details are on the detail page.)
   - A paused monitor's name, URL and numbers use muted colours.
   - "Last check" shows relative time ("20 s ago", "3 min ago") or "Never".
   - Rows sorted newest first, as the API returns them.
5. The page refetches every 30 seconds with `usePolling`.

### 4.3 Monitor detail (`/monitors/:id`)
Top to bottom:
1. Header.
2. "← All monitors" link in 13px `text-muted`.
3. Title row: monitor name h1 with the `StatusBadge` beside it, the URL under it in 13px mono, and a settings line "Every {n} min · timeout {n} s · expects {200 to 399 | code}". Action buttons on the right: Edit (secondary, links to edit page), Pause or Resume (secondary), Delete (danger).
4. `IncidentBanner`, only when an incident is open.
5. Four `StatTile`s: Uptime 24h, Uptime 7d, Avg response 24h, Checks 24h. Values in mono.
6. `ResponseTimeChart`.
7. Two cards side by side (wrapping on smaller screens, roughly 3 to 2 width ratio):
   - **Recent checks** table: Time, Result (Up in `accent`, Down in `danger`), Status, Response, Error (error codes in `danger-text`). Empty values show "none" in `text-muted`.
   - **Incidents** list: each item has a title ("Ongoing" in `danger-text`, or "Resolved · recovered" / "Resolved · paused" / "Resolved · url changed"), the duration on the right in mono, and a muted line with start (and end) time plus the cause.
8. Delete asks for confirmation with a simple dialog before calling the API ("Delete {name}? This also deletes its check history and incidents.").

### 4.4 Add monitor (`/monitors/new`) and Edit monitor (`/monitors/:id/edit`)
- Header, then a narrow container (max width 600px).
- "← All monitors" link (Edit links back to the monitor's detail page instead).
- Title "Add monitor" (or "Edit monitor") with a muted line: "Pulse checks the URL on your schedule and records every result. {count} of 10 monitors used." (the count part only on Add).
- Form card with: Name, URL (mono input), Check every (interval picker), then Timeout and Expected status code side by side in a 2 column grid (stacking on phones), then a divider and the buttons right aligned: Cancel (secondary) and "Create monitor" or "Save changes" (primary).
- Expected status code placeholder: "Any 200 to 399", helper: "Leave empty to accept any success or redirect".
- API validation errors map to fields using `details[].field`. `UNSAFE_URL` shows under the URL field: "This URL points to a private network address, which Pulse cannot check." `MONITOR_LIMIT_REACHED` shows as an `Alert` at the top of the form.

## 5. Responsive rules

- Design width is 1440px; the layout must also work at 390px (phone).
- Containers are fluid up to their max width. No fixed pixel widths on page roots.
- Under 640px, every page container and the header use 20px horizontal padding (instead of 32px, or 24px on the form and login pages), so tables and the chart have room on a phone. Card padding inside stays as in section 2.3.
- The response time chart shows three x axis labels under 640px (24h ago, 12h, Now) instead of five, so they don't overlap.
- Header items wrap. Title rows wrap so buttons drop under the title.
- Stat tile grids: 4 columns on desktop, 2 columns under 768px.
- Detail page bottom cards stack under each other on small screens.
- Tables scroll horizontally inside their card.
- Form 2 column grid becomes 1 column under 640px.

## 6. Accessibility rules

- Use real elements: `<button>` for actions, `<a>` or React Router `<Link>` for navigation, `<label>` for every input, `<fieldset>` and `<legend>` for the interval radios, `<table>` with `<th>` for tables.
- Icon-only elements need `aria-label`. Decorative SVGs get `aria-hidden="true"`. The chart gets an accessible description.
- Text colours in section 2.1 were chosen to keep readable contrast on the dark backgrounds. Do not use darker greys than `text-muted` for any readable text.
- Every interactive element has a visible focus style.
- The page `<title>` changes per page, for example "Dashboard · Pulse", "Price Comparison API · Pulse".

## 7. Formatting rules (`client/src/utils/format.js`)

| Value | Format | Example |
|---|---|---|
| Uptime | 2 decimal places with % | `98.61%` |
| Response time | whole number with ms | `156 ms` |
| Missing stat | text | `No data yet` |
| Relative time | seconds under a minute, then minutes, hours, days | `20 s ago`, `3 min ago`, `2 h ago` |
| Duration | minutes under an hour, then hours and minutes | `14 min`, `1 h 20 min` |
| Clock time | local time, 12 hour | `3:41 PM` |
| Older dates | short month and day with time | `Dec 18, 11:02 PM` |
| Missing value in tables | text | `none` |
