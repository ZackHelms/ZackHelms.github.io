/*
 * VENDORED from zmhstudio plugins/zmh-weather/lib/weather-stations.mjs at commit c75bd23 (the zmh-weather kit, skill zmh-weather:weather).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import path differs from upstream (./x.mjs -> ./x.js). Copied by tools/vendor-weather.mjs.
 */
// zmh-weather - the climate stations: monthly normals from small oceanic islands, from the equator to
// 38 degrees, that lib/weather.mjs smooths across latitude into a climate for any island in between.
//
// Each row: the station, its latitude (north positive), where the numbers came from, the rain-day
// threshold its table counts with (mm), and twelve months (January first) of mean daily maximum and
// minimum (deg C), precipitation (mm), rain days and mean relative humidity (%; null where the table has
// none, or has only an afternoon figure). Read from each English Wikipedia article's climate box on
// 2026-12-10, which cites the source named in `src`. `read` says how: 'verbatim' (the table's text) or
// 'summary' (a model-made extract of the page, which a person should spot-check against the page).
//
// Dropped: Avarua, Rarotonga (its box cites Climate-Data.org, a modelled climate, not a station, and
// has no rain days). Norfolk Island's humidity is an afternoon figure, so it is left null.
// Every export is a declaration, so a host that bundles by stripping `export` takes this file unchanged.

