# Design

What Open Co-Audit looks like, and why. Values live in `apps/simulator/src/style.css` and `theme.ts`; this page holds the reasons.

## The idea

**Security printing.** Banknotes, passports and treaties have carried engraved line work for two centuries, because a pattern that is hard to redraw shows tampering at a glance. That is what this project is about, so that is what it looks like.

- **The seal.** Every evidence record draws a guilloche rosette from its own SHA-256. Change the record and the seal changes; break the chain and it splits and misregisters.
- **The band.** The ring around the globe is drawn from the newest hash in the log. It redraws as evidence arrives and breaks when the log does.
- **The engraved globe.** Land is cut from parallel lines. Party countries are cut in party ink.
- **The model.** Facilities are matte white architect's models, lit from one side. They are plans of an idea, and they should look like it.

## The mark

Two open rings that interlock, each with the other's dot at its centre: each party's inspector inside the other's house. It also reads as a pair of eyes. That is intended. File: `apps/simulator/public/mark.svg`.

Line: **Two parties. One stack. Inspectors in both.**

## Colour

| Name | Value | Job |
|---|---|---|
| Ink | `#12261f` | Text, primary actions |
| Security paper | `#e4ece5` | Ground |
| Sheet | `#f4f8f3` | Panels |
| Blue ink | `#2447b8` | United States |
| Magenta ink | `#9c1f63` | China. The two inks of an aeronautical chart |
| Vermilion | `#b8330c` | Something is wrong. Nothing else uses it |
| Telemetry ramp | paper to vermilion | A rack's reading. Amber is doubt, vermilion crosses the alert line |

Blue and magenta name parties, never good and bad. No state is shown by colour alone: findings and alerts carry words.

One theme, light. People read this at a desk, share it on a projector, and print it.

## Type

**Archivo**, one variable family. Headings run wide and heavy, like the engraved capitals on a certificate; everything else runs at normal width. **Martian Mono** for hashes only.

## Rules

1. The map or the floor owns the screen. Panels sit flush at the edges, not floating on top.
2. Motion shows a change of state: a person walks to a rack, a flight crosses, a site with an alert pulses. Reduced motion removes all of it.
3. Buttons say what will happen, who does it and how long it takes.
4. Write as the rest of the repository does: plain, short, no em or en dashes.
5. If it is invented, say so near it.
