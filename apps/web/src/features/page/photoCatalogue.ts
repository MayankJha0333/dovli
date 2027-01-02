// The photographs offered as covers: Lorem Picsum's keyless catalogue (picsum.photos/v2/list), which
// serves Unsplash photos. Each id, author and source link is copied from that list. Nothing is
// asked of the photo host until the Photos tab is open; a picked photo is saved on this device.

export const PHOTO_GROUPS = [
  { id: "mountains", label: "Mountains" },
  { id: "water", label: "Sea and lakes" },
  { id: "forest", label: "Forests and fields" },
  { id: "sky", label: "Sky and dusk" },
  { id: "city", label: "Cities" },
  { id: "desk", label: "Desk and still life" },
] as const;

export interface CoverPhoto {
  id: number;
  group: (typeof PHOTO_GROUPS)[number]["id"];
  author: string;
  /** The photograph's own page. */
  source: string;
  alt: string;
}

export const COVER_PHOTOS: CoverPhoto[] = [
  { id: 29, group: "mountains", author: "Go Wild", source: "https://unsplash.com/photos/V0yAek6BgGk", alt: "Snowy ridges above a valley" },
  { id: 814, group: "mountains", author: "Ales Krivec", source: "https://unsplash.com/photos/duoMdMm3aY0", alt: "Jagged peaks at first light" },
  { id: 475, group: "mountains", author: "Casey Fyfe", source: "https://unsplash.com/photos/zJnpPhF4HyY", alt: "A dark peak under heavy cloud" },
  { id: 450, group: "mountains", author: "Tanvi Malik", source: "https://unsplash.com/photos/OeC1wIsKNpk", alt: "A lake between steep mountains" },
  { id: 287, group: "mountains", author: "Aleksandra Boguslawska", source: "https://unsplash.com/photos/c54ZhWDLEDo", alt: "Green ridges under cloud" },
  { id: 235, group: "mountains", author: "Paul E. Harrer", source: "https://unsplash.com/photos/TI-B-TNYJMU", alt: "A rocky summit with snow" },
  { id: 296, group: "mountains", author: "Greg Shield", source: "https://unsplash.com/photos/Du30R57aCyM", alt: "Snow-capped mountains under blue sky" },
  { id: 13, group: "water", author: "Paul Jarvis", source: "https://unsplash.com/photos/3MtiSMdnoCo", alt: "A pebble beach with pines" },
  { id: 124, group: "water", author: "Anton Sulsky", source: "https://unsplash.com/photos/fj0tFloTPGQ", alt: "A small boat on turquoise water" },
  { id: 853, group: "water", author: "Stephen Radford", source: "https://unsplash.com/photos/674bDNKmnIk", alt: "A calm sea and a pink horizon" },
  { id: 846, group: "water", author: "Jeremy Bishop", source: "https://unsplash.com/photos/l61smgU3Y7w", alt: "The inside of a green wave" },
  { id: 295, group: "water", author: "Olivia Henry", source: "https://unsplash.com/photos/-_rYK0egLWE", alt: "Surf breaking on rocks" },
  { id: 787, group: "water", author: "Sebastien Gabriel", source: "https://unsplash.com/photos/6p6WDodvR2Y", alt: "Waves at sunrise" },
  { id: 477, group: "water", author: "Jasper van der Meij", source: "https://unsplash.com/photos/Xo3uIN_Q1Y0", alt: "A lone tree standing in a lake" },
  { id: 190, group: "forest", author: "James Forbes", source: "https://unsplash.com/photos/jrzvClypPq8", alt: "A path through tall pines" },
  { id: 229, group: "forest", author: "Orlova Maria", source: "https://unsplash.com/photos/7FLh300YONc", alt: "A forest in fog" },
  { id: 476, group: "forest", author: "Mr. Marco", source: "https://unsplash.com/photos/QP1dUyQ8WsI", alt: "Sun through tall trunks" },
  { id: 844, group: "forest", author: "kazuend", source: "https://unsplash.com/photos/LVdiXyu2eTc", alt: "Bamboo stems" },
  { id: 112, group: "forest", author: "Zugr", source: "https://unsplash.com/photos/kmF_Aq8gkp0", alt: "Golden grasses" },
  { id: 189, group: "forest", author: "Buzo Jesús", source: "https://unsplash.com/photos/pHM4a_RZSLE", alt: "Raindrops on a green leaf" },
  { id: 167, group: "forest", author: "petradr", source: "https://unsplash.com/photos/WqK_xV_hbug", alt: "Fallen autumn leaves" },
  { id: 416, group: "sky", author: "Elaine Li", source: "https://unsplash.com/photos/9jYj32TN9Ts", alt: "Sunrise above a sea of cloud" },
  { id: 788, group: "sky", author: "Michael Baird", source: "https://unsplash.com/photos/6WLGMivmV00", alt: "A red sunset on a beach" },
  { id: 794, group: "sky", author: "Lauren Coleman", source: "https://unsplash.com/photos/shy0cEi7h1o", alt: "An orange evening sky over hills" },
  { id: 769, group: "sky", author: "Blake Richard Verdoorn", source: "https://unsplash.com/photos/SbcqUQ4iEcI", alt: "Dusk behind a mountain line" },
  { id: 499, group: "sky", author: "Gabriel Santiago", source: "https://unsplash.com/photos/qFabgklobRY", alt: "A coloured sky after sunset" },
  { id: 110, group: "sky", author: "Kenneth Thewissen", source: "https://unsplash.com/photos/D76DklsG-5U", alt: "A field under a burning sky" },
  { id: 54, group: "sky", author: "Nicholas Swanson", source: "https://unsplash.com/photos/d19by2PLaPc", alt: "White clouds in a blue sky" },
  { id: 43, group: "city", author: "Oleg Chursin", source: "https://unsplash.com/photos/IoCWq07GaG4", alt: "New York at night in black and white" },
  { id: 122, group: "city", author: "Vadim Sherbakov", source: "https://unsplash.com/photos/xS_RzdD5CFE", alt: "A domed cathedral across the river at night" },
  { id: 249, group: "city", author: "Anders Jildén", source: "https://unsplash.com/photos/nrLtvA05jk8", alt: "A lit bridge and skyline at night" },
  { id: 164, group: "city", author: "Linh Nguyen", source: "https://unsplash.com/photos/agkblvPff5U", alt: "Old houses along a canal" },
  { id: 419, group: "city", author: "POR7O", source: "https://unsplash.com/photos/mS1pAG_bi5Y", alt: "Yellow trams in a narrow street" },
  { id: 411, group: "city", author: "Philipp Henzler", source: "https://unsplash.com/photos/dgE3lWVyDh8", alt: "Towers of a city from above" },
  { id: 744, group: "city", author: "Modestas Urbonas", source: "https://unsplash.com/photos/vj_9l20fzj0", alt: "A suspension bridge in fog" },
  { id: 24, group: "desk", author: "Alejandro Escamilla", source: "https://unsplash.com/photos/cZhUxIQjILg", alt: "An open book on a table" },
  { id: 42, group: "desk", author: "Luke Chesser", source: "https://unsplash.com/photos/KR2mdHJ5qMg", alt: "A long wooden table in a cafe" },
  { id: 180, group: "desk", author: "Galymzhan Abdugalimov", source: "https://unsplash.com/photos/ICW6QYOcdlg", alt: "A laptop and notebook from above" },
  { id: 431, group: "desk", author: "Carli Jean", source: "https://unsplash.com/photos/UWRqlJcDCXA", alt: "Coffee and receipts on a counter" },
  { id: 766, group: "desk", author: "Padurariu Alexandru", source: "https://unsplash.com/photos/mqyMjCTWJyQ", alt: "Roasted coffee beans" },
  { id: 250, group: "desk", author: "Nicola Perantoni", source: "https://unsplash.com/photos/irUQaBK3ydI", alt: "An old camera" },
  { id: 292, group: "desk", author: "Webvilla", source: "https://unsplash.com/photos/hv1MrBzGGNY", alt: "Vegetables on a chopping board" },
];

/** The photo cut to size. */
export const photoUrl = (p: CoverPhoto, width: number, height: number) => `https://picsum.photos/id/${p.id}/${width}/${height}`;
