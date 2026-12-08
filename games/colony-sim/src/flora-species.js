/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/species.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// species.mjs - every plant zmh-flora can grow, as data.
//
// Each entry has three parts:
//   kb     - the generator-parameter table of its article in zmhstudio's botany knowledge base
//            (templates/design/trees/species/*.md, templates/design/flora/**). Copied verbatim;
//            tests/species.test.mjs parses the articles and fails if a value here differs. Change
//            the article first (the tree-expert agent owns it), then this.
//   habit  - what the tables do not say but a generator needs (crown shape function, how far the
//            leader runs, droop by order, leaf spacing). Tuned by eye against the articles' prose
//            and photographs: assumed, not sourced, unless a note says otherwise.
//   maps   - which texture recipe (lib/textures.mjs) draws its leaves and bark.
// Sizes are metres unless a key says cm or mm. Colours are display-encoded (sRGB) 0-255.

export const FLORA_VERSION = 2;

export const TREES = Object.freeze({
  oak: {
    name: 'oak', title: 'English oak', latin: 'Quercus robur', article: 'trees/species/english-oak.md',
    kb: {
      silhouette: 'spreading', heightToWidth: 1.2, trunkFraction: 0.15, counts: [1, 6, 4, 6], angles: [55, 50, 45],
      lengthRatio: 0.65, droop: 0.0, twigDensity: 'medium', leafShape: 'lobed-oval', leafCm: 10,
      leafRGB: [60, 96, 45], barkStyle: 'ridged', barkDark: [52, 46, 40], barkLight: [122, 112, 98],
    },
    underRGB: [130, 150, 125],
    habit: {
      height: 12, radiusPerHeight: 0.021, leaderTo: 0.4, shape: 'hemispherical', angleJitter: 20,
      droopByOrder: [0, 0.14, 0.08, 0.1], wander: [0.06, 0.3, 0.34, 0.32], segs: [6, 8, 5, 3],
      lowLimbDrop: 30, leafOrder: 3, leafWidth: 0.55, petioleCm: 0.6, phyllotaxis: 'spiral', tipFan: 5, leafUp: 0.25,
      shoots: { len: [0.12, 0.3], angle: [35, 60], up: 0.35, fromOrders: 2 },
      countScale: [1, 1.5, 2, 2], childStart: [0, 0, 0.35, 0.2], maxLeaves: 60000, lai: 2.4,
    },
  },
  birch: {
    name: 'birch', title: 'Silver birch', latin: 'Betula pendula', article: 'trees/species/silver-birch.md',
    kb: {
      silhouette: 'slender', heightToWidth: 2.5, trunkFraction: 0.35, counts: [1, 10, 4, 8], angles: [30, 45, 170],
      lengthRatio: 0.6, droop: -0.6, twigDensity: 'medium', leafShape: 'pointed-oval', leafCm: 5,
      leafRGB: [96, 138, 58], barkStyle: 'papery-banded', barkDark: [42, 40, 38], barkLight: [226, 223, 216],
    },
    underRGB: [150, 170, 120],
    habit: {
      height: 14, radiusPerHeight: 0.012, leaderTo: 0.97, shape: 'tend-flame', angleJitter: 12,
      droopByOrder: [0, 0.05, -0.35, -1.1], wander: [0.03, 0.1, 0.16, 0.12], segs: [7, 5, 4, 5],
      lowLimbDrop: 0, leafOrder: 3, leafWidth: 0.7, petioleCm: 2, phyllotaxis: 'spiral', tipFan: 3, leafUp: 0.0,
      shoots: { len: [0.15, 0.4], angle: [25, 50], up: -0.5 },
    },
  },
  willow: {
    name: 'willow', title: 'Weeping willow', latin: 'Salix babylonica', article: 'trees/species/weeping-willow.md',
    kb: {
      silhouette: 'weeping', heightToWidth: 0.9, trunkFraction: 0.12, counts: [1, 5, 6, 12], angles: [35, 70, 180],
      lengthRatio: 0.75, droop: -0.9, twigDensity: 'dense', leafShape: 'lanceolate', leafCm: 10,
      leafRGB: [124, 165, 72], barkStyle: 'coarse', barkDark: [58, 52, 46], barkLight: [118, 108, 92],
    },
    underRGB: [168, 190, 165],
    habit: {
      height: 12, radiusPerHeight: 0.026, leaderTo: 0.42, shape: 'spherical', angleJitter: 12,
      droopByOrder: [0, -0.45, -0.8, -1.6], wander: [0.05, 0.12, 0.12, 0.05], segs: [5, 7, 6, 9],
      lowLimbDrop: 0, leafOrder: 3, leafWidth: 0.16, petioleCm: 0.5, phyllotaxis: 'spiral', tipFan: 3, leafUp: -0.2,
      shoots: { len: [0.3, 0.7], angle: [15, 35], up: -0.9 },
      weepLength: [1.6, 3.0], maxLeaves: 60000,
    },
  },
  cypress: {
    name: 'cypress', title: 'Italian cypress', latin: 'Cupressus sempervirens', article: 'trees/species/italian-cypress.md',
    kb: {
      silhouette: 'columnar', heightToWidth: 10, trunkFraction: 0.03, counts: [1, 50, 5, 6], angles: [15, 25, 30],
      lengthRatio: 0.5, droop: 0.6, twigDensity: 'dense', leafShape: 'scale-spray', leafCm: 0.3,
      leafRGB: [48, 72, 44], barkStyle: 'stringy', barkDark: [78, 70, 62], barkLight: [132, 122, 110],
    },
    underRGB: [60, 84, 52],
    habit: {
      height: 14, radiusPerHeight: 0.012, leaderTo: 0.98, shape: 'tapered-cylindrical', angleJitter: 8,
      droopByOrder: [0, 0.35, 0.3, 0.3], wander: [0.02, 0.06, 0.1, 0.1], segs: [10, 3, 2, 2],
      lowLimbDrop: 0, leafOrder: 2, sprayCm: 24, lai: 14, shoots: { len: [0.1, 0.22], angle: [20, 40], up: 0.6 }, leafWidth: 0.55, petioleCm: 0, phyllotaxis: 'spiral', tipFan: 2, leafUp: 0.4,
    },
  },
  maple: {
    name: 'maple', title: 'Japanese maple', latin: 'Acer palmatum', article: 'trees/species/japanese-maple.md',
    kb: {
      silhouette: 'layered', heightToWidth: 0.9, trunkFraction: 0.15, counts: [1, 6, 5, 10], angles: [45, 75, 80],
      lengthRatio: 0.7, droop: -0.15, twigDensity: 'dense', leafShape: 'palmate-5', leafCm: 7,
      leafRGB: [98, 140, 58], barkStyle: 'smooth', barkDark: [92, 86, 80], barkLight: [150, 140, 130],
    },
    underRGB: [140, 165, 110],
    trunks: [1, 3],
    habit: {
      height: 6, radiusPerHeight: 0.02, leaderTo: 0.45, shape: 'hemispherical', angleJitter: 15,
      droopByOrder: [0, -0.05, -0.12, -0.2], wander: [0.05, 0.14, 0.16, 0.18], segs: [5, 5, 4, 3],
      lowLimbDrop: 0, leafOrder: 3, leafWidth: 1.0, petioleCm: 3, phyllotaxis: 'opposite', tipFan: 4, leafUp: 0.35,
      shoots: { len: [0.1, 0.25], angle: [40, 70], up: 0.2, fromOrders: 2 },
    },
  },
  pine: {
    name: 'pine', title: 'Scots pine', latin: 'Pinus sylvestris', article: 'trees/species/scots-pine.md',
    kb: {
      silhouette: 'conifer-irregular', heightToWidth: 2.5, trunkFraction: 0.55, counts: [1, 6, 5, 8], angles: [70, 55, 40],
      lengthRatio: 0.6, droop: 0.15, twigDensity: 'medium', leafShape: 'needle-tuft', leafCm: 5.5,
      leafRGB: [98, 128, 108], barkStyle: 'plated-flaky', barkDark: [84, 68, 58], barkLight: [198, 116, 62],
    },
    underRGB: [90, 118, 100],
    habit: {
      height: 14, radiusPerHeight: 0.016, leaderTo: 0.92, shape: 'spherical', angleJitter: 18,
      droopByOrder: [0, -0.15, 0.3, 0.35], wander: [0.05, 0.2, 0.26, 0.28], segs: [8, 6, 4, 3],
      lowLimbDrop: 0, leafOrder: 3, tuftCm: 16, shoots: { len: [0.1, 0.25], angle: [30, 55], up: 0.5 }, leafWidth: 0.6, petioleCm: 0, phyllotaxis: 'spiral', tipFan: 2, leafUp: 0.45,
      stubWhorls: 4, countScale: [1, 1.6, 1.6, 1.5], childStart: [0, 0, 0.3, 0.2], maxLeaves: 40000,
    },
  },
  palm: {
    name: 'palm', title: 'Coconut palm', latin: 'Cocos nucifera', article: 'trees/species/coconut-palm.md',
    kb: {
      silhouette: 'palm', heightToWidth: 2.0, trunkFraction: 0.85, counts: [1, 28, 0, 0], angles: [30],
      lengthRatio: 0.35, droop: -0.7, twigDensity: 'sparse', leafShape: 'pinnate-frond', leafCm: 75,
      leafRGB: [88, 130, 52], barkStyle: 'ringed', barkDark: [92, 84, 74], barkLight: [160, 150, 136],
    },
    palmKb: { frondCount: 28, frondLength: 5.0, leafletsPerSide: 100, leafletWidthCm: 3, leanDeg: 12, trunkCm: [28, 45] },
    underRGB: [110, 146, 70],
    habit: { height: 12, segs: [14] },
  },
});

