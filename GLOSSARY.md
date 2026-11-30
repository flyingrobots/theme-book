# theme-book

theme-book builds light and dark colour themes by rule, checks their contrast, and reads other people's stylesheets so it can do both for themes it did not build. This glossary names its concepts once, so the commands, flags, documents and code all use the same word for the same thing.

## Language

### Themes and modes

**Theme**:
A set of colours for an interface in both polarities, each colour chosen for a role.
_Avoid_: Palette (a different thing), colour scheme, skin

**Polarity**:
Which pole a colour, a surface, a mode or a palette belongs to: light or dark.
_Avoid_: Source (that is an input), mode (that is the tokens of one polarity), scheme, appearance

**Base polarity**:
The polarity a theme is built from: its base mode is solved from the seeds, and the other mode is derived from the base mode.
_Avoid_: Source mode, source polarity, primary mode, direction

**Mode**:
The colours of a theme for one polarity: its light mode or its dark mode.
_Avoid_: Scope, variant, side

**Seed**:
A colour given to theme-book as a starting point for a theme.
_Avoid_: Base colour, brand colour, input colour

**Palette**:
The seeds of one theme read together, the first as the primary and the rest as accents.
_Avoid_: Theme, swatch set, colours

**Preset**:
A named set of roles and the rules that fill them, such as `shadcn`, `semantic` or `slide-deck`.
_Avoid_: Template, target, format

**Mood**:
A named character that steers how a preset's rules choose colours, such as `muted`, `editorial` or `corporate`.
_Avoid_: Style, flavour, personality

**Generator**:
The method that spreads a palette into the chart colours, such as `oklch`, `poline` or `rampensau`.
_Avoid_: Engine, algorithm

**Book extension**:
A small file that changes some of one preset's rules for one site, naming the preset and its rules version.
_Avoid_: Plugin, override, fork, extension (alone)

**Rules version**:
The version of a preset's rules, separate from theme-book's own version.
_Avoid_: Preset version, schema version

**Recipe**:
The record of how a theme was built, enough to build the same theme again.
_Avoid_: Config, settings

### Roles and colours

**Role**:
A job a colour does in a theme, named by theme-book in its own `tb.` namespace (`tb.page`, `tb.page.ink`, `tb.action`).
_Avoid_: Token (that is a stylesheet's name), slot, variable, semantic colour

**Surface**:
A colour that ink sits on: the page, a raised card, an overlay, an action.
_Avoid_: Background, fill, backdrop

**Page**:
The main surface of a theme, behind everything else.
_Avoid_: Background, canvas, base

**Ink**:
The colour of text or marks drawn on a surface.
_Avoid_: Foreground, text colour, fg

**Accent**:
A palette colour after the primary, used for emphasis.
_Avoid_: Secondary colour, highlight colour

**Chart colour**:
One of a theme's colours for data series, numbered from 1.
_Avoid_: Series colour, data colour, chart-N

**Edge**:
The colour of a border, an input's border or a focus ring.
_Avoid_: Stroke, outline, line

### Contrast

**Pair**:
An ink and the surface it sits on, measured together.
_Avoid_: Combination, couple

**Contrast standard**:
The measure and threshold a theme is checked against: WCAG AA, WCAG AAA or APCA.
_Avoid_: Level, profile, mode

**Floor**:
The least contrast a pair must have in a mode for the theme to pass.
_Avoid_: Minimum, target, goal

**Advisory**:
A check that is reported but not required, so it never changes whether a theme passes.
_Avoid_: Warning, soft check, info

**Audit**:
A check of every pair in a theme against a contrast standard.
_Avoid_: Lint, scan, validation

**Fix**:
A proposed new colour for one failing pair, checked against the same standard before it is offered.
_Avoid_: Repair, correction, patch

### Reading other stylesheets

**Stylesheet**:
A CSS file that holds a theme as custom properties, whoever wrote it.
_Avoid_: Theme file, CSS theme

**Token**:
A custom property in a stylesheet, under the name its author gave it.
_Avoid_: Role (that is theme-book's name), variable, property

**Dialect**:
Reusable rules for turning one vocabulary's token names into roles, shipped with theme-book or written by a user.
_Avoid_: Mapping rules, adapter, profile, translation table

**Token map**:
One stylesheet's tokens, each with its colours in each mode and the role it fills, made from a dialect and approved before use.
_Avoid_: Mapping, map file, binding

**Approval**:
A person or an agent reviewing a token map and passing it on, which is what lets later commands use it.
_Avoid_: Confirmation, sign-off

**Role file**:
A theme's colours under theme-book's roles, made from a stylesheet and its token map.
_Avoid_: Canonical file, normalized theme, internal theme

**Extra token**:
A token a dialect gives no role but whose pair must still be checked, carried under its own name.
_Avoid_: Unmapped token (that one is only reported), orphan

**Source**:
A file a command reads: a stylesheet, a token map, a role file or a book extension.
_Avoid_: Input (in prose only, where it is fine), from, origin


### Showing themes

**Specimen**:
A picture of a theme as an interface, one panel per mode, each showing that mode's audit status, drawn by `theme-book specimen`.
_Avoid_: Preview, mockup, screenshot

**Substitution**:
A token a specimen draws in place of a shadcn token the stylesheet lacks, such as `surface` for `background`, or none, when the element is drawn as an unfilled dashed frame.
_Avoid_: Stand-in, fallback, alias

### The theme model

**Theme model**:
The declared rules theme-book builds and checks every theme by: its roles, each role's class, how each class moves between modes, and the floors, hierarchy and distinctness a theme must keep.
_Avoid_: Spec, schema (that is a file format), design system

**Role class**:
The kind of job a role does (surface, ink, muted ink, fill, fill ink, edge, focus or mark), which decides how its colour moves between modes and what it must contrast with.
_Avoid_: Role type, category, tier

**Move**:
How the colours of one role class change from one mode to the other, applied alike to every hue in that class.
_Avoid_: Transform, mapping, shift (alone)

**Hierarchy**:
An ordering a theme keeps within one mode, such as muted ink reading quieter than ink, or an edge quieter than the ink beside it.
_Avoid_: Ranking, priority

**Distinctness**:
How far apart the colours of a set must stay to be told apart, with typical colour vision and with a colour-vision deficiency.
_Avoid_: Separation, contrast (that is ink against a surface)

**Profile**:
The measured character of one mode of a theme, such as where its accents sit in lightness and how they spread, which a theme is compared against rather than against a fixed threshold.
_Avoid_: Signature, fingerprint, style
