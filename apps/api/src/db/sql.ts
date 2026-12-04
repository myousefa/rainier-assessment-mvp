// A small SQL template tag. Every value written into sql`…` becomes a bind parameter, so text
// from a request can never become SQL. Fixed text from code, such as a registry fragment, is
// spliced in with `raw`, and pieces compose: a piece inside another keeps its own parameters.

export class Sql {
  constructor(
    /** The text around the values: always one more than `values`. */
    readonly strings: readonly string[],
    readonly values: readonly unknown[],
  ) {}

  /** The query as pg takes it, with the values numbered $1, $2, … in order. */
  toQuery(): { text: string; values: unknown[] } {
    const text = this.strings.reduce((out, part, i) => `${out}$${i}${part}`);
    return { text, values: [...this.values] };
  }
}

export function sql(strings: TemplateStringsArray, ...values: unknown[]): Sql {
  const text = [strings[0] ?? ""];
  const params: unknown[] = [];
  values.forEach((value, i) => {
    const after = strings[i + 1] ?? "";
    if (value instanceof Sql) {
      // Join the piece's first and last text onto the text around it.
      const [first = "", ...rest] = value.strings;
      text[text.length - 1] += first;
      text.push(...rest);
      text[text.length - 1] += after;
      params.push(...value.values);
    } else {
      params.push(value);
      text.push(after);
    }
  });
  return new Sql(text, params);
}

/** Fixed SQL text written in code. Never text that came from a request. */
export function raw(text: string): Sql {
  return new Sql([text], []);
}

export function join(pieces: readonly Sql[], separator: string): Sql {
  return pieces.reduce((out, piece) => sql`${out}${raw(separator)}${piece}`);
}
