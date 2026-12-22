# Real-world record designs

Designs that set real paper-airplane records, encoded in the benchmark's fold format so they can be flown and scored next to the reference, search and model designs. `bench/make-showcase.mjs` flies every `*.json` file here.

These are encodings, not measured replicas. Each file's `reasoning` says how its folds map to the published instructions and where the format forced an approximation.

## Suzanne (`suzanne.json`)

John Collins designed it and Joe Ayoob threw it: 69.14 m (226 ft 10 in) in February 2012, the Guinness distance record at the time. The record has since been broken.

Source: Collins, "World's Best Paper Airplane", Make: (2020), https://makezine.com/projects/worlds-best-paper-airplane/. The crease positions come from the step diagrams. They follow exactly from the folds (45° reference diagonals, edge-to-diagonal flaps, a fold through their crossing, corners to the centre).

Approximations:
- **Fuselage depth:** measured from the published side photo at about 7 mm at the nose and about 50 mm at the tail. It is capped at the 45 mm keel limit.
- **Tape:** the 16 tape strips are modelled as a sealed spine.
- **Dihedral:** 12° per side, read from Collins's 155–165° gauges.
- **Trim:** reflex 0. The scores barely changed across reflex 0–5, and 0 was best on World-Record Distance.

## Not encoded

- **Ken Blackburn's time-aloft glider (27.6 s, 1998):** the published diagram has 15 folds, including about eight rolled nose folds, and the benchmark allows 12. A shortened version would not be his design.
- **The 2022 distance record planes (South Korea, 77.13 m; Boeing engineers' Mach 5, 88.3 m):** no published fold instructions were found.

## Approximate versions in `sim/baselines.json`

Suzanne, Mach 5, Sky King and Nakamura Lock are also reference planes in `sim/baselines.json`. Their fold positions have no recorded source, so treat them as approximations of the named planes. The showcase uses the `suzanne.json` here instead of the baseline Suzanne, so the plane appears once.
