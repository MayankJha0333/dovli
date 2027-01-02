// Small SVG drawings as CSS backgrounds, shared by the page styles.

export const svg = (body: string, w: number, h: number, extra = "") =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}' ${extra}>${body}</svg>`,
  )}")`;
