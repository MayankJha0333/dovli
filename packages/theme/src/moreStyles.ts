// The second set of page styles: kinds of page (a journal, a brief, a recipe) and moods (sand,
// slate, ember). All artwork is CSS gradients and tiny inline SVGs, like the first set.

import { svg } from "./art";
import type { PageStyle } from "./pageStyles";

/** Repeats one shape at the given [x, y, turn, size] places. */
const scatter = (shape: string, at: [number, number, number, number][]) =>
  at.map(([x, y, turn, size]) => `<g transform='translate(${x} ${y}) rotate(${turn}) scale(${size})'>${shape}</g>`).join("");

const mapleish = "M0-10 3-4 9-6 6 0 10 3 3 4 2 10 0 6-2 10-3 4-10 3-6 0-9-6-3-4Z";
const autumnLeaves = svg(
  `<g fill='#b3401f'>${scatter(`<path d='${mapleish}'/>`, [[24, 28, -25, 1.2], [112, 96, 40, 0.9]])}</g><g fill='#d9822b'>${scatter(`<path d='${mapleish}'/>`, [[96, 22, 15, 0.8], [40, 108, -50, 1.1]])}</g><g fill='#8a5a1f'>${scatter("<ellipse rx='4' ry='9'/>", [[70, 62, 55, 1], [128, 140, -30, 0.8]])}</g>`,
  150,
  150,
  "opacity='0.7'",
);

const fronds = (() => {
  let leaves = "";
  for (let i = 0; i < 9; i++) {
    const y = 20 + i * 13;
    const w = 26 - i * 2;
    leaves += `<path d='M0 ${y}q${-w} -2 ${-w - 8} -16q${w - 4} 0 ${w + 8} 16Z'/><path d='M0 ${y}q${w} -2 ${w + 8} -16q${-w + 4} 0 ${-w - 8} 16Z'/>`;
  }
  const frond = `<g fill='#4f7a52'>${leaves}</g><path d='M0 8V150' stroke='#6d9a6b' stroke-width='1.6'/>`;
  return svg(scatter(frond, [[50, 30, -32, 1], [190, 120, 28, 0.8], [230, -30, 152, 0.9]]), 260, 260, "opacity='0.55'");
})();

const stalk = "<path d='M0 0v-46' stroke='#6f8a5a' stroke-width='1.4'/><g fill='#8264bd'><ellipse cy='-48' rx='3' ry='5'/><ellipse cx='-3' cy='-40' rx='2.6' ry='4.5' transform='rotate(-30 -3 -40)'/><ellipse cx='3' cy='-36' rx='2.6' ry='4.5' transform='rotate(30 3 -36)'/><ellipse cx='-3' cy='-30' rx='2.4' ry='4' transform='rotate(-30 -3 -30)'/><ellipse cx='3' cy='-26' rx='2.4' ry='4' transform='rotate(30 3 -26)'/></g>";
const lavenderField = svg(
  scatter(stalk, [[10, 92, -8, 1], [28, 96, 5, 0.8], [46, 90, -3, 1.15], [66, 98, 9, 0.9], [86, 90, -10, 1.05], [104, 96, 3, 0.75], [120, 92, -5, 0.95]]),
  132,
  92,
);

const snow = svg(
  `<g fill='#fff'>${[[14, 20, 2.6], [58, 8, 1.4], [96, 34, 3.2], [36, 58, 1.8], [118, 78, 2], [72, 92, 2.8], [18, 110, 1.5], [104, 124, 1.2], [52, 136, 2.2], [132, 14, 1.6]]
    .map(([x, y, r]) => `<circle cx='${x}' cy='${y}' r='${r}'/>`)
    .join("")}</g>`,
  144,
  144,
);

const slice = "<circle r='17' fill='#f7c531'/><circle r='14' fill='#fff6cf'/><g fill='#f9d548'>" + Array.from({ length: 8 }, (_, i) => `<path d='M0 0L-4-12Q0-14 4-12Z' transform='rotate(${i * 45})'/>`).join("") + "</g>";
const citrusSlices = svg(
  scatter(slice, [[30, 30, 12, 1], [108, 96, -20, 1.25]]) + `<g fill='#6d9b3a'>${scatter("<ellipse rx='5' ry='11'/>", [[100, 24, 48, 1], [28, 104, -40, 1]])}</g>`,
  140,
  136,
);

