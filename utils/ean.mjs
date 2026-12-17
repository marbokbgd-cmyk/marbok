const widths = "3211 2221 2122 1411 1132 1231 1114 1312 1213 3112".split(" ");
const patterns =
  "LLLLLL LLGLGG LLGGLG LLGGGL LGLLGG LGGLLG LGGGLL LGLGLG LGLGGL LGGLGL".split(
    " ",
  );
function read(a, n) {
  const digit = (i) => {
    const runs = a.slice(i, i + 4);
    const scale = runs.reduce((x, y) => x + y, 0) / 7;
    return runs.map((x) => Math.round(x / scale)).join("");
  };
  const guard = 3 + n * 4;
  const size = a.reduce((x, y) => x + y, 0) / (14 * n + 11);
  if (
    [...a.slice(0, 3), ...a.slice(guard, guard + 5), ...a.slice(-3)].some(
      (x) => x < size * 0.45 || x > size * 1.6,
    )
  )
    return;
  let value = "",
    parity = "";
  for (let i = 0; i < n * 2; i++) {
    const stripe = digit(3 + i * 4 + (i < n ? 0 : 5));
    let d = widths.indexOf(stripe);
    if (i < n) {
      parity += d < 0 ? "G" : "L";
      if (d < 0) d = widths.indexOf([...stripe].reverse().join(""));
    }
    if (d < 0) return;
    value += d;
  }
  if (n === 6) {
    const lead = patterns.indexOf(parity);
    if (lead < 0) return;
    value = lead + value;
  } else if (parity !== "LLLL") return;
  if (
    [...value]
      .reverse()
      .reduce((a, d, i) => a + Number(d) * (i % 2 ? 3 : 1), 0) %
      10 ===
    0
  )
    return value;
}
export function decode(row) {
  const threshold = (Math.min(...row) + Math.max(...row)) / 2;
  let dark = false,
    run = 0;
  const runs = [];
  for (const v of row) {
    if (v < threshold !== dark) {
      runs.push(run);
      run = 0;
      dark = !dark;
    }
    run++;
  }
  runs.push(run);
  for (let i = 1; i + 43 <= runs.length; i += 2) {
    for (const n of [6, 4]) {
      const length = 11 + 8 * n;
      if (i + length > runs.length) continue;
      const sample = runs.slice(i, i + length);
      const result = read(sample, n) || read(sample.reverse(), n);
      if (result) return result;
    }
  }
}
