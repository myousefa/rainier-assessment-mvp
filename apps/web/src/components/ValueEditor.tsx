import { type FieldInfo, isDecimalAmount } from "@app/shared";
import { type ReactNode, useId, useState } from "react";
import type { EditableRow } from "../filterRows.ts";
import { AiTag, EnumTag } from "./Tags.tsx";

type Props = {
  row: EditableRow;
  field: FieldInfo;
  /** The accessible name of the input, such as "Filter 2 value". */
  label: string;
  /** A pick from a list: the records re-run at once. */
  onChange: (row: EditableRow) => void;
  /** Typing: the records re-run once the typing pauses. */
  onType: (row: EditableRow) => void;
};

type Edit = (patch: Partial<EditableRow>) => void;

/** The value part of a filter row: the input that suits the field's type and the operator. */
export function ValueEditor({ row, field, label, onChange, onType }: Props) {
  // Any edit by hand makes the row the user's own: it loses its AI tag. A pick re-runs the
  // records at once; typed values wait for a pause in typing.
  const pick: Edit = (patch) => onChange({ ...row, ...patch, fromSearch: false });
  const typeValue: Edit = (patch) => onType({ ...row, ...patch, fromSearch: false });
  const box = (input: ReactNode) => <ValueBox fromSearch={row.fromSearch}>{input}</ValueBox>;

  if (row.op === "is_null" || row.op === "is_not_null") {
    return <span className="value-box value-none" />;
  }
  switch (field.type) {
    case "enum":
      return row.op === "in" ? (
        <EnumChoices row={row} field={field} label={label} pick={pick} />
      ) : (
        box(
          <select
            className="bare-select"
            aria-label={label}
            value={row.values[0] ?? ""}
            onChange={(event) => pick({ values: event.target.value ? [event.target.value] : [] })}
          >
            <option value="">Choose…</option>
            {field.values?.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>,
        )
      );
    case "boolean":
      return box(
        <select
          className="bare-select"
          aria-label={label}
          value={row.text}
          onChange={(event) => pick({ text: event.target.value })}
        >
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>,
      );
    case "date":
      return row.op === "during"
        ? box(
            <>
              <DateInput
                label={`${label}, first day`}
                value={row.text}
                onInput={(text) => typeValue({ text })}
              />
              <span className="muted">–</span>
              <DateInput
                label={`${label}, last day`}
                value={row.until}
                onInput={(until) => typeValue({ until })}
              />
            </>,
          )
        : box(<DateInput label={label} value={row.text} onInput={(text) => typeValue({ text })} />);
    case "number":
    case "percent":
      return box(
        <span className="number-input">
          <input
            type="number"
            step="any"
            className="bare-input num"
            aria-label={label}
            value={row.text}
            onChange={(event) => typeValue({ text: event.target.value })}
          />
          {field.type === "percent" ? <span className="unit">%</span> : null}
        </span>,
      );
    case "money":
      return (
        <MoneyInput
          label={label}
          currency={field.currency}
          value={row.text}
          fromSearch={row.fromSearch}
          onInput={(text) => typeValue({ text })}
        />
      );
    default:
      return box(
        <input
          className="bare-input"
          aria-label={label}
          maxLength={200}
          placeholder={row.op === "in" ? "Values, separated by commas" : undefined}
          value={row.text}
          onChange={(event) => typeValue({ text: event.target.value })}
        />,
      );
  }
}

function ValueBox({ fromSearch, children }: { fromSearch: boolean; children: ReactNode }) {
  return (
    <span className="value-box">
      {children}
      {fromSearch ? <AiTag /> : null}
    </span>
  );
}

function DateInput(props: { label: string; value: string; onInput: (value: string) => void }) {
  return (
    <input
      type="date"
      className="bare-input"
      aria-label={props.label}
      value={props.value}
      onChange={(event) => props.onInput(event.target.value)}
    />
  );
}

type MoneyProps = {
  label: string;
  /** The field's one currency: comparison values are in it. */
  currency: string | undefined;
  value: string;
  fromSearch: boolean;
  onInput: (value: string) => void;
};

/**
 * An amount as the API takes it: up to 15 digits and at most 2 decimal places. Until it is
 * one, the row is incomplete (so it isn't sent) and a note under the row says why.
 */
function MoneyInput({ label, currency, value, fromSearch, onInput }: MoneyProps) {
  const noteId = useId();
  const invalid = value.trim() !== "" && !isDecimalAmount(value.trim());
  return (
    <>
      <ValueBox fromSearch={fromSearch}>
        <span className="number-input">
          <input
            className="bare-input num"
            inputMode="decimal"
            aria-label={label}
            aria-invalid={invalid}
            aria-describedby={invalid ? noteId : undefined}
            value={value}
            onChange={(event) => onInput(event.target.value)}
          />
          {currency ? <span className="unit">{currency}</span> : null}
        </span>
      </ValueBox>
      {invalid ? (
        <p id={noteId} className="row-note">
          Enter an amount with up to 15 digits and at most 2 decimal places, such as 500000000 or
          1250.50.
        </p>
      ) : null}
    </>
  );
}

/** "is any of": the picked values as tags; a click opens the checkbox list below the row. */
function EnumChoices(props: { row: EditableRow; field: FieldInfo; label: string; pick: Edit }) {
  const { row, field, label, pick } = props;
  const [open, setOpen] = useState(false);
  const toggle = (value: string) =>
    pick({
      values: row.values.includes(value)
        ? row.values.filter((picked) => picked !== value)
        : [...row.values, value],
    });

  return (
    <>
      <button
        type="button"
        className="value-box value-button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((wasOpen) => !wasOpen)}
      >
        {row.values.length === 0 ? <span className="placeholder">Choose…</span> : null}
        {row.values.map((value) => (
          <EnumTag key={value} value={value} field={field} />
        ))}
        {row.fromSearch ? <AiTag /> : null}
      </button>
      {open ? (
        <fieldset className="row-extra choice-list">
          <legend className="visually-hidden">{field.label} values</legend>
          {field.values?.map((option) => (
            <label key={option.value} className="choice">
              <input
                type="checkbox"
                checked={row.values.includes(option.value)}
                onChange={() => toggle(option.value)}
              />
              <EnumTag value={option.value} field={field} />
            </label>
          ))}
        </fieldset>
      ) : null}
    </>
  );
}
