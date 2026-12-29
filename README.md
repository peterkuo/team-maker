# Team Maker

Live site (pending initial GitHub Pages publication): `https://peterkuo.github.io/team-maker/` · [Browse all apps](https://peterkuo.github.io/webApps/)

An offline-first random team and group generator for classrooms, sports pick-up games, and workshops.

## Features

- **Balanced split by team count or group size**: Guarantees group sizes differ by at most `1` (preventing stranded 1-person remainder groups) and randomizes which groups receive extra slots.
- **Seeded captain distribution (`*` / `★`)**: Prefix or suffix `*` on strong players or team leads (for example `*Alex`) to distribute them evenly across groups via Web Crypto Fisher–Yates shuffling.
- **Keep-apart conflict solver**: Specify incompatible pairs in Advanced options; automatically finds a conflict-free assignment while preserving seed balance, or reports the minimum-conflict layout when mathematically over-constrained.
- **Zero roster persistence & clean export**: Participant names live strictly in tab memory (never stored in `localStorage` or shared URLs). Copy formatted plain-text rosters or export UTF-8 BOM CSV with spreadsheet formula protection.
- **18 languages & standalone offline HTML**: Full localization including RTL Arabic, installable PWA manifests, and portable `offline.html` (`Ctrl+S` / `⌘S`).

## Development

```sh
node tools/icons.mjs
node tools/manifests.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs tools/team.test.mjs
node tools/state-test.mjs
node tools/preview.mjs
```

## Author & License

I write under the pen name TaiOne, which sounds like Taiwan. If these little tools make your day a bit easier, I hope they’ll bring Taiwan a little closer to your heart.

[MIT License](LICENSE) · [Product Story](docs/PRODUCT-STORY.md) · [Handoff](docs/HANDOFF.md)
