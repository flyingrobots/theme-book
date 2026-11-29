// Notes for the theme-survey talk, keyed by each slide's data-label (press s in the deck).
type Note = string | { text: string; more?: { label: string; href: string; desc?: string }[] };

const SURVEY = "https://github.com/flyingrobots/theme-book/blob/main/docs/topics/theme-survey/README.md";

export const notes: Record<string, Note> = {
  "Title": "A study of the 50 most-installed light and 50 most-installed dark VS Code themes in the Visual Studio Marketplace, snapshot of 2026-11-29. Every number is computed in the page from the committed data; hover any mark.",
  "Contents": "Four parts: what the field converged on, whether your theme is any good, a specimen book of the colours themselves, and what the findings mean for theme-book, for its contributors.",
  "Goals": "The audience wants three answers: is my theme readable, what does it miss, what should I look at instead. The talk answers each with a measurement, not a taste.",
  "Part 1": "Part 1 is the researcher's view: convergence, method, lightness, contrast, attention, families.",
  "The average theme": {
    text: "The hook. The code cycles through twelve real themes, then settles on the median: each token's colour is the median in OKLab across the 50 dark themes. Switch to Light for the light median. Point at how plausible it looks: that is the convergence. Hover a swatch for how far the themes sit from the median.",
    more: [{ label: "The theme survey", href: SURVEY, desc: "Selection rules and every committed colour" }],
  },
  "The Marketplace": "Bubble area is total installs. Regroup by polarity, by named family (from the theme's name) or by the OKLCH hue family of its keyword colour; repaint by page or keyword colour. A few giants hold most installs.",
  "Method": {
    text: "One theme per extension per polarity, so a pack of 50 recolourings counts once; near-clones (within OKLab 0.03 on every colour) are dropped. Scopes are resolved by TextMate precedence with ancestors, so a `source.python keyword.control` rule does not stand in for `keyword.control`. Only `tokenColors` are read: 26 of 100 themes define `semanticTokenColors`, and VS Code's semantic colours vary by language server, so they are left out. The HSL chart shows why lightness must be measured in OKLCH: six colours at HSL 50% range from about 0.45 to 0.97 in perceived lightness.",
    more: [{ label: "The theme survey", href: SURVEY }],
  },
  "Lightness map": "Each tile is one theme's editor background, painted its own colour and stacked in its OKLCH lightness bin (0.02 wide). The mid-grey panel lets black and white tiles both read without borders. Dark themes cluster at L 0.18 to 0.30; one uses pure black. The tall column at the right is the light themes that use pure #ffffff. Hover a tile for its chroma and hue.",
  "Luminance horizon": "Each column is one theme; each block a surface at its lightness; the outlined block is the editor. In the median dark theme the sidebar sits 0.02 darker than the editor, the current line 0.04 lighter, and the activity bar at the same lightness.",
  "VS Code defaults": "VS Code's own themes, from microsoft/vscode at tag 1.148.0, measured exactly like the Marketplace themes. The default dark theme's comments sit at Lc 43, below the survey's 45; its line numbers below 30 too. The light defaults are pure white pages with comfortable comments. The gap is not a Marketplace habit alone: the editor ships it.",
  "APCA audit": {
    text: "Every dot is a theme. The lines are this survey's cutoffs for comparing themes, in APCA |Lc|: 60 for body text, 45 and 30 for comments, 30 for line numbers. They are not APCA's thresholds, which depend on font size and weight and ask more of body text. Body text mostly clears the cutoff; dark themes' comments and line numbers mostly do not.",
    more: [{ label: "APCA", href: "https://git.apcacontrast.com/", desc: "The Accessible Perceptual Contrast Algorithm" }],
  },
  "Metric flip": { text: "The same 100 themes, measured two ways. Each dot is a theme's weakest syntax accent on its own page. WCAG 2 says dark themes' accents are stronger; APCA says light themes' are. WCAG 2 overrates light marks on dark pages, which is why the deck reads both and leads with APCA. Suggested, and checked against this data, in review.", more: [{ label: "APCA in a nutshell", href: "https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell" }] },
  "Contrast matrix": "Rows are themes in install order, columns are token categories. A cell fades in proportion to how far its token falls below Lc 60. Look for the faded comment column in the dark half.",
  "Attention budget": "Keywords and storage words get the most chroma; variables, properties and punctuation get the most contrast with little colour. Bubble size is the category's share of the sample's characters. Seven themes make punctuation louder than body text.",
  "Hue allocation": "Counted over all 100 themes: strings mostly go green, keywords violet or pink, functions blue. Neutral means OKLCH chroma under 0.04: an uncoloured token.",
  "Families": "The colour-distance tree (average linkage on page, text, comment and eight syntax colours in OKLab) split top-down until no family holds more than 12 themes; the family count follows from that rule. Each card is named after its most-installed member and shows each member's palette strip. Loners are themes that rule leaves on their own; they are not shown to be unlike every other theme. Looking alike is not descent: the data has no history.",
  "Dark to light": "Each cell is split, dark left and light right. Top row: the median of each role over 50 dark and 50 light themes, with the change in OKLCH lightness. Below: the 21 extensions that ship both a dark and a light theme in the top 50. Surfaces and text flip; syntax colours darken a little; error red barely moves.",
  "Part 1 recap": "Four takeaways. Next: the audience's questions.",
  "Part 2": "Part 2 answers: is my theme readable, what does it miss, what should I look at instead.",
  "Where is my theme": "Find your theme by name, or drag a box to list the themes inside it. Across is body-text readability in APCA; up is accent chroma or a warmth index (chroma-weighted cosine of accent hue against 70°). Dot fill is the page, ring is the keyword colour.",
  "Hall of shame": "Anonymized by rank band; every number is real and the explorer has the names. Four failures: unreadable comments, invisible line numbers, punctuation louder than code, and errors that share the hue of strings.",
  "Light vs dark": {
    text: "The paired dots compare median APCA Lc for dark and light themes. The research: Piepenbrock et al. (2013) found a positive-polarity (dark on light) advantage in proofreading and acuity for younger and older adults; their 2014 paper found it largest for small characters and attributed it to luminance and pupil size. That argues for a bright light page, not against one, so this deck makes no claim that pure white is worse. The studies did not vary room lighting.",
    more: [
      { label: "Piepenbrock et al. 2013, Ergonomics 56(7)", href: "https://www.tandfonline.com/doi/abs/10.1080/00140139.2013.790485" },
      { label: "Piepenbrock et al. 2014, Human Factors", href: "https://journals.sagepub.com/doi/abs/10.1177/0018720813515509" },
    ],
  },
  "Colour vision": "Simulation at full severity (dichromacy) with culori's Machado et al. (2009) filters. A red link joins two syntax colours that become nearly identical (OKLab distance under 0.05). Most themes merge at least one pair; with typical vision only eight do.",
  "Hidden gems": "Score = min(body Lc, 90) + min(comment Lc, 60) − 15 per merged colour-vision pair: this survey's weighting, not a measure of reading performance. A gem ranks 30th to 50th in its polarity, is not bundled, keeps comments at Lc 30 or more, and scores above the median of its polarity's top five. The table is computed live from the data.",
  "Launch and installs": "One point per extension: its first Marketplace publish date against its total installs on 2026-11-29. The Marketplace does not publish install history, so there are no curves.",
  "Part 2 recap": "Three takeaways for the room.",
  "Part 3": "Part 3 is the specimen book: the same data, for lingering.",
  "Polar atlas": "Every syntax colour of every theme by OKLCH hue (angle) and chroma (radius), on the median page of its polarity. Dot size is the token's share of the sample. The expected blue-violet gravity well is not in this data: among dark themes' coloured accents, violet (55), green (53), blue (49), pink (44) and red (43) are close to even.",
  "Install sunburst": "Click a ring to zoom. Inner ring: whether an extension ships a dark theme, a light one, or both. Middle: the hue family of its keyword colour. Outer: each extension, sized by its installs, counted once. Bundled themes are left out because their installs follow a language tool, not a theme choice.",
  "Barcodes": "Each stripe is the sample read top to bottom, each token a sliver as tall as its length, in the theme's colour. Dark themes first.",
  "Ghost code": "The function with its letters removed: every token a pill of its width and colour on the theme's page.",
  "Explorer": "Pick any of the 100 themes: the sample repaints in its colours and the numbers update. Type to filter.",
  "Part 4": "What the survey means for theme-book: the theme model, declared explicitly, and how it runs.",
  "The theme model": { text: "Every theme-book role belongs to one role class, and the class decides how it moves between modes and what it must contrast with. This is the declaration on theme-book's theme-model page, where every rule names its evidence and whether theme-book follows it today.", more: [{ label: "The theme model", href: "https://github.com/flyingrobots/theme-book/blob/main/docs/topics/theme-model/README.md" }] },
  "Moves": "Radix's 25 chromatic scales, each designed in light and dark. Surfaces (steps 1 to 5) fall most, borders (6 to 8) part of the way, the solid fill (9) not at all, and text (11, 12) rises. The move depends on the class, and barely on the hue: each whisker is the range across 25 hues.",
  "Floors and checks": "The declared checks and where theme-book stands today. Fills keeping their colour, floors in both measures, hierarchy and distinctness are the changes the survey argues for.",
  "Declared in design-book": { text: "ADR 0003, accepted on 2026-11-29 and not yet built: one versioned declaration, compiled into design-book rules (with registered functions for moves, dual floors and distinctness) and read by the audit. Today the derived moods compute colours in TypeScript and write fixed values into the book, so the book cannot explain them.", more: [{ label: "ADR 0003", href: "https://github.com/flyingrobots/theme-book/blob/main/docs/adr/0003-declare-the-theme-model-and-evaluate-it-in-design-book.md" }] },
  "Fix": "The payoff. One real theme, one declared rule: comments, as muted ink, must clear 4.5:1 and Lc 60 and stay quieter than body text. The search moves only lightness, so the comment keeps its blue-violet. WCAG rated the shipped comment 3:1, nearly acceptable; APCA rated it Lc 25, and APCA set how far it had to move. Everything else in the theme is untouched.",
  "Rubric": "The 30-second rubric. Each item maps to a slide: comments and line numbers (APCA audit), body text (APCA audit, with APCA's own size and weight guidance), punctuation (attention budget), errors (hall of shame), colour vision (triptych). Only measured items are on it.",
  "Explore": { text: "The QR code opens the survey page in theme-book.", more: [{ label: "The theme survey", href: SURVEY }] },
  "Summary": "One sentence: the top themes agree on more than their names suggest and fail in the same few places. The next step for theme-book is the declared theme model (ADR 0003): moves by role class and floors in WCAG and APCA.",
};
