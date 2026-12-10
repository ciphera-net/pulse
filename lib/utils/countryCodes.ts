// Country codes for the Search Console views: GSC reports ISO 3166-1 alpha-3 codes, while the flag set and every
// country name key on alpha-2. Full ISO 3166-1 coverage via i18n-iso-countries. A country's name comes from
// lib/dimensions/valueName (alpha3CountryName), so Search names a country as every other page does.

import countries from 'i18n-iso-countries'

/** Alpha-3 → alpha-2 (e.g. "USA" → "US"), or null for unknown codes. */
export function alpha3ToAlpha2(alpha3: string): string | null {
  return countries.alpha3ToAlpha2(alpha3.toUpperCase()) ?? null
}

/** Alpha-2 → alpha-3 (e.g. "US" → "USA"), or null for unknown codes. */
export function alpha2ToAlpha3(alpha2: string): string | null {
  return countries.alpha2ToAlpha3(alpha2.toUpperCase()) ?? null
}
