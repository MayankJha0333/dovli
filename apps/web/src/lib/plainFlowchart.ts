// Which Mermaid is drawn without asking the person first.
//
// Drawing Mermaid can load things from the web: pictures, styles and HTML in labels, each written in
// its own way in each kind of diagram. So nothing here looks for what loads. It knows the plain
// flowcharts the assistant is told to write (aiTasks.ts), line by line, and any other Mermaid waits
// for Apply.
//
// The patterns are matched against text from an AI, so they must never be slow to answer. A line is
// read with every run of spaces as one space and none around it, a very long one isn't read at all,
// and in each pattern no two parts side by side can take the same character.

import { tidyMermaid } from "@dovli/core";

// What labels hold: letters, digits, spaces and everyday punctuation, in any language. Left out are
// the signs that end a label or an arrow; each place below adds the ones that can't end it there.
const CHAR = /[\p{L}\p{M}\p{N} !#$%&'*+,/:;?^_~\u200D]|(?![\0-\x7F])[\p{P}\p{S}]/u.source;
const QUOTED = ` ?"(?:${CHAR}|[-.=()[\\]{}|])*" ?`;
const LABEL = `(?:${QUOTED}|(?:${CHAR}|[-.=]|\\((?:${CHAR}|[-.=])*\\))*)`;
const words = (also: string) => `(?:${QUOTED}|(?:${CHAR}|${also})+)`;

const NAME = /[\p{L}\p{M}\p{N}_]+(?:-[\p{L}\p{M}\p{N}_]+)*/u.source;
const SHAPES = ["((( )))", "(( ))", "([ ])", "( )", "[[ ]]", "[( )]", "[/ /]", "[ ]", "{{ }}", "{ }", "> ]"];
const SHAPE = `(?:${SHAPES.map((s) => s.replace(/[()[\]{}]/g, "\\$&").replace(" ", LABEL)).join("|")})`;

/** A box: its name, and maybe its shape with a label in it. */
const BOX = new RegExp(` ?${NAME}${SHAPE}? ?`, "uy");
const DASHES = "--(?:-+[>xo]?|[>xo])";
const EQUALS = "==(?:=+[>xo]?|[>xo])";
/** What joins two boxes: "&", or an arrow with or without words on it. */
const JOIN = new RegExp(
  [
    "&",
    `(?:[<xo]?(?:${DASHES}|${EQUALS}|-\\.+-[>xo]?)|~~~+)(?: ?\\|${words("[-.=()]")}\\|)?`,
    `[<xo]?--${words("[.=()]|-(?!-)")}${DASHES}`,
    `[<xo]?==${words("[-.()]|=(?!=)")}${EQUALS}`,
    `[<xo]?-\\.${words("[-=()]|\\.(?!\\.*-)")}\\.+-[>xo]?`,
  ].join("|"),
  "uy",
);
/** Boxes joined by arrows: A[Phone] -->|asks| B & C */
function boxes(line: string): boolean {
  let at = 0;
  const take = (part: RegExp) => {
    part.lastIndex = at;
    const found = part.test(line);
    if (found) at = part.lastIndex;
    return found;
  };
  while (take(BOX)) {
    if (at === line.length) return true;
    if (!take(JOIN)) return false;
  }
  return false;
}

const DIRECTION = " (?:TB|TD|BT|RL|LR)$";
const HEADER = new RegExp(`^(?:flowchart|graph)${DIRECTION}`);
/** Every line that can come after the header. */
const LINES: { test(line: string): boolean }[] = [
  { test: boxes },
  // A ";" in a group's bare name would end it, and what follows would be read as a line of its own.
  new RegExp(`^subgraph(?: (?:${NAME} ?)?\\[${LABEL}\\]| (?:${QUOTED}|(?![^;]*;)(?:${CHAR}|[-.=()])+))?$`, "u"),
  new RegExp(`^direction${DIRECTION}`),
  /^end$/,
];
const LONGEST = 500;
/** Never in a plain flowchart, not even in a label: the beginnings of addresses, HTML, code, comments, settings, $$maths$$ and icons (fa:fa-car). (An address is still one with a tab between its slashes.) */
const NEVER = /[\\`@]|%%|\$\$.*\$\$|:fa-|\/\t*\/|[#&](?!quot;|amp;)\w+;/;
/** A diagram's description. Mermaid ends one at the first "}" or line end, even inside quotes, and reads what follows as Mermaid again: everywhere else here, what's in quotes stays in quotes. */
const DESCRIPTION = /acc(?:descr|title)/i;
/** Words that style a diagram or make it load something when they start a statement (Mermaid knows them in this spelling only): on a new line, or after ";", "}" or "end". Elsewhere in a label they are words like any other. (A line starts after its own spaces only: reading on over the blank lines below it, from each of them, is slow when there are thousands.) */
const STATEMENT = /(?:^[ \t]*|(?:[;}]|(?<![\p{L}\p{M}_])end\b)\s*)(?:style|classDef|class|click|href|linkStyle|import)\b/mu;

/** When Mermaid can't read a diagram, it's drawn from the text tidyMermaid makes of it (excalidrawKit.ts), so that has to be plain as well. */
export const plainFlowchart = (code: string): boolean => isPlain(code) && isPlain(tidyMermaid(code));

function isPlain(code: string): boolean {
  const lines = code.split(/\r\n?|\n/);
  if (lines.some((l) => l.length > LONGEST) || NEVER.test(code) || DESCRIPTION.test(code) || STATEMENT.test(code)) return false;
  const [first, ...rest] = lines.map((l) => l.replace(/[ \t]+/g, " ").replace(/^ | ?;? ?$/g, "")).filter(Boolean);
  return !!first && HEADER.test(first) && rest.every((line) => LINES.some((form) => form.test(line)));
}
