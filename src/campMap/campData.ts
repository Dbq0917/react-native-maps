import type {Camp} from './CampMapLayout';

/**
 * Deterministic camp fixtures that reproduce every scenario from the field
 * report: high-latitude Lapland camps near 70°N, camps straddling the
 * antimeridian, a tightly packed cluster that is unclickable when zoomed out,
 * and a 500-camp screen for the frame budget.
 */

/** Lapland camps around 69–70°N (Finland/Norway/Sweden). */
export const LAPLAND_CAMPS: Camp[] = [
  {
    id: 'lap-kilpisjarvi',
    name: 'Kilpisjärvi Camp',
    latitude: 69.045,
    longitude: 20.787,
  },
  {
    id: 'lap-saana',
    name: 'Saana Fjell Camp',
    latitude: 69.062,
    longitude: 20.842,
  },
  {
    id: 'lap-inari',
    name: 'Inari Lake Camp',
    latitude: 68.908,
    longitude: 27.028,
  },
  {
    id: 'lap-utsjoki',
    name: 'Utsjoki River Camp',
    latitude: 69.907,
    longitude: 27.027,
  },
  {
    id: 'lap-nuorgam',
    name: 'Nuorgam Arctic Camp',
    latitude: 70.102,
    longitude: 27.873,
  },
  {
    id: 'lap-tana',
    name: 'Tana Valley Camp',
    latitude: 70.214,
    longitude: 28.421,
  },
  {
    id: 'lap-karasjok',
    name: 'Karasjok Camp',
    latitude: 69.472,
    longitude: 25.514,
  },
  {
    id: 'lap-kautokeino',
    name: 'Kautokeino Camp',
    latitude: 69.012,
    longitude: 23.042,
  },
];

/** Camps and campgrounds around the ±180° antimeridian (Fiji, Tonga, Chukotka, Alaska). */
export const DATELINE_CAMPS: Camp[] = [
  {
    id: 'dl-fiji-1',
    name: 'Taveuni Dateline Camp',
    latitude: -16.85,
    longitude: 179.92,
  },
  {
    id: 'dl-fiji-2',
    name: 'Vanua Levu Camp',
    latitude: -16.55,
    longitude: -179.85,
  },
  {
    id: 'dl-tonga',
    name: 'Tongatapu Crossing Camp',
    latitude: -21.14,
    longitude: -175.2,
  },
  {
    id: 'dl-chukotka',
    name: 'Chukotka Coast Camp',
    latitude: 66.45,
    longitude: 179.3,
  },
  {
    id: 'dl-wrangel',
    name: 'Wrangel Island Camp',
    latitude: 70.98,
    longitude: 178.55,
  },
  {id: 'dl-alaska', name: 'Nome Edge Camp', latitude: 64.5, longitude: -165.4},
  {
    id: 'dl-samoa-east',
    name: 'American Samoa Camp',
    latitude: -14.28,
    longitude: -170.68,
  },
  {
    id: 'dl-samoa-west',
    name: 'Apia Dateline Camp',
    latitude: -13.83,
    longitude: -171.76,
  },
];

/**
 * A dozen camps stacked inside a few hundred metres around one fjord. At the
 * minimum zoom their anchors overlap into one blob; the cluster must be shown
 * as one count marker and each camp must remain selectable after expanding.
 */
export const DENSE_CLUSTER_CAMPS: Camp[] = [
  {id: 'dense-01', name: 'Fjord Camp 01', latitude: 69.65, longitude: 18.95},
  {
    id: 'dense-02',
    name: 'Fjord Camp 02',
    latitude: 69.6508,
    longitude: 18.9522,
  },
  {
    id: 'dense-03',
    name: 'Fjord Camp 03',
    latitude: 69.6494,
    longitude: 18.9531,
  },
  {
    id: 'dense-04',
    name: 'Fjord Camp 04',
    latitude: 69.6512,
    longitude: 18.9488,
  },
  {
    id: 'dense-05',
    name: 'Fjord Camp 05',
    latitude: 69.6488,
    longitude: 18.9496,
  },
  {
    id: 'dense-06',
    name: 'Fjord Camp 06',
    latitude: 69.6504,
    longitude: 18.9544,
  },
  {id: 'dense-07', name: 'Fjord Camp 07', latitude: 69.6516, longitude: 18.951},
  {id: 'dense-08', name: 'Fjord Camp 08', latitude: 69.649, longitude: 18.9514},
  {
    id: 'dense-09',
    name: 'Fjord Camp 09',
    latitude: 69.6502,
    longitude: 18.9478,
  },
  {id: 'dense-10', name: 'Fjord Camp 10', latitude: 69.651, longitude: 18.955},
  {
    id: 'dense-11',
    name: 'Fjord Camp 11',
    latitude: 69.6482,
    longitude: 18.9524,
  },
  {id: 'dense-12', name: 'Fjord Camp 12', latitude: 69.652, longitude: 18.9492},
];

/** All handcrafted regression scenarios combined. */
export const SCENARIO_CAMPS: Camp[] = [
  ...LAPLAND_CAMPS,
  ...DATELINE_CAMPS,
  ...DENSE_CLUSTER_CAMPS,
];

/**
 * Deterministic LCG pseudo-random generator so benchmarks and tests are
 * stable. The modulus keeps results in [0, 1) without bitwise operators.
 */
export function mulberry32(seed: number): () => number {
  const modulus = 4294967296;
  let state = ((Math.trunc(seed) % modulus) + modulus) % modulus;
  return () => {
    state = (state * 1664525 + 1013904223) % modulus;
    return state / modulus;
  };
}

/**
 * Generates `count` camps spread across the globe with a handful of intentional
 * dense clumps (including a Lapland clump near 70°N and a dateline clump).
 * The default 500 matches the one-screen load in the performance requirement.
 */
export function generateCamps(count = 500, seed = 20261209): Camp[] {
  const random = mulberry32(seed);
  const camps: Camp[] = [];
  const clumps: Array<{latitude: number; longitude: number; spread: number}> = [
    {latitude: 70.0, longitude: 26.0, spread: 0.35},
    {latitude: 69.65, longitude: 18.95, spread: 0.012},
    {latitude: -16.7, longitude: 180.0, spread: 0.6},
    {latitude: 45.5, longitude: 10.0, spread: 2.5},
    {latitude: -33.9, longitude: 151.2, spread: 1.8},
  ];

  for (let index = 0; index < count; index += 1) {
    const roll = random();
    if (roll < 0.18) {
      const clump = clumps[Math.floor(random() * clumps.length)];
      const latitude = clump.latitude + (random() - 0.5) * 2 * clump.spread;
      let longitude = clump.longitude + (random() - 0.5) * 2 * clump.spread;
      longitude = ((((longitude + 180) % 360) + 360) % 360) - 180;
      camps.push({
        id: `camp-${String(index + 1).padStart(4, '0')}`,
        name: `Camp ${index + 1}`,
        latitude: Math.max(-85, Math.min(85, latitude)),
        longitude,
      });
    } else {
      camps.push({
        id: `camp-${String(index + 1).padStart(4, '0')}`,
        name: `Camp ${index + 1}`,
        latitude: (random() - 0.5) * 150,
        longitude: random() * 360 - 180,
      });
    }
  }
  return camps;
}
