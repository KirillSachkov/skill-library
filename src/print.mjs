// Common parts of the answers in the terminal.
export function table(rows, indent = '  ') {
  if (!rows.length) return;
  const width = rows[0].map((_, i) => Math.max(...rows.map(r => String(r[i]).length)));
  for (const r of rows)
    console.log(
      indent +
        r
          .map((c, i) => String(c).padEnd(width[i]))
          .join('  ')
          .trimEnd(),
    );
}

// One piece of advice for all skills it suits.
export function advise(rows) {
  for (const advice of new Set(rows.map(r => r.advice).filter(Boolean))) {
    const same = rows.filter(r => r.advice === advice).map(r => r.name);
    const text = same.length === 1 ? advice.replace(/<имя>|<name>/g, same[0]) : advice;
    console.log(`  → ${same.join(', ')}: ${text}`);
  }
}