export const SHRUBS = Object.freeze({
  currant: {
    name: 'currant', title: 'Red currant', latin: 'Ribes rubrum', article: 'flora/shrubs/red-currant.md',
    kb: {
      height: 1.3, spread: 1.3, stemCount: 10, stemAngle: 25, droop: -0.2, leafShape: 'palmate-3', leafCm: 6,
      leafRGB: [84, 128, 56], stemDark: [88, 76, 66], stemLight: [170, 150, 112], fruit: 'berry-strig',
      fruitMm: 10, fruitsPerCluster: 7, clusterCm: 6, fruitRGB: [196, 20, 32],
    },
    underRGB: [140, 160, 120],
    habit: { strigs: 6, segs: [6, 3], leafWidth: 1.0, petioleCm: 4, sideShoots: 5 },
  },
  raspberry: {
    name: 'raspberry', title: 'Raspberry', latin: 'Rubus idaeus', article: 'flora/shrubs/raspberry.md',
    kb: {
      height: 1.6, spread: 0.9, stemCount: 12, stemAngle: 8, droop: -0.4, leafShape: 'ovate-serrate', leafCm: 7,
      leafRGB: [62, 104, 44], stemDark: [110, 84, 72], stemLight: [120, 140, 70], fruit: 'aggregate',
      fruitMm: 14, fruitsPerCluster: 5, clusterCm: 8, fruitRGB: [186, 28, 56],
    },
    underRGB: [196, 204, 188],
    // the fruits at the tips of the side shoots on the canes' upper half, one conical fruit a stalk,
    // drawn as an ellipsoid 1.25 times as long as it is wide (fruitLen)
    habit: { strigs: 7, segs: [7, 3], leafWidth: 0.62, petioleCm: 1, sideShoots: 4, fruitAt: [0.55, 0.92], fruitLen: 1.25 },
  },
  blueberry: {
    name: 'blueberry', title: 'Highbush blueberry', latin: 'Vaccinium corymbosum', article: 'flora/shrubs/blueberry.md',
    kb: {
      height: 1.7, spread: 1.5, stemCount: 14, stemAngle: 22, droop: -0.1, leafShape: 'elliptic', leafCm: 5,
      leafRGB: [74, 112, 76], stemDark: [104, 88, 80], stemLight: [150, 70, 52], fruit: 'berry-strig',
      fruitMm: 11, fruitsPerCluster: 8, clusterCm: 5, fruitRGB: [62, 72, 128],
    },
    underRGB: [140, 160, 140],
    // the racemes at and under the shoot tips (fruitAt), not on the old wood as on a currant
    habit: { strigs: 9, segs: [6, 3], leafWidth: 0.55, petioleCm: 0.4, sideShoots: 7, fruitAt: [0.6, 0.95] },
  },
  banana: {
    name: 'banana', title: 'Banana', latin: 'Musa acuminata', article: 'flora/herbs/banana.md', form: 'banana',
    kb: {
      height: 4.0, stemHeight: 2.4, stemCm: 22, leafCount: 10, bladeLength: 2.0, bladeWidth: 0.55, petiole: 0.45,
      leafShape: 'strip', leafRGB: [70, 130, 46], stemDark: [78, 72, 44], stemLight: [120, 140, 70], fruit: 'bunch',
      hands: 7, fingersPerHand: 14, fingerCm: 16, fingerMm: 35, fruitRGB: [150, 168, 60],
    },
    underRGB: [120, 160, 96],
    // the blade torn into strips along its veins (strips a side), the oldest leaves hanging
    // lod: a blade is one leaf cut into strips, so the far levels keep every strip (LOD1) and gather
    // them blade by blade (LOD2); thinning strips one in six leaves scattered squares (Colony Sim,
    // 2026-12-08)
    habit: { strips: 14, segs: [8], leafWidth: 1.0, petioleCm: 0, lod: { keep: 1, clusterBy: 'branch' } },
  },
});

export const GRASSES = Object.freeze({
  meadow: {
    name: 'meadow', title: 'Meadow grass', latin: 'Lolium / Festuca / Poa sward', article: 'flora/grasses/meadow-grass.md',
    kb: {
      heightCm: [15, 45], bladeWidthMm: 4, bladeLengthCm: 30, tillersPerM2: 8000, clumping: 'sward', leanDeg: 25,
      baseRGB: [52, 84, 38], tipRGB: [132, 160, 70],
    },
    // blades drawn per m2 at full density: far fewer, wider blades than the real tillers (art call)
    habit: { bladesPerM2: 600, drawnWidthMm: 9, segs: 4 },
  },
});

export const TREE_NAMES = Object.freeze(Object.keys(TREES));
export const SHRUB_NAMES = Object.freeze(Object.keys(SHRUBS));
export const GRASS_NAMES = Object.freeze(Object.keys(GRASSES));
