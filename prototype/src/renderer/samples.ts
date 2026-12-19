/**
 * An invented patch of exactly 50,000 rows: 1,000 hunks of 50 rows.
 * Each hunk has 34 unchanged, 8 removed and 8 added rows.
 */
export function bigPatch(hunks = 1000) {
  const out = ['diff --git a/src/big.ts b/src/big.ts', '--- a/src/big.ts', '+++ b/src/big.ts']
  for (let h = 0; h < hunks; h++) {
    const start = 1 + h * 60
    out.push(`@@ -${start},42 +${start},42 @@`)
    for (let i = 0; i < 42; i++) {
      const line = start + i
      const long = i % 14 === 5 ? ' // a longer remark that does not fit next to the code in a split view, so this row has to wrap onto a second line' : ''
      if (i % 5 === 2) {
        out.push(`-  const total${line} = price(parcel, ${line}) + 12`)
        out.push(`+  const total${line} = price(parcel, ${line + 1}) + fee('zone')${long}`)
      } else out.push(`   if (parcel.kilos > ${line}) return limit(route, 'zone ${line % 9}')${long}`)
    }
  }
  return out.join('\n') + '\n'
}
