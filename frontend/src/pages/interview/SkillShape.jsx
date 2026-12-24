// The five dimensions as one shape, so a lopsided answer looks lopsided.
// Decorative: the same numbers are in the list beside it.

const R = 92;
const C = 130;
const at = (i, n, r) => {
  const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const ring = (n, r) => Array.from({ length: n }, (_, i) => at(i, n, r).map((v) => v.toFixed(1)).join(",")).join(" ");

export default function SkillShape({ dimensions, className = "" }) {
  const n = dimensions.length;
  const points = dimensions.map((d, i) => at(i, n, (R * Math.max(0.4, d.score)) / 10));
  return (
    <svg viewBox="-80 0 420 246" aria-hidden="true" className={className}>
      {[2.5, 5, 7.5, 10].map((v) => (
        <polygon key={v} points={ring(n, (R * v) / 10)} fill={v === 10 ? "rgb(255 255 255 / 0.05)" : "none"} stroke="rgb(255 255 255 / 0.2)" />
      ))}
      <g className="skill-shape">
        <polygon points={points.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}
          fill="rgb(255 225 77 / 0.82)" stroke="#fff3b0" strokeWidth="2" strokeLinejoin="round" />
      </g>
      {dimensions.map((d, i) => {
        const [x, y] = at(i, n, R + 17);
        // The drawing is shown at about 0.8 of its size, so 17.5 reads as 14px.
        return (
          <text key={d.key} x={x} y={y + 4} fontSize="17.5" fill="#dcd9f5"
            textAnchor={Math.abs(x - C) < 12 ? "middle" : x > C ? "start" : "end"}>
            {d.short.split(" ").map((word, line) => <tspan key={word} x={x} dy={line ? 19 : 0}>{word}</tspan>)}
          </text>
        );
      })}
    </svg>
  );
}
