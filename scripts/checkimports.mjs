// Cek import yang dipakai di dashboard.tsx benar-benar diekspor oleh modulnya.
import { readFileSync } from "node:fs";

const dash = readFileSync("C:/Users/gosdo/Desktop/AI/Bot/artifacts/kraken-bot/src/pages/dashboard.tsx", "utf8");

// Ambil semua nama yang di-import dari tiap modul
const importRe = /import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g;
let m;
const out = [];
while ((m = importRe.exec(dash)) !== null)) {
  const names = m[1].split(",").map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean);
  const mod = m[2];
  if (!mod.startsWith(".") && !mod.startsWith("@/")) continue; // skip package imports
  let src;
  try {
    const base = mod.startsWith("@/")
      ? "C:/Users/gosdo/Desktop/AI/Bot/artifacts/kraken-bot/src/" + mod.slice(2)
      : "C:/Users/gosdo/Desktop/AI/Bot/artifacts/kraken-bot/src/pages/" + mod;
    for (const ext of ["", ".tsx", ".ts"]) {
      try { src = readFileSync(base + ext, "utf8"); break; } catch {}
    }
  } catch {}
  if (!src) { out.push(`MODULE NOT FOUND: ${mod}`); continue; }
  for (const n of names) {
    if (n === "useState" || n === "useEffect" || n === "useRef" || n === "useMemo") continue;
    if (!new RegExp(`\\b${n}\\b`).test(src)) out.push(`  MISSING export "${n}" in ${mod}`);
  }
}
writeOut(out);
function writeOut(o) {
  const fs = require("node:fs");
  fs.writeFileSync("C:/Users/gosdo/Desktop/AI/Bot/scripts/out.txt", o.length ? o.join("\n") : "ALL IMPORTS OK");
}
