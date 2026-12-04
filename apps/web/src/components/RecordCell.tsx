import type { CellValue, ColumnInfo, FieldInfo } from "@app/shared";
import { formatCell, formatMoneyExact } from "../format.ts";
import { CheckIcon } from "../icons.tsx";
import { EnumTag } from "./Tags.tsx";

type Props = {
  column: ColumnInfo;
  value: CellValue | undefined;
  /** The column's field in the catalog, for enum labels. */
  field: FieldInfo | undefined;
  /** The record's name: the first column, drawn in the primary text style. */
  isName: boolean;
};

export function RecordCell({ column, value, field, isName }: Props) {
  const className = `type-${column.type}${isName ? " cell-name" : ""}`;
  // Money is shown rounded, so the exact amount is a hover away.
  const title = typeof value === "object" && value !== null ? formatMoneyExact(value) : undefined;

  return (
    <td className={className} title={title}>
      {column.type === "enum" && typeof value === "string" ? (
        <EnumTag value={value} field={field} />
      ) : column.type === "boolean" && typeof value === "boolean" ? (
        <BooleanMark value={value} />
      ) : (
        formatCell(value, column.type)
      )}
    </td>
  );
}

function BooleanMark({ value }: { value: boolean }) {
  const text = value ? "Yes" : "No";
  return (
    <span className={`mark ${value ? "mark-on" : "mark-off"}`} title={text}>
      {value ? <CheckIcon /> : null}
      <span className="visually-hidden">{text}</span>
    </span>
  );
}
