// Text colour and highlight. BlockNote keeps any colour as a style's value but only draws its own
// names, so a picked colour ("#rrggbb") is handed to editor.css as --pick, which keeps it readable
// on light and dark paper. What's stored is always the colour as picked.

import { COLORS_DEFAULT, createStyleSpec } from "@blocknote/core";
import { readableOnWhite, tintOnWhite, toHex } from "@dovli/core";

function colorStyle(type: "textColor" | "backgroundColor") {
  const part = type === "textColor" ? "text" : "background";
  const css = type === "textColor" ? "color" : "backgroundColor";
  const span = () => document.createElement("span");
  return createStyleSpec(
    { type, propSchema: "string" },
    {
      render: (value) => {
        const dom = span();
        const hex = toHex(value);
        if (hex) {
          dom.setAttribute("data-custom", "");
          dom.style.setProperty("--pick", hex);
        }
        return { dom, contentDOM: dom };
      },
      // For copying and exports, on white and with no editor.css: a picked colour is made readable
      // there. Reading it back takes the colour as stored (data-value), not this one.
      toExternalHTML: (value) => {
        const dom = span();
        const hex = toHex(value);
        if (hex) dom.style[css] = type === "textColor" ? readableOnWhite(hex) : tintOnWhite(hex, 0.3);
        else if (value !== "default") dom.style[css] = COLORS_DEFAULT[value]?.[part] ?? value;
        return { dom, contentDOM: dom };
      },
      // Pasted or imported HTML gives "rgb(…)": keep one spelling.
      parse: (element) => {
        const style = element.tagName === "SPAN" ? element.style[css] : "";
        if (!style) return undefined;
        const own = element.dataset.styleType === type ? element.dataset.value : undefined;
        return own ?? toHex(style) ?? style;
      },
    },
  );
}

export const textColorStyle = colorStyle("textColor");
export const highlightStyle = colorStyle("backgroundColor");
