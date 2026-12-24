// frontend/src/components/app/logoShapes.js
//
// The logo's geometry on a 64 x 64 grid, shared by LogoMark.jsx and the icon
// generator (scripts/generate-icons.mjs) so the site and its icons cannot
// drift apart. `small` is a heavier cut for 24 px and below, where the
// regular line would thin out.

export const LOGO = {
  regular: {
    loop: "M49.09 16.29A21 19 0 1 0 49.09 40.71",
    weight: 7.6,
    tail: "M10.38 36.89C13.38 41.89 16.1 52.5 11.5 59C18.5 58.4 20.1 54.73 27.1 50.23L21.17 41.06Z",
    bar: "M31.7 19.45L40.1 18.05L36.7 37.55L28.3 38.95Z",
  },
  small: {
    loop: "M50.17 16.76A21.5 19.5 0 1 0 50.17 40.24",
    weight: 9.4,
    tail: "M9.08 37.42C12.08 42.42 15.1 54 10.5 60.5C17.5 59.9 19.76 56.09 26.76 51.59L21.43 40.76Z",
    bar: "M30.7 19.7L41.1 18.3L37.7 37.3L27.3 38.7Z",
  },
};

// Paper line and highlighter bar in the room; red line and ink bar on paper
// (highlighter yellow disappears on white).
export const LOGO_TONES = {
  room: { line: "#f7f7fc", bar: "#ffe14d" },
  paper: { line: "#d3203f", bar: "#1b1938" },
};