export const STATIONS = [
  {
    id: 'tarawa', name: 'Tarawa, Kiribati', lat: 1.333, rainDayMm: 0.3, read: 'verbatim',
    src: 'Deutscher Wetterdienst, 1961-1990', url: 'https://en.wikipedia.org/wiki/Tarawa',
    tmax: [30.7, 30.6, 30.7, 30.7, 30.8, 30.8, 30.9, 31.0, 31.1, 31.2, 31.3, 30.9],
    tmin: [25.3, 25.3, 25.2, 25.3, 25.5, 25.3, 25.1, 25.2, 25.3, 25.4, 25.4, 25.3],
    rain: [271, 218, 204, 184, 158, 155, 168, 138, 120, 110, 115, 212],
    rdays: [15, 12, 14, 15, 15, 14, 16, 18, 15, 11, 10, 17],
    rh: [81, 80, 81, 82, 81, 81, 80, 79, 77, 77, 79, 81],
  },
  {
    id: 'funafuti', name: 'Funafuti, Tuvalu', lat: -8.517, rainDayMm: 1, read: 'summary',
    src: 'NOAA 1991-2020 (humidity DWD 1961-1990)', url: 'https://en.wikipedia.org/wiki/Funafuti',
    tmax: [31.1, 31.2, 31.3, 31.6, 31.6, 31.4, 31.1, 31.1, 31.4, 31.6, 31.7, 31.6],
    tmin: [25.8, 25.7, 25.8, 26.2, 26.3, 26.3, 26.2, 26.0, 26.1, 26.0, 26.0, 25.9],
    rain: [413.8, 351.2, 354.3, 274.9, 241.4, 215.0, 242.9, 254.0, 206.5, 253.6, 256.4, 332.6],
    rdays: [19.2, 18.5, 19.3, 17.3, 17.4, 17.0, 18.1, 18.3, 16.2, 16.1, 16.2, 18.9],
    rh: [82, 82, 82, 82, 82, 82, 83, 82, 81, 81, 80, 81],
  },
  {
    id: 'pagopago', name: 'Pago Pago, American Samoa', lat: -14.274, rainDayMm: 0.254, read: 'summary',
    src: 'NOAA 1991-2020 (humidity 1961-1990)', url: 'https://en.wikipedia.org/wiki/Pago_Pago',
    tmax: [31.0, 31.2, 31.3, 31.0, 30.3, 29.6, 29.2, 29.3, 29.8, 30.2, 30.6, 30.9],
    tmin: [25.7, 25.7, 25.7, 25.6, 25.5, 25.4, 25.1, 25.0, 25.3, 25.4, 25.6, 25.7],
    rain: [387, 348, 278, 286, 298, 162, 191, 176, 203, 260, 306, 364],
    rdays: [24.3, 22.0, 23.8, 22.2, 20.8, 18.8, 20.0, 19.0, 18.4, 21.1, 21.3, 23.8],
    rh: [82.8, 83.3, 83.2, 84.0, 83.6, 82.0, 80.4, 79.8, 80.2, 81.5, 82.3, 82.1],
  },
  {
    id: 'papeete', name: 'Papeete, Tahiti', lat: -17.535, rainDayMm: 1, read: 'verbatim',
    src: 'Meteociel 1981-2010', url: 'https://en.wikipedia.org/wiki/Papeete',
    tmax: [31.2, 31.4, 31.9, 31.8, 31.1, 30.3, 30.0, 30.0, 30.3, 30.5, 30.6, 30.4],
    tmin: [23.0, 23.1, 23.4, 23.3, 22.6, 21.6, 21.2, 21.1, 21.6, 22.1, 22.6, 22.9],
    rain: [317.5, 277.7, 240.2, 143.1, 149.5, 80.8, 62.7, 66.4, 64.3, 120.9, 155.2, 396.8],
    rdays: [14.6, 13.4, 11.3, 9.2, 8.5, 6.0, 5.7, 5.2, 5.2, 7.8, 9.9, 15.3],
    rh: null,
  },
  {
    id: 'honolulu', name: 'Honolulu, Hawaii', lat: 21.3, rainDayMm: 0.254, read: 'summary',
    src: 'NOAA 1991-2020 (humidity 1961-1990)', url: 'https://en.wikipedia.org/wiki/Honolulu',
    tmax: [26.9, 26.9, 27.3, 28.4, 29.3, 30.5, 31.2, 31.6, 31.3, 30.5, 28.9, 27.7],
    tmin: [19.3, 19.5, 20.1, 21.2, 21.9, 23.2, 23.9, 24.2, 23.8, 23.3, 22.1, 20.7],
    rain: [47, 49, 60, 20, 21, 13, 13, 21, 22, 38, 57, 55],
    rdays: [7.7, 7.6, 8.7, 7.5, 6.0, 6.3, 7.3, 5.7, 7.2, 7.7, 8.6, 8.9],
    rh: [73.3, 70.8, 68.8, 67.3, 66.1, 64.4, 64.6, 64.1, 65.5, 67.5, 70.4, 72.4],
  },
  {
    id: 'norfolk', name: 'Norfolk Island', lat: -29.033, rainDayMm: 1, read: 'summary',
    src: 'Bureau of Meteorology 1991-2020', url: 'https://en.wikipedia.org/wiki/Norfolk_Island',
    tmax: [24.8, 25.3, 24.5, 23.0, 21.1, 19.4, 18.6, 18.5, 19.4, 20.4, 21.9, 23.6],
    tmin: [19.5, 20.2, 19.5, 18.0, 16.5, 14.9, 14.0, 13.5, 14.3, 15.2, 16.4, 18.2],
    rain: [80.3, 86.8, 106.8, 95.4, 101.5, 120.6, 122.5, 99.6, 78.4, 62.0, 72.0, 83.9],
    rdays: [7.7, 8.8, 9.3, 10.3, 12.2, 13.0, 13.6, 12.2, 9.4, 7.5, 6.8, 6.7],
    rh: null,
  },
  {
    id: 'lordhowe', name: 'Lord Howe Island', lat: -31.554, rainDayMm: 0.2, read: 'summary',
    src: 'Bureau of Meteorology 1991-2020', url: 'https://en.wikipedia.org/wiki/Lord_Howe_Island',
    tmax: [25.5, 25.8, 25.0, 23.4, 21.6, 19.9, 19.1, 19.1, 20.1, 21.0, 22.4, 24.1],
    tmin: [20.8, 21.1, 20.1, 18.1, 16.3, 14.8, 13.9, 13.6, 14.7, 15.7, 17.4, 19.2],
    rain: [102.5, 107.0, 126.8, 138.7, 153.2, 169.4, 138.0, 104.7, 109.5, 99.0, 110.9, 101.1],
    rdays: [12.6, 13.1, 15.3, 18.3, 20.7, 21.5, 22.7, 19.8, 16.5, 13.7, 13.5, 12.7],
    rh: [69, 66, 66, 66, 66, 65, 65, 64, 68, 67, 67, 66],
  },
  {
    id: 'bermuda', name: 'Bermuda', lat: 32.32, rainDayMm: 1, read: 'summary',
    src: 'Bermuda Weather Service 1991-2020 (humidity 1995-2010)', url: 'https://en.wikipedia.org/wiki/Bermuda',
    tmax: [20.7, 20.4, 20.5, 22.1, 24.3, 27.2, 29.6, 30.1, 29.1, 26.7, 23.8, 21.8],
    tmin: [15.9, 15.4, 15.6, 17.3, 19.8, 22.7, 24.9, 25.2, 24.4, 22.2, 19.3, 17.3],
    rain: [127.6, 123.6, 118.9, 86.8, 94.6, 110.2, 116.2, 165.2, 145.2, 149.1, 111.6, 104.8],
    rdays: [13.8, 12.6, 12.2, 8.9, 7.8, 9.9, 10.7, 13.2, 11.6, 12.1, 11.8, 11.7],
    rh: [73, 73, 73, 74, 79, 81, 80, 79, 77, 74, 72, 72],
  },
  {
    id: 'pontadelgada', name: 'Ponta Delgada, Azores', lat: 37.741, rainDayMm: 1, read: 'summary',
    src: 'IPMA 1991-2020, Afonso Chaves Observatory (humidity NOAA 1961-1990)', url: 'https://en.wikipedia.org/wiki/Ponta_Delgada',
    tmax: [17.5, 17.4, 17.9, 18.8, 20.2, 22.4, 24.7, 26.0, 25.0, 22.6, 19.9, 18.3],
    tmin: [12.7, 12.1, 12.6, 13.3, 14.6, 16.8, 18.9, 19.9, 19.1, 17.1, 14.9, 13.4],
    rain: [102.1, 87.2, 97.1, 79.6, 61.0, 44.4, 26.0, 45.8, 78.2, 118.0, 95.3, 152.8],
    rdays: [13.0, 10.8, 11.7, 10.2, 8.7, 6.6, 4.8, 6.5, 9.4, 13.7, 11.8, 15.0],
    rh: [82, 82, 81, 79, 80, 80, 78, 79, 80, 80, 82, 83],
  },
];
