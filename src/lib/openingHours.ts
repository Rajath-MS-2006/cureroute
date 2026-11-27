/**
 * Minimal OpenStreetMap `opening_hours` reader for the common shop formats:
 *   "24/7" · "Mo-Sa 09:00-21:00" · "Mo-Fr 08:00-13:00,16:00-20:00; Sa 09:00-14:00; Su off"
 *   "09:00-22:00" (every day) · "Mo,We,Fr 10:00-18:00" · "18:00-02:00" (past midnight)
 * Anything else (holidays, week numbers, comments...) returns "unknown" rather than guessing.
 */
const DAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;

export type OpenState = "open" | "closed" | "unknown" | "always";

function expandDays(spec: string): Set<number> | null {
  const out = new Set<number>();
  for (const part of spec.split(",")) {
    const m = part.trim().match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!m) return null;
    const a = DAYS.indexOf(m[1] as (typeof DAYS)[number]);
    const b = m[2] ? DAYS.indexOf(m[2] as (typeof DAYS)[number]) : a;
    for (let i = a; ; i = (i + 1) % 7) {
      out.add(i);
      if (i === b) break;
    }
  }
  return out;
}

const mins = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

export function openState(raw: string | null | undefined, now: Date = new Date()): OpenState {
  if (!raw) return "unknown";
  const s = raw.trim();
  if (/^24\/7$/.test(s) || /^Mo-Su 00:00-24:00$/.test(s)) return "always";
  const day = now.getDay();
  const t = now.getHours() * 60 + now.getMinutes();
  let decided: OpenState | null = null;

  for (const rule of s.split(";").map((r) => r.trim()).filter(Boolean)) {
    const m = rule.match(/^(?:([A-Za-z,\- ]+?)\s+)?((?:\d{1,2}:\d{2}-\d{1,2}:\d{2}\s*,?\s*)+|off|closed)$/);
    if (!m) return "unknown";
    const days = m[1] ? expandDays(m[1].replace(/\s+/g, "")) : new Set([0, 1, 2, 3, 4, 5, 6]);
    if (!days) return "unknown";
    const yesterday = (day + 6) % 7;
    const appliesToday = days.has(day);
    if (/^(off|closed)$/.test(m[2])) {
      if (appliesToday) decided = "closed"; // later rules override earlier ones
      continue;
    }
    let openNow = false;
    for (const range of m[2].split(",").map((r) => r.trim()).filter(Boolean)) {
      const [a, b] = range.split("-");
      const start = mins(a);
      const end = mins(b);
      if (end > start) {
        if (appliesToday && t >= start && t < end) openNow = true;
      } else {
        // past midnight, e.g. 18:00-02:00
        if ((appliesToday && t >= start) || (days.has(yesterday) && t < end)) openNow = true;
      }
    }
    if (appliesToday || openNow) decided = openNow ? "open" : "closed";
  }
  return decided ?? "closed";
}
