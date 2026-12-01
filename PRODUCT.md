# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

A passenger in Hong Kong, often on a phone, who is not a developer. They open a public page, set where they are and where they are going, and need the next trip they can still walk to. They will not run local commands or read code.

## Product Purpose

HK Smart Transit is a no-ads PWA that shows the fastest KMB, LWB, Citybus, MTR, or green-minibus trip the passenger can still catch, with the route, the stops, the walk, and any warning on the same page.

Success means a non-coder can open a public HTTPS page and visually check the map, the selected route, and the warning tags.

## Positioning

A trip is kept only when the live ETA is still reachable on foot. Missing ETAs are dropped. There is no timetable fallback and no advertising.

## Operating Context

The passenger uses the page outdoors or on the way to a stop. The review copy of this phase is the public preview. Origin starts as the live location when the browser can provide one. Destination search remembers recent and bookmarked places on the device. When the generated stop index is absent, bus and green-minibus stops still come from the committed Central–Admiralty sample. Heavy rail uses the public MTR station network and live next-train times. If those live calls fail, the page falls back to the labeled sample times for Central and Admiralty.

## Capabilities and Constraints

- Choosing a route shows its stops, walking time, and warnings on the planner. There is no separate departure screen.
- Plan and departure times refresh every 30 seconds. Live operator requests are debounced, cached, and capped. A full city sync and a city-wide live crawl are out of scope.
- Warning tags stay: Hurry when the ETA is inside the 2-minute window; May be full when a green minibus is boarded after stop sequence 1 or the live remarks say it is full; Delayed when the MTR feed marks the train delayed.
- Walk time uses street circuity 1.35. That constant stays.
- User-facing copy is plain language and never shows developer commands.
- The generated full index, secrets, and env files are not committed. `data/transit/demo-index.json` stays the fallback.

## Brand Commitments

The name is HK Smart Transit. The interface is a minimal, no-ads transit tool: Public Sans, the existing blue and slate palette, and orange only for hurry and warning. No marketing hero and no Lexend Mega.

## Evidence on Hand

The committed sample in `data/transit/demo-index.json` is Central to Admiralty, with sample departures. Do not invent live operator results when that sample is what the page is using. Say that the times are sample times for Central and Admiralty. A live answer can still be limited to that bus corridor; say so, and do not pretend a city-wide bus comparison was made.

## Product Principles

- Show the next thing the passenger must do, in one glance.
- Never invent a departure when the live time is missing.
- Warn in words, not by color alone.
- Stay quiet: no ads, no developer instructions, no extra chrome.
- A short phone screen must still show both ends of the trip.

## Accessibility & Inclusion

The page is used one-handed on a phone, including in bright daylight and in the dark. Touch targets stay at least 44px, text contrast stays at least 4.5:1, and motion respects reduced-motion preferences.
