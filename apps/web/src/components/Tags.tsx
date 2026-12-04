import type { FieldInfo } from "@app/shared";
import { humanize } from "../format.ts";

/** The number of tag colors in styles.css (.tag-0 to .tag-5). */
const TAG_COLORS = 6;

/** An enum value as a colored tag. A listed value keeps its color: its position in the list. */
export function EnumTag({ value, field }: { value: string; field: FieldInfo | undefined }) {
  const options = field?.values ?? [];
  const index = options.findIndex((option) => option.value === value);
  const label = options[index]?.label ?? humanize(value);
  // Grey is kept for values the catalog doesn't list, so a listed value never looks unknown.
  const color = index >= 0 ? `tag-${index % TAG_COLORS}` : "tag-neutral";
  return <span className={`tag ${color}`}>{label}</span>;
}

/** Marks what AI search filled in and the user hasn't edited since. */
export function AiTag() {
  return <span className="ai-tag">AI</span>;
}
