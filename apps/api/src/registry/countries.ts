// Country values: ISO 3166-1 alpha-2 codes, as stored in the data. Every country is
// listed, not only the ones in the sample data, so "assets in Japan" returns no rows
// rather than being rejected. English names come from the runtime (ICU).

import type { EnumValue } from "./types.ts";

const CODES = `
  AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ
  BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM
  DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS
  GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN
  KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ
  MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM
  PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV
  SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI
  VN VU WF WS YE YT ZA ZM ZW
`
  .trim()
  .split(/\s+/);

/** Everyday names the ICU name doesn't cover. */
const SYNONYMS: Record<string, string[]> = {
  AE: ["UAE"],
  CD: ["DR Congo", "Democratic Republic of the Congo"],
  CI: ["Ivory Coast"],
  CZ: ["Czech Republic"],
  GB: ["UK", "U.K.", "Britain", "Great Britain"],
  KR: ["Korea"],
  MM: ["Myanmar", "Burma"],
  MO: ["Macau"],
  NL: ["Holland"],
  PS: ["Palestine"],
  TR: ["Turkey"],
  US: ["USA", "U.S.", "U.S.A.", "America", "United States of America"],
};

const names = new Intl.DisplayNames(["en"], { type: "region" });

export const COUNTRIES: readonly EnumValue[] = CODES.map((code) => ({
  value: code,
  label: names.of(code) ?? code,
  synonyms: SYNONYMS[code],
}));
