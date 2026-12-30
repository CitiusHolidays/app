import { type FontNotice, fontNotices } from '@citius/ui/src/licences';

import type { MessageKey } from '@/i18n/locales/en';

/**
 * The faces the customer app bundles, in the order Me → Licences lists them: the type set's own
 * (`typefaces.ts` in `@citius/ui`), Noto Sans Devanagari for Hindi among them, then Material Symbols
 * on Android, where expo-symbols draws the icons with it. `notices.test.ts` holds the list to the
 * fonts in `app.json` and each copyright line to its licence file.
 */
export const CUSTOMER_FONT_NOTICES: readonly FontNotice[] = fontNotices('customer');

/** The credit the heights ask for, word for word (github.com/tilezen/joerd, docs/attribution.md, read on 29 December 2026). */
const HEIGHTS_CREDIT = [
  '* ArcticDEM terrain data DEM(s) were created from DigitalGlobe, Inc., imagery and funded under National Science Foundation awards 1043681, 1559691, and 1542736;',
  '* Australia terrain data © Commonwealth of Australia (Geoscience Australia) 2017;',
  '* Austria terrain data © offene Daten Österreichs – Digitales Geländemodell (DGM) Österreich;',
  '* Canada terrain data contains information licensed under the Open Government Licence – Canada;',
  '* Europe terrain data produced using Copernicus data and information funded by the European Union - EU-DEM layers;',
  '* Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration',
  '* Mexico terrain data source: INEGI, Continental relief, 2016;',
  '* New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved);',
  '* Norway terrain data © Kartverket;',
  '* United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved;',
  '* United States 3DEP (formerly NED) and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.',
  '* Mapzen',
];

export interface MapNotice {
  /** Where the credit asks to lead: the row opens it. */
  link?: string;
  name: string;
  /** Whose it is, and the licence, as each asks to be named. English, as written. */
  lines: string[];
}

/** The map and what it knows, each with the credit its licence asks for (CC BY 4.0, 3(a): the source, the licence and that it was changed). */
export const MAP_NOTICES: readonly MapNotice[] = [
  { lines: ['© OpenStreetMap contributors, openstreetmap.org/copyright', 'Open Database License 1.0'], name: 'OpenStreetMap' },
  { lines: ['© OpenMapTiles, openmaptiles.org', 'Served by OpenFreeMap, openfreemap.org'], name: 'OpenMapTiles' },
  { lines: ['Copyright 2026 Josh Puckett (https://joshpuckett.me)', 'Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter)', 'SIL Open Font License 1.1', 'Drawn as letters for the map by this app'], name: 'Allo, on the map' },
  { lines: ['Place names and positions from geonames.org, shortened for this app', 'Creative Commons Attribution 4.0, creativecommons.org/licenses/by/4.0'], name: 'GeoNames' },
  { lines: ['Place names and positions from wikidata.org', 'Creative Commons CC0 1.0'], name: 'Wikidata' },
  { lines: HEIGHTS_CREDIT, link: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md', name: 'Terrain Tiles (Mapzen, a Linux Foundation project)' },
  { lines: ['Copyright (c) 2021 MapLibre contributors', 'Copyright (c) 2018-2021 MapTiler.com', 'Copyright (c) 2014-2020 Mapbox', 'BSD 2-Clause License'], name: 'MapLibre Native' },
  { lines: ['Copyright (c) 2022 MapLibre contributors', 'Copyright (c) 2015-2020 Mapbox', 'MIT License'], name: 'MapLibre React Native' },
];

/** MapLibre Native's licence, which asks to come with the app in full. */
export const BSD_TEXT: readonly string[] = [
  'Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:',
  '* Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.',
  '* Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.',
  'THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.',
];

/** MapLibre React Native's licence, word for word (`notices.test.ts`). */
export const MIT_TEXT: readonly string[] = [
  'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the “Software”), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
  'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
  'THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
];

/** What each face does in the app, in the traveller's language: every face either type set can use. */
export const FONT_USE: Record<string, MessageKey> = {
  Allo: 'licences.useInterface',
  Halant: 'licences.useTitles',
  Inter: 'licences.useInterface',
  'Material Symbols': 'licences.useIcons',
  'Noto Sans Devanagari': 'licences.useHindi',
  Poppins: 'licences.useTitles',
};