const shore = svg(
  "<path d='M0 40q50-14 100 0t100 0 100 0 100 0v100H0Z' fill='#7cc3c9'/><path d='M0 66q50 12 100 0t100 0 100 0 100 0v74H0Z' fill='#fff' opacity='.75'/><path d='M0 78q50 12 100 0t100 0 100 0 100 0v62H0Z' fill='#e7cfa4'/>",
  400,
  140,
  "preserveAspectRatio='none'",
);

const skyline = svg(
  "<path d='M0 120V70h26V48h30v30h18V30h34v50h22V58h28v22h20V20l18-12 18 12v62h26V52h30v28h20V40h36v40h24V62h26v18h24v40Z' fill='#160d22'/><g fill='#ffcf7a'><rect x='82' y='42' width='4' height='5'/><rect x='94' y='56' width='4' height='5'/><rect x='206' y='34' width='4' height='5'/><rect x='220' y='52' width='4' height='5'/><rect x='308' y='52' width='4' height='5'/><rect x='36' y='60' width='4' height='5'/><rect x='268' y='64' width='4' height='5'/></g>",
  400,
  120,
  "preserveAspectRatio='none'",
);

const deco = svg(
  "<g fill='none' stroke='#c9a85c' stroke-width='1.2' stroke-opacity='.45'><path d='M0 60a40 40 0 0 1 80 0M10 60a30 30 0 0 1 60 0M20 60a20 20 0 0 1 40 0M30 60a10 10 0 0 1 20 0'/><path d='M-40 30a40 40 0 0 1 80 0M-30 30a30 30 0 0 1 60 0M-20 30a20 20 0 0 1 40 0M40 30a40 40 0 0 1 80 0M50 30a30 30 0 0 1 60 0M60 30a20 20 0 0 1 40 0'/></g>",
  80,
  60,
);

const bauhaus = svg(
  "<circle cx='60' cy='60' r='60' fill='#d8432f'/><path d='M240 0h120v120Z' fill='#1f4fa8'/><rect x='150' width='60' height='60' fill='#e8b422'/><path d='M0 300a90 90 0 0 1 180 0Z' fill='#1f4fa8'/><rect x='290' y='200' width='110' height='28' fill='#1c1c1c'/><circle cx='330' cy='300' r='52' fill='#e8b422'/><path d='M0 170h56v56Z' fill='#1c1c1c'/>",
  400,
  300,
  "preserveAspectRatio='xMidYMid slice'",
);

const cork = svg(
  `<g>${Array.from({ length: 60 }, (_, i) => `<circle cx='${(i * 47) % 120}' cy='${(i * 83 + i * i) % 120}' r='${0.8 + (i % 3) * 0.7}' fill='${i % 2 ? "#7d5a34" : "#e3c397"}' opacity='.6'/>`).join("")}</g>`,
  120,
  120,
);
const pinned = svg(
  "<g transform='rotate(-7 70 70)'><rect x='26' y='30' width='86' height='96' fill='#fbf8f2'/><rect x='34' y='38' width='70' height='62' fill='#7fa7a0'/></g><g transform='rotate(6 330 90)'><rect x='296' y='46' width='80' height='90' fill='#fbf8f2'/><rect x='304' y='54' width='64' height='58' fill='#d98b6a'/></g><g transform='rotate(4 60 240)'><rect x='18' y='208' width='92' height='64' fill='#f4dc7a'/></g><g transform='rotate(-5 338 240)'><rect x='300' y='206' width='76' height='76' fill='#b7b2dd'/></g><g fill='#c0392b'><circle cx='72' cy='36' r='6'/><circle cx='334' cy='52' r='6'/><circle cx='64' cy='214' r='6'/><circle cx='338' cy='212' r='6'/></g>",
  400,
  300,
  "preserveAspectRatio='xMidYMid slice'",
);

const paperGrain = (alpha: number) =>
  svg(
    `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.7' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .25  0 0 0 0 .18  0 0 0 0 .08  0 0 0 ${alpha} 0'/></filter><rect width='100%' height='100%' filter='url(#n)'/>`,
    200,
    200,
  );

