# Typography System (Current Runtime)

This guide now matches the font stack actually used in runtime UI screens.

## Core Stack
- `Display / Heading`: `Visual-Semibold`, exposed as `var(--font-display)` and rendered as `Visual`
- `Body / Editorial`: `AcrylicOrtho-Regular`, exposed as `var(--font-main)` and `var(--font-body)`
- `UI / Caption / Controls`: `AcrylicPseudo-Regular`, exposed as `var(--font-ui)`
- Shared OpenType features: `var(--font-features) = 'liga' on, 'kern' on`

`StatesRoundedWeb-Book` is no longer the active runtime UI face. It may remain in the repository as a legacy asset, but it is not the system source of truth.

## Runtime Tokens

These tokens are set in runtime and should be treated as canonical:

| Token | Runtime Value | Purpose |
|---|---|---|
| `--font-main` | `AcrylicOrtho-Regular` | Main app family fallback |
| `--font-body` | `AcrylicOrtho-Regular` | Body text, editorial copy |
| `--font-ui` | `AcrylicPseudo-Regular` | Controls, meta, labels, captions |
| `--font-display` | `Visual` | Headlines, section titles, hero display |
| `--font-features` | `'liga' on, 'kern' on` | Shared OpenType behavior |
| `--type-tracking-normal` | `-0.003em` | General text tightening |
| `--type-tracking-ui` | `-0.008em` | UI density / control text |
| `--type-tracking-caption` | `-0.0045em` | Small metadata / notes |
| `--body-letter-spacing` | `-0.0018em` | Long-form reading rhythm |
| `--control-letter-spacing` | `-0.0052em` | Controls and utility text |

Runtime source:
- [App.tsx](/Users/daniel/Documents/prototulkitdemo/src/app/App.tsx#L494)
- [index.css](/Users/daniel/Documents/prototulkitdemo/src/styles/index.css#L25)

## Role Tokens

| Role | Family Token | Weight / Cut | Size / Leading | Tracking |
|---|---|---:|---|---|
| Display | `var(--font-display)` | semibold | `clamp(2.5rem, 3.8vw, 4rem)` / `0.94` | `-0.028em` |
| Heading | `var(--font-display)` | semibold | fixed by level | `-0.016em` |
| Body | `var(--font-body)` | regular | fixed by level | `var(--body-letter-spacing)` |
| Editorial Lead | `var(--font-body)` | regular | larger body style | `var(--body-letter-spacing)` |
| Caption | `var(--font-ui)` | regular | `0.75rem / 1.45` | `var(--type-tracking-caption)` |
| UI | `var(--font-ui)` | regular | `0.8125rem / 1.35`, `0.9375rem / 1.35` | `var(--type-tracking-ui)` |

## Application Map

| Surface | Required Roles |
|---|---|
| Home hero phrase | `Display` |
| Home action labels | `UI` |
| Tools landing headline | `Display` |
| Tools landing descriptions | `Body` |
| Tool chrome, sliders, utility labels | `UI` |
| Tool panel section headings | `Heading` |
| Archive list titles | `Heading` |
| Archive list summaries | `Body` |
| Archive metadata, figure notes, read time | `Caption / UI` |
| Archive article title | `Heading` |
| Archive article summary + story paragraphs | `Body / Editorial Lead` |
| Archive references / source rows | `Caption / UI` |
| Ideas brief title | `Heading` |
| Ideas prompt, objective, constraints | `Body` |
| Ideas filters, menus, effect suggestions | `UI` |

## Rhythm + Microtype
- Baseline rhythm: `--type-baseline = 4px`
- Reading measure: `.measure-reading` (`~68ch`), `.measure-editorial` (`<=75ch`)
- Microtype class: `.type-flow` should preserve `text-wrap: pretty`, hyphenation, and stable paragraph rhythm
- Text normalization in UI content should continue to use [`microtypography.ts`](/Users/daniel/Documents/prototulkitdemo/src/app/lib/microtypography.ts)

## Lock
- Do not reintroduce `StatesRoundedWeb-Book` as the default runtime UI family unless the codebase is explicitly migrated back
- Do not mix Acrylic and non-system UI faces inside the same surface
- If runtime tokens change in [App.tsx](/Users/daniel/Documents/prototulkitdemo/src/app/App.tsx#L494) or [index.css](/Users/daniel/Documents/prototulkitdemo/src/styles/index.css#L25), update this guide in the same change
