// Fixed value sets, matching the CHECK constraints in docs/data-model.md §5.1.
// A label or synonym is accepted for its value, ignoring case: "Real estate" and
// "real estate" mean real_estate, but "realestate" means nothing.

import type { EnumValue } from "./types.ts";

export const STRATEGIES: readonly EnumValue[] = [
  { value: "venture", label: "Venture", synonyms: ["venture capital", "VC"] },
  { value: "growth", label: "Growth", synonyms: ["growth equity"] },
  { value: "buyout", label: "Buyout", synonyms: ["buyouts", "LBO"] },
  { value: "credit", label: "Credit", synonyms: ["private credit"] },
  { value: "real_estate", label: "Real estate" },
  { value: "infrastructure", label: "Infrastructure", synonyms: ["infra"] },
  { value: "secondaries", label: "Secondaries", synonyms: ["secondary"] },
];

export const GEOGRAPHIES: readonly EnumValue[] = [
  { value: "north_america", label: "North America" },
  { value: "europe", label: "Europe", synonyms: ["European"] },
  { value: "asia_pacific", label: "Asia-Pacific", synonyms: ["Asia Pacific", "APAC"] },
  { value: "latin_america", label: "Latin America", synonyms: ["LatAm"] },
  { value: "global", label: "Global", synonyms: ["worldwide"] },
];

export const FUND_STATUSES: readonly EnumValue[] = [
  { value: "raising", label: "Raising", synonyms: ["raising capital", "fundraising"] },
  { value: "investing", label: "Investing" },
  { value: "harvesting", label: "Harvesting" },
  { value: "closed", label: "Closed", synonyms: ["wound down"] },
];

export const ASSET_KINDS: readonly EnumValue[] = [
  { value: "company", label: "Company", synonyms: ["companies"] },
  { value: "property", label: "Property", synonyms: ["properties"] },
  { value: "credit", label: "Credit", synonyms: ["loan", "loans"] },
];

export const SECTORS: readonly EnumValue[] = [
  { value: "software", label: "Software" },
  { value: "fintech", label: "Fintech" },
  { value: "healthcare", label: "Healthcare", synonyms: ["health care"] },
  { value: "consumer", label: "Consumer" },
  { value: "energy", label: "Energy" },
  { value: "industrials", label: "Industrials (companies)" },
  { value: "robotics", label: "Robotics" },
  { value: "residential", label: "Residential" },
  { value: "industrial", label: "Industrial (properties)" },
  { value: "office", label: "Office" },
  { value: "retail", label: "Retail" },
];

export const FIRM_KINDS: readonly EnumValue[] = [
  { value: "manager", label: "Manager", synonyms: ["fund manager", "investment manager"] },
  { value: "service_provider", label: "Service provider" },
  { value: "bank_or_custodian", label: "Bank or custodian", synonyms: ["bank", "custodian"] },
  { value: "family_office", label: "Family office" },
  { value: "other", label: "Other" },
];

export const LEGAL_FORMS: readonly EnumValue[] = [
  { value: "corporation", label: "Corporation" },
  { value: "limited_liability_company", label: "LLC", synonyms: ["limited liability company"] },
  { value: "limited_partnership", label: "Limited partnership", synonyms: ["LP", "partnership"] },
  { value: "trust", label: "Trust", synonyms: ["trusts"] },
  { value: "foundation", label: "Foundation" },
  { value: "other", label: "Other" },
];

export const FUND_ENTITY_ROLES: readonly EnumValue[] = [
  { value: "primary", label: "Primary" },
  { value: "feeder", label: "Feeder" },
  { value: "parallel", label: "Parallel" },
  { value: "blocker", label: "Blocker" },
  { value: "co_invest_vehicle", label: "Co-invest vehicle" },
];

export const INSTRUMENTS: readonly EnumValue[] = [
  { value: "preferred_equity", label: "Preferred equity", synonyms: ["preferred shares"] },
  { value: "common_equity", label: "Common equity", synonyms: ["common shares"] },
  { value: "convertible_note", label: "Convertible note" },
  { value: "safe", label: "SAFE" },
  { value: "warrant", label: "Warrant" },
  { value: "debt", label: "Debt" },
  { value: "real_asset_interest", label: "Real asset interest" },
  { value: "lp_interest", label: "LP interest" },
];

export const RELATIONSHIP_KINDS: readonly EnumValue[] = [
  { value: "founded", label: "Founder", synonyms: ["founders", "co-founder"] },
  { value: "works_at", label: "Works at", synonyms: ["employee", "works for"] },
  { value: "advises", label: "Advisor", synonyms: ["adviser", "advised"] },
  { value: "board_member", label: "Board member", synonyms: ["board seat", "director"] },
];

/** The value a user's word stands for, or undefined if it isn't one of the set. */
export function matchEnumValue(values: readonly EnumValue[], input: string): string | undefined {
  const wanted = input.trim().toLowerCase();
  const names = (v: EnumValue) => [v.value, v.label, ...(v.synonyms ?? [])];
  return values.find((v) => names(v).some((name) => name.toLowerCase() === wanted))?.value;
}