export const MORE_STYLES: PageStyle[] = [
  // Writing
  {
    id: "journal", name: "Journal", group: "writing", tags: "diary leather brown private daily handwriting",
    backdrop: `${paperGrain(0.35)}, linear-gradient(90deg, transparent 0 22px, rgba(255,225,180,.35) 22px 23px, transparent 23px), radial-gradient(ellipse at 40% 20%, #8a5636, transparent 70%), #5c3620`,
    paper: "#fbf4e6", ink: "#33241a", accent: "#8a4b22", title: "hand",
  },
  {
    id: "letter", name: "Letter", group: "writing", tags: "airmail post envelope correspondence red blue",
    backdrop: "linear-gradient(#f1ead9, #f1ead9) 50% 50% / calc(100% - 28px) calc(100% - 28px) no-repeat, repeating-linear-gradient(135deg, #c8423b 0 14px, #f7f1e3 14px 28px, #2f5597 28px 42px, #f7f1e3 42px 56px)",
    paper: "#fffdf7", ink: "#1f2740", accent: "#2f5597", title: "editorial",
  },
  {
    id: "manuscript", name: "Manuscript", group: "writing", tags: "parchment old book draft story novel sepia",
    backdrop: `${paperGrain(0.55)}, radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(110,70,20,.45)), #d8c193`,
    paper: "#f6ecd4", ink: "#32220f", accent: "#7d3a1c", title: "italic",
  },
  {
    id: "typewriter", name: "Typewriter", group: "writing", tags: "grey desk draft mono retro keys script",
    backdrop: `${paperGrain(0.25)}, repeating-linear-gradient(180deg, transparent 0 22px, rgba(40,40,40,.07) 22px 23px), linear-gradient(180deg, #b9b6ae, #99968e)`,
    paper: "#f4f2ec", ink: "#242320", accent: "#9d2f24", title: "mono",
  },
  {
    id: "ricepaper", name: "Rice Paper", group: "writing", tags: "japan zen calm red sun minimal haiku",
    backdrop: `${paperGrain(0.28)}, radial-gradient(circle at 93% 16%, #c7432e 0 58px, transparent 59px), linear-gradient(180deg, #efe9db, #e4dcc8)`,
    paper: "#fcfaf3", ink: "#22201c", accent: "#b03a27", title: "editorial",
  },
  // Work
  {
    id: "brief", name: "Brief", group: "work", tags: "business project proposal clean navy minimal",
    backdrop: "linear-gradient(#e5533d, #e5533d) 0 0 / 100% 6px no-repeat, linear-gradient(180deg, #1d2a44 0 220px, #e9ebef 220px)",
    paper: "#ffffff", ink: "#151b29", accent: "#b93a27", title: "geometric",
  },
  {
    id: "changelog", name: "Changelog", group: "work", tags: "release notes version log timeline updates developer",
    backdrop: "radial-gradient(circle at 34px 30px, #2f8f5b 0 6px, transparent 7px) 0 0 / 100% 96px, linear-gradient(90deg, transparent 0 33px, #a9b7ae 33px 35px, transparent 35px), linear-gradient(180deg, #eef2ef, #e0e7e2)",
    paper: "#ffffff", ink: "#18221d", accent: "#1d7a49", title: "mono",
  },
  {
    id: "study", name: "Study Note", group: "work", tags: "graph squared grid school maths science lecture class teal",
    backdrop: "linear-gradient(rgba(20,120,120,.16) 1px, transparent 1px) 0 0 / 20px 20px, linear-gradient(90deg, rgba(20,120,120,.16) 1px, transparent 1px) 0 0 / 20px 20px, #eef6f3",
    paper: "#fefffe", ink: "#132523", accent: "#0f7470", title: "humanist",
  },
  {
    id: "ledger", name: "Ledger", group: "work", tags: "accounts budget finance money green lines table",
    backdrop: "linear-gradient(90deg, transparent 0 48px, rgba(190,60,50,.45) 48px 49px, transparent 49px 53px, rgba(190,60,50,.45) 53px 54px, transparent 54px), repeating-linear-gradient(180deg, #e3efdc 0 26px, #d2e5cb 26px 52px)",
    paper: "#fbfdf6", ink: "#17281a", accent: "#2c6a34", title: "slab",
  },
  {
    id: "boardroom", name: "Boardroom", group: "work", tags: "meeting report formal pinstripe navy gold",
    backdrop: "repeating-linear-gradient(90deg, rgba(255,255,255,.08) 0 1px, transparent 1px 16px), linear-gradient(170deg, #263655, #111a2e)",
    paper: "#fbfaf7", ink: "#141c2e", accent: "#7a5b14", title: "editorial",
  },
  {
    id: "moodboard", name: "Moodboard", group: "work", tags: "cork pins ideas inspiration collage design board",
    backdrop: `${pinned} center / cover no-repeat, ${cork}, #bf9463`,
    paper: "#fdfcf9", ink: "#241f1a", accent: "#a8432a", title: "geometric",
  },
  {
    id: "terminal", name: "Terminal", group: "work", tags: "code hacker console black green developer dark",
    backdrop: "repeating-linear-gradient(180deg, rgba(90,255,140,.06) 0 1px, transparent 1px 4px), radial-gradient(ellipse at 50% 0%, #0f2a18, #030805 70%)",
    paper: "#0b110d", ink: "#d6f5dc", accent: "#52e07c", title: "mono", dark: true,
  },
  // Nature
  {
    id: "botanical", name: "Botanical", group: "nature", tags: "fern dark green plants garden leaves",
    backdrop: `${fronds}, linear-gradient(165deg, #17372b, #0b2018)`,
    paper: "#f8f6ec", ink: "#14281d", accent: "#1f6244", title: "editorial",
  },
  {
    id: "lavender", name: "Lavender Field", group: "nature", tags: "purple flowers provence calm wellness",
    backdrop: `${lavenderField} bottom / 132px 92px repeat-x, linear-gradient(180deg, #f3eefb, #ded2f1 70%, #c9bbe4)`,
    paper: "#fdfcff", ink: "#2a2140", accent: "#6942b8", title: "humanist",
  },
  {
    id: "shoreline", name: "Shoreline", group: "nature", tags: "beach sea sand coast holiday summer travel",
    backdrop: `${shore} bottom / 100% 42% no-repeat, linear-gradient(180deg, #bfe3ee, #e4f2f1)`,
    paper: "#fefcf8", ink: "#15303a", accent: "#0d6d85", title: "geometric",
  },
  {
    id: "autumn", name: "Autumn", group: "nature", tags: "fall leaves orange harvest october",
    backdrop: `${autumnLeaves}, linear-gradient(170deg, #f1dcb4, #ddb077)`,
    paper: "#fffaf1", ink: "#33200f", accent: "#a34514", title: "slab",
  },
  {
    id: "snowfall", name: "Snowfall", group: "nature", tags: "winter snow cold blue december quiet",
    backdrop: `${snow}, linear-gradient(180deg, #8fabc7, #c4d6e6 65%, #eef3f8)`,
    paper: "#fdfeff", ink: "#172536", accent: "#2d5f96", title: "humanist",
  },
  {
    id: "sandstone", name: "Sandstone", group: "nature", tags: "sand beige stone layers earth warm neutral",
    backdrop: `${paperGrain(0.3)}, linear-gradient(174deg, #ead9bd 0 30%, #dfc6a0 30% 48%, #d3b189 48% 66%, #c49a74 66% 82%, #ac8161 82%)`,
    paper: "#fbf6ec", ink: "#36271a", accent: "#8c4f28", title: "geometric",
  },
  {
    id: "slate", name: "Slate", group: "nature", tags: "stone blue grey dark rock calm",
    backdrop: `${paperGrain(0.5)}, linear-gradient(155deg, #5d6b7a, #323c48 55%, #232a33)`,
    paper: "#2b333d", ink: "#e8edf2", accent: "#93c5f2", title: "humanist", dark: true,
  },
  // Colour
  {
    id: "recipe", name: "Recipe", group: "colour", tags: "cooking food kitchen gingham red picnic",
    backdrop: "linear-gradient(90deg, rgba(196,50,45,.38) 50%, transparent 50%) 0 0 / 44px 44px, linear-gradient(rgba(196,50,45,.38) 50%, transparent 50%) 0 0 / 44px 44px, #fbf1e6",
    paper: "#fffcf6", ink: "#33180f", accent: "#b02e29", title: "slab",
  },
  {
    id: "kraft", name: "Kraft", group: "colour", tags: "brown cardboard parcel craft maker notes",
    backdrop: `${paperGrain(0.6)}, repeating-linear-gradient(90deg, rgba(90,58,25,.08) 0 2px, transparent 2px 7px), #b58a5c`,
    paper: "#e9d7b8", ink: "#2c1e0f", accent: "#763012", title: "slab",
  },
  {
    id: "citrusgrove", name: "Citrus Grove", group: "colour", tags: "lemon yellow fresh summer bright fruit",
    backdrop: `${citrusSlices}, #fde98a`,
    paper: "#fffef6", ink: "#26300f", accent: "#4f6b10", title: "geometric",
  },
  {
    id: "riso", name: "Riso", group: "colour", tags: "poster print zine bold blue pink overprint",
    backdrop: "radial-gradient(circle at 22% 30%, rgba(255,72,136,.9) 0 130px, transparent 131px), radial-gradient(circle at 40% 55%, rgba(34,82,196,.85) 0 170px, transparent 171px), radial-gradient(circle at 84% 70%, rgba(255,72,136,.9) 0 110px, transparent 111px), radial-gradient(rgba(34,82,196,.35) 1px, transparent 1.4px) 0 0 / 6px 6px, #f3ecdf",
    paper: "#fdf9f0", ink: "#17235a", accent: "#2149b8", title: "condensed",
  },
  {
    id: "bauhaus", name: "Bauhaus", group: "colour", tags: "shapes primary red blue yellow modern design",
    backdrop: `${bauhaus} center / cover no-repeat, #efe8da`,
    paper: "#fffdf8", ink: "#181818", accent: "#c03423", title: "geometric",
  },
  {
    id: "newsprint", name: "Newsprint", group: "writing", tags: "newspaper press article headline columns black white",
    backdrop: `${paperGrain(0.4)}, repeating-linear-gradient(90deg, transparent 0 118px, rgba(20,20,20,.28) 118px 119px, transparent 119px 132px), repeating-linear-gradient(180deg, rgba(20,20,20,.13) 0 3px, transparent 3px 10px), #d9d6cc`,
    paper: "#f1efe7", ink: "#141311", accent: "#8f1d14", title: "condensed",
  },
  {
    id: "chalkboard", name: "Chalkboard", group: "writing", tags: "school teacher lesson green board chalk dark",
    backdrop: `${paperGrain(0.5)}, linear-gradient(#263d34, #263d34) 50% 50% / calc(100% - 24px) calc(100% - 24px) no-repeat, linear-gradient(135deg, #a77b4d, #7a5230)`,
    paper: "#223a31", ink: "#eef3ec", accent: "#f5d67a", title: "hand", dark: true,
  },
  {
    id: "cyanotype", name: "Cyanotype", group: "work", tags: "blue print architecture drawing plan dark technical",
    backdrop: "repeating-radial-gradient(circle at 85% 20%, transparent 0 46px, rgba(255,255,255,.16) 46px 47px), linear-gradient(160deg, #1a5390, #0c2a52)",
    paper: "#103563", ink: "#eaf3ff", accent: "#9fd8ff", title: "geometric", dark: true,
  },
  {
    id: "ember", name: "Ember", group: "colour", tags: "dark warm fire glow orange evening charcoal",
    backdrop: "radial-gradient(ellipse at 50% 112%, rgba(255,122,40,.75), transparent 55%), radial-gradient(ellipse at 15% 100%, rgba(200,40,20,.55), transparent 50%), linear-gradient(180deg, #120d0c, #2a1610)",
    paper: "#1f1917", ink: "#f4ebe4", accent: "#ff9a5c", title: "editorial", dark: true,
  },
  {
    id: "plumnight", name: "City Dusk", group: "colour", tags: "dark purple evening skyline city lights",
    backdrop: `${skyline} bottom / 100% 34% no-repeat, linear-gradient(180deg, #2b1c49, #6d3765 60%, #c4695c)`,
    paper: "#241a33", ink: "#f2ecf8", accent: "#f7a8bd", title: "humanist", dark: true,
  },
  {
    id: "artdeco", name: "Art Deco", group: "colour", tags: "gold black elegant gatsby fans dark formal invitation",
    backdrop: `${deco}, linear-gradient(180deg, #14221f, #0a1210)`,
    paper: "#131c1a", ink: "#f1e9d6", accent: "#d9b766", title: "condensed", dark: true,
  },
];
