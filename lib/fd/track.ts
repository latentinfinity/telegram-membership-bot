// lib/fd/track.ts - Tracking: how often the ranking signals came true.
// League matches only (pasted matches have no results). Read only, except copyTracked().
//   copyTracked(): copies newly graded fd_fixtures rows into fd_track (permanent: only the
//   four averages and the real score), so the 30-day cleanup never loses them.
//   OUTPUT SIZE: Telegram refuses a message over 4096 characters, so the tracking text is split
//   into several messages (splitForTelegram), cut only at blank lines, each under 3500 characters.
//   BASELINE: every tracked match: home win, draw, away win, GG, Over 1.5, Over 2.5, Over 3.5,
//   the average total goals and the share of sides that scored 2+ goals. Every other group is
//   judged against these.
//   WIN: a side wins when its team scored more (a draw is not a win).
//   RX 2+ sides (the basketball ranking list, kept here as the reference) with the symbols:
//     ✅ D2 >= 3, ⭐ the side's X:Y number is bigger than its opponent's,
//     ❤️ T >= 60 (T from rx and the heart rate), 💥 the Neo rate is 2 or more.
//   RX 2+ BY NUMBER OF SYMBOLS and RX 2+ BY RX SIZE: see the blocks below.
//   SYMBOLS OUTSIDE RX (independent study): ⭐, 💥, ❤️ and ✅ applied to EVERY side.
//   DRAW: matches in the Draw list; hit = ended level.
//   RATE STUDY (the ranking's RATE 1.6+ section): Rate 1.6+ and Rate 2+ (studyRate from ranking.ts)
//   -> how often the predicted side (bigger t) won, split inside / outside RX 2+.
//   RATE 1.6+ BY SYMBOL: for the predicted side of every Rate 1.6+ match, with and without each of
//   ✅ ⭐ ❤️ 💥 🎯: how often it won. This shows which symbol pushes the accuracy.
//   🎯 on the Rate list (shot) = the side's own shot value is 57 or more (shotAtLeast from ranking.ts):
//     home a = (hs*(1/hc)*ac*(1/as))^(1/4), x = a/(1+a)*100; away b = (as*(1/ac)*hc*(1/hs))^(1/4),
//     y = b/(1+b)*100. (b = 1/a, so x + y = 100.)
//   DOUBLE CHANCE: the supported side (bigger t) wins OR the match is a draw. Tracked for Rate 1.6+,
//   Rate 1.6+ with 🎯, Rate 1.6+ without 🎯 and Rate 2+. Baseline: any side does not lose.
//   x/y SHOT (independent study): for EVERY match, the side whose x or y reaches the cut (55, 57, 60,
//   65): how often that side won, split by whether it is the Rate 1.6+ supported side.
//   N CHECK (the OVER 2 list): n = (hs*hc*as*ac)^(1/4). Final total (predicted home + away) exactly 3:
//   n above 1.5 against n of 1.5 or less -> Over 1.5 (2+ goals). Final total above 3 (4 or more): n above 2
//   against n of 2 or less -> Over 2.5 (3+ goals). Exact integer maths (nAbove15, nAbove2 from ranking.ts).
//   🎯 on the Over 2 list = the n check qualifies: Final total 3 with n > 1.5, or Final total 4+ with n > 2.
//   The FINAL home:away block splits the OVER 2 list by this 🎯 (with / without).
//   TEAM OVER 1.5: every side whose own Neo is 2 or more: scored 2+ goals / won the match.
//   C: C > 60 and f 3+ -> Over 2.5. C >= 65 and f 4+ -> Over 3.5.
//   FINAL t: t from 3 to 3.5 (both included) -> Over 2.5. t above 3.5 -> Over 3.5.
//   TSQUARE (independent study, every match): a = min(hs,ac)/max(hs,ac), b = min(as,hc)/max(as,hc),
//   Home = hs*ac*a, Away = as*hc*b, tsquare = (Home*Away)^(1/2). Since hs*ac*a = min(hs,ac)^2 and
//   as*hc*b = min(as,hc)^2, tsquare = min(hs,ac) * min(as,hc): computed exactly in 1/10000
//   (tsquare10000). Idea: a higher tsquare should mean more real total goals. Tracked by fixed bands,
//   cumulative cuts (0.75 up to 3.00), four equal-size groups and the correlation with the real total
//   goals. TSQUARE WITH f AND P: tsquare 2.00+ (TS_COMBO_CUT) together with f 4+ and with P 80+: does
//   tsquare add something on top of f and P, or does it only repeat them?
//   FINAL home:away: each side rounded to a whole number (finalSide from ranking.ts).
//   Final total (home + away) of 3 or more (the ranking's OVER 2 list), exactly 3, and 4 or more:
//   Over 2.5 and Over 3.5.
//   OVER P: P 75+ (the ranking's OVER list) and P 80+ -> Over 3.5 and Over 2.5.
//   f 4+ BY P TIER: matches with f 4.00 or more split by P (below 80, 80+, 83+, 85+, 90+).
//   f BANDS and h LIST: see the blocks below.
//   Every threshold includes its own number. A group under about 60 matches can swing by 12 points.
import { createAdminClient } from '@/lib/supabase/admin';
import {
  homePoint,
  awayPoint,
  rxQualifies,
  boomQualifies,
  neoParts400,
  isDraw,
  fHundredths,
  hHundredths,
  score2Xy,
  heartRates,
  trustT,
  studyRate,
  finalSide,
  finalT300,
  shotAtLeast,
  nAbove15,
  nAbove2,
} from '@/lib/fd/ranking';

const PAGE = 1000;
const MAX_PAGES = 40;
const SMALL_SAMPLE = 30;
const COLS = 'fd_match_id, comp_code, hs, hc, asc_, ac, real_home, real_away';
const TG_LIMIT = 3500; // Telegram refuses messages over 4096 characters
const SHOT_CUT = 57; // the cut of the 🎯 on the RATE 1.6+ list
const SHOT_TIERS = [55, 57, 60, 65]; // the cuts of the independent x/y shot study

// TSQUARE bands, in 1/10000 (1.00 = 10000). lo is included, hi is not included.
const TS_BANDS = [
  { label: 'below 0.50', lo: 0, hi: 5000 },
  { label: '0.50 to below 0.75', lo: 5000, hi: 7500 },
  { label: '0.75 to below 1.00', lo: 7500, hi: 10000 },
  { label: '1.00 to below 1.25', lo: 10000, hi: 12500 },
  { label: '1.25 to below 1.50', lo: 12500, hi: 15000 },
  { label: '1.50 to below 2.00', lo: 15000, hi: 20000 },
  { label: '2.00 or more', lo: 20000, hi: Infinity },
];
// TSQUARE cumulative cuts, in 1/10000. Each cut includes its own number (and overlaps the next cut).
const TS_CUTS = [7500, 10000, 12500, 15000, 20000, 25000, 30000];
const TS_COMBO_CUT = 20000; // the tsquare cut used together with f 4+ and with P 80+ (2.00, included)
const TS_GROUPS = 4; // equal-size groups of the tsquare study
const TS_MIN_FOR_GROUPS = 8; // fewer matches than this: no equal-size groups

// Splits the tracking text into messages under the limit, cutting only at blank lines.
function splitForTelegram(text: string): string[] {
  const blocks = text.split('\n\n');
  const messages: string[] = [];
  let current = '';
  const flush = () => {
    if (current) {
      messages.push(current);
      current = '';
    }
  };
  blocks.forEach((block) => {
    if (block.length > TG_LIMIT) {
      // one block alone is too long: cut it at line breaks
      flush();
      let part = '';
      block.split('\n').forEach((ln) => {
        if (part && part.length + ln.length + 1 > TG_LIMIT) {
          messages.push(part);
          part = ln;
        } else {
          part = part ? part + '\n' + ln : ln;
        }
      });
      if (part) messages.push(part);
      return;
    }
    if (current && current.length + block.length + 2 > TG_LIMIT) flush();
    current = current ? current + '\n\n' + block : block;
  });
  flush();
  return messages;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}
function hundredths(n: number): number {
  return Math.round(round2(n) * 100);
}

// NeoSum for OVER P: Neo Home + Neo Away, each = (1/4)*max + (3/4)*min.
function newScore(hs: number, hc: number, as: number, ac: number): number {
  const home = 0.25 * Math.max(hs, ac) + 0.75 * Math.min(hs, ac);
  const away = 0.25 * Math.max(as, hc) + 0.75 * Math.min(as, hc);
  return home + away;
}

// P = 100 * sqrt(A*B) / (1 + sqrt(A*B)). null when A*B is not usable.
function pValue(a: number, b: number): number | null {
  const ab = a * b;
  if (!isFinite(ab) || ab < 0) return null;
  const s = Math.sqrt(ab);
  const p = (100 * s) / (1 + s);
  return isFinite(p) ? p : null;
}

// C: A = (6/7)*min(ac,hc) + (1/7)*max(ac,hc), B = (6/7)*min(as,hs) + (1/7)*max(as,hs).
// Returns A*7 times B*7 with the averages in hundredths, exact integers.
//   aH7 = 6*min(acH,hcH) + max(acH,hcH),  bH7 = 6*min(asH,hsH) + max(asH,hsH).
// A*B = aH7*bH7 / 490000. C = 100*sqrt(A*B)/(1+sqrt(A*B)) is above 60 exactly when A*B > 2.25,
// that is aH7*bH7 > 1,102,500, and is 65 or more exactly when A*B >= 169/49, that is
// aH7*bH7 >= 1,690,000.
function cProduct700(hsH: number, hcH: number, asH: number, acH: number): number {
  const aH7 = 6 * Math.min(acH, hcH) + Math.max(acH, hcH);
  const bH7 = 6 * Math.min(asH, hsH) + Math.max(asH, hsH);
  return aH7 * bH7;
}

// TSQUARE, exact, in 1/10000 (1.00 = 10000). Averages in hundredths.
//   a = min(hs,ac)/max(hs,ac), b = min(as,hc)/max(as,hc)
//   Home = hs*ac*a = min(hs,ac)^2, Away = as*hc*b = min(as,hc)^2
//   tsquare = (Home*Away)^(1/2) = min(hs,ac) * min(as,hc)
// With hundredths the product is in 1/10000. A zero average gives 0 (Home or Away is 0).
function tsquare10000(hsH: number, hcH: number, asH: number, acH: number): number {
  return Math.min(hsH, acH) * Math.min(asH, hcH);
}

// ✅ test (same rule as the ranking list), exact integer maths, averages in hundredths.
//   X = hs/hc + ac/as = N / (hc*as),  Y = as/ac + hc/hs = N / (ac*hs),  N = hs*as + ac*hc
//   D2 = |X - Y|. big = D2 >= 3.
//   null when hs, hc, as or ac is 0 (no supporting result).
function d2Info(hsH: number, hcH: number, asH: number, acH: number): { big: boolean } | null {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return null;
  const B = (n: number) => BigInt(n);
  const n = B(hsH) * B(asH) + B(acH) * B(hcH);
  const diff = B(acH) * B(hsH) - B(hcH) * B(asH);
  const absDiff = diff < B(0) ? -diff : diff;
  const den = B(hcH) * B(asH) * B(acH) * B(hsH);
  return { big: n * absDiff >= B(3) * den };
}

// True when the main formula favours the home side (Home point > Away point), exact, same
// rule as the ranking list. Averages in hundredths.
function mainIsHome(hsH: number, hcH: number, asH: number, acH: number): boolean {
  const B = (n: number) => BigInt(n);
  const hundred = B(100);
  const nh = B(hsH) * B(acH);
  const dh = (hundred + B(hcH)) * (hundred + B(asH));
  const na = B(asH) * B(hcH);
  const da = (hundred + B(acH)) * (hundred + B(hsH));
  return nh * da > na * dh;
}

// ── Copy graded matches into the permanent table ──────────────────────────
export async function copyTracked(): Promise<{ ok: boolean; copied: number; error?: string }> {
  try {
    const supabase = createAdminClient();
    const g = await supabase
      .from('fd_fixtures')
      .select('fd_match_id, comp_code, match_date, hs, hc, asc_, ac, real_home, real_away')
      .eq('status', 'graded')
      .not('hs', 'is', null)
      .not('hc', 'is', null)
      .not('asc_', 'is', null)
      .not('ac', 'is', null)
      .not('real_home', 'is', null)
      .not('real_away', 'is', null)
      .limit(1000);
    if (g.error) return { ok: false, copied: 0, error: 'could not read graded fixtures' };
    const src = (g.data ?? []) as unknown as {
      fd_match_id: number;
      comp_code: string;
      match_date: string;
      hs: number | string;
      hc: number | string;
      asc_: number | string;
      ac: number | string;
      real_home: number;
      real_away: number;
    }[];
    if (src.length === 0) return { ok: true, copied: 0 };
    const rows = src.map((r) => ({
      fd_match_id: r.fd_match_id,
      comp_code: r.comp_code,
      match_date: r.match_date,
      hs: Number(r.hs),
      hc: Number(r.hc),
      asc_: Number(r.asc_),
      ac: Number(r.ac),
      real_home: r.real_home,
      real_away: r.real_away,
    }));
    const up = await supabase
      .from('fd_track')
      .upsert(rows, { onConflict: 'fd_match_id', ignoreDuplicates: true })
      .select('fd_match_id');
    if (up.error) return { ok: false, copied: 0, error: 'could not save the tracking rows' };
    return { ok: true, copied: (up.data ?? []).length };
  } catch (e) {
    console.error('copyTracked failed');
    return { ok: false, copied: 0, error: 'something went wrong' };
  }
}

// ── Reading ───────────────────────────────────────────────────────────────
type TrackRow = {
  fd_match_id: number;
  comp_code: string;
  hs: number | string;
  hc: number | string;
  asc_: number | string;
  ac: number | string;
  real_home: number;
  real_away: number;
};

async function fetchRows(
  code: string | null
): Promise<{ ok: true; rows: TrackRow[] } | { ok: false; error: string }> {
  try {
    const supabase = createAdminClient();
    const rows: TrackRow[] = [];
    for (let p = 0; p < MAX_PAGES; p++) {
      const from = p * PAGE;
      const res = code
        ? await supabase
            .from('fd_track')
            .select(COLS)
            .eq('comp_code', code)
            .order('fd_match_id', { ascending: true })
            .range(from, from + PAGE - 1)
        : await supabase
            .from('fd_track')
            .select(COLS)
            .order('fd_match_id', { ascending: true })
            .range(from, from + PAGE - 1);
      if (res.error) return { ok: false, error: 'could not read the tracking' };
      const part = (res.data ?? []) as unknown as TrackRow[];
      part.forEach((r) => rows.push(r));
      if (part.length < PAGE) break;
    }
    return { ok: true, rows };
  } catch (e) {
    console.error('track fetch failed');
    return { ok: false, error: 'something went wrong' };
  }
}

export type TrackComp = { code: string; name: string; count: number };

export async function listTrackComps(): Promise<
  { ok: true; comps: TrackComp[]; total: number } | { ok: false; error: string }
> {
  try {
    const supabase = createAdminClient();
    const counts: Record<string, number> = {};
    let total = 0;
    for (let p = 0; p < MAX_PAGES; p++) {
      const from = p * PAGE;
      const res = await supabase
        .from('fd_track')
        .select('comp_code')
        .order('fd_match_id', { ascending: true })
        .range(from, from + PAGE - 1);
      if (res.error) return { ok: false, error: 'could not read the tracking' };
      const part = (res.data ?? []) as unknown as { comp_code: string }[];
      part.forEach((r) => {
        counts[r.comp_code] = (counts[r.comp_code] ?? 0) + 1;
        total++;
      });
      if (part.length < PAGE) break;
    }
    const cp = await supabase.from('fd_competitions').select('code, name');
    const names: Record<string, string> = {};
    ((cp.data ?? []) as unknown as { code: string; name: string }[]).forEach((c) => {
      names[c.code] = c.name;
    });
    const comps: TrackComp[] = Object.keys(counts).map((code) => ({
      code,
      name: names[code] ? names[code] : code,
      count: counts[code],
    }));
    comps.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, comps, total };
  } catch (e) {
    console.error('track comps failed');
    return { ok: false, error: 'something went wrong' };
  }
}

// ── Averages ──────────────────────────────────────────────────────────────
type Acc = { n: number; won: number; sumWon: number; sumOther: number };
const newAcc = (): Acc => ({ n: 0, won: 0, sumWon: 0, sumOther: 0 });

function addTo(a: Acc, value: number, hit: boolean) {
  if (!isFinite(value)) return;
  a.n++;
  if (hit) {
    a.won++;
    a.sumWon += value;
  } else {
    a.sumOther += value;
  }
}
function avg(sum: number, n: number): string {
  return n > 0 ? (sum / n).toFixed(3) : '-';
}
function pct(a: Acc): string {
  return a.n > 0 ? Math.round((a.won * 100) / a.n) + '%' : '-';
}

// One line: the average of the ones that came true, and the lift against the rest.
// lift = Main / (Main + Others) x 100. 50 = no difference.
function line(label: string, a: Acc, hitWord: string, _otherWord: string): string {
  const otherN = a.n - a.won;
  let lift = '-';
  if (a.won > 0 && otherN > 0) {
    const main = a.sumWon / a.won;
    const others = a.sumOther / otherN;
    const t = main + others;
    if (t > 0) lift = ((main / t) * 100).toFixed(1);
  }
  return label + '   ' + hitWord + ' ' + avg(a.sumWon, a.won) + ' | lift ' + lift + '   (n ' + a.n + ')';
}

// f band counters: how many matches, and how many had 2+, 3+ and 4+ goals.
type FBand = { n: number; o15: number; o25: number; o35: number };
const newBand = (): FBand => ({ n: 0, o15: 0, o25: 0, o35: 0 });
function fpct(hits: number, n: number): string {
  return n > 0 ? Math.round((hits * 100) / n) + '% (' + hits + ' of ' + n + ')' : '-';
}
// Adds one match to a goal band (Over 2.5 and Over 3.5 only).
function addGoals(b: FBand, goals: number) {
  b.n++;
  if (goals >= 3) b.o25++;
  if (goals >= 4) b.o35++;
}

// Goal band with the total goals too (the tsquare study): matches, sum of goals, Over 1.5, 2.5, 3.5.
type GoalBand = { n: number; goals: number; o15: number; o25: number; o35: number };
const newGoalBand = (): GoalBand => ({ n: 0, goals: 0, o15: 0, o25: 0, o35: 0 });
function addGoalBand(b: GoalBand, goals: number) {
  b.n++;
  b.goals += goals;
  if (goals >= 2) b.o15++;
  if (goals >= 3) b.o25++;
  if (goals >= 4) b.o35++;
}
// Two goal bands put together (for example "with" + "without" = all).
function mergeGoalBand(a: GoalBand, b: GoalBand): GoalBand {
  return {
    n: a.n + b.n,
    goals: a.goals + b.goals,
    o15: a.o15 + b.o15,
    o25: a.o25 + b.o25,
    o35: a.o35 + b.o35,
  };
}
function goalBandLine(label: string, b: GoalBand): string {
  return (
    label + ': ' + b.n + ' matches | avg goals ' + (b.n > 0 ? (b.goals / b.n).toFixed(2) : '-') +
    ' | Over 1.5 ' + fpct(b.o15, b.n) +
    ' | Over 2.5 ' + fpct(b.o25, b.n) +
    ' | Over 3.5 ' + fpct(b.o35, b.n)
  );
}
// Pearson correlation between two lists of numbers. null when it cannot be computed.
function pearson(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 3 || ys.length !== n) return null;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += xs[i];
    sy += ys[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  const den = Math.sqrt(sxx * syy);
  if (!(den > 0)) return null;
  const r = sxy / den;
  return isFinite(r) ? r : null;
}

// Win counter. Used for the RX symbol, Team Over 1.5, C, Final t, double chance, n check and OVER P counters.
type WinCount = { n: number; won: number };
const newWin = (): WinCount => ({ n: 0, won: 0 });
function addWin(w: WinCount, won: boolean) {
  w.n++;
  if (won) w.won++;
}

// A symbol (or the predicted side) counted on every side (all) and on the sides outside RX 2+ (out).
type Sym = { all: WinCount; out: WinCount };
const newSym = (): Sym => ({ all: newWin(), out: newWin() });
function addSym(s: Sym, won: boolean, inRx: boolean) {
  addWin(s.all, won);
  if (!inRx) addWin(s.out, won);
}
function symLines(label: string, s: Sym): string[] {
  return [
    label,
    '  All sides: ' + s.all.n + ' sides, won ' + fpct(s.all.won, s.all.n),
    '  Outside RX 2+: ' + s.out.n + ' sides, won ' + fpct(s.out.won, s.out.n),
  ];
}
// Rate study lines: all matches, inside RX 2+ (all minus outside) and outside RX 2+.
function rateLines(label: string, s: Sym): string[] {
  const inN = s.all.n - s.out.n;
  const inW = s.all.won - s.out.won;
  return [
    label + ': ' + s.all.n + ' matches',
    '  Predicted side won: ' + fpct(s.all.won, s.all.n),
    '  Predicted side is an RX 2+ side: ' + inN + ' matches, won ' + fpct(inW, inN),
    '  Predicted side outside RX 2+: ' + s.out.n + ' matches, won ' + fpct(s.out.won, s.out.n),
  ];
}
// One x/y shot line: all sides with the cut, the Rate 1.6+ supported side (all minus out) and the rest.
function shotLine(label: string, s: Sym): string {
  const inN = s.all.n - s.out.n;
  const inW = s.all.won - s.out.won;
  return (
    label + ': ' + s.all.n + ' sides, won ' + fpct(s.all.won, s.all.n) +
    ' | the Rate 1.6+ side ' + inN + ', won ' + fpct(inW, inN) +
    ' | not the Rate 1.6+ side ' + s.out.n + ', won ' + fpct(s.out.won, s.out.n)
  );
}
// A symbol split: the predicted side with the symbol (w) and without it (wo).
type Split = { w: WinCount; wo: WinCount };
const newSplit = (): Split => ({ w: newWin(), wo: newWin() });
function addSplit(s: Split, has: boolean, won: boolean) {
  addWin(has ? s.w : s.wo, won);
}
function splitLine(label: string, s: Split): string {
  return (
    label + ' with: ' + s.w.n + ' sides, won ' + fpct(s.w.won, s.w.n) +
    ' | without: ' + s.wo.n + ' sides, won ' + fpct(s.wo.won, s.wo.n)
  );
}
// One goal line: matches, Over 3.5 and Over 2.5.
function tierLine(label: string, b: FBand): string {
  return label + ': ' + b.n + ' matches | Over 3.5 ' + fpct(b.o35, b.n) + ' | Over 2.5 ' + fpct(b.o25, b.n);
}
// One plain hit line: matches and the percentage of hits.
function hitLine(label: string, w: WinCount, hitWord: string): string {
  return label + ': ' + w.n + ' matches | ' + hitWord + ' ' + fpct(w.won, w.n);
}

export async function trackMessages(
  code: string | null
): Promise<{ ok: true; messages: string[] } | { ok: false; error: string }> {
  try {
    let name = 'All leagues';
    if (code !== null) {
      const supabase = createAdminClient();
      const cp = await supabase.from('fd_competitions').select('name').eq('code', code).maybeSingle();
      name =
        cp.data && typeof (cp.data as { name?: string }).name === 'string'
          ? (cp.data as { name: string }).name
          : code;
    }
    const got = await fetchRows(code);
    if (!got.ok) return got;
    const rows = got.rows;

    const winAcc = newAcc();
    const rxAcc = newAcc();
    const drawAcc = newAcc();
    const f3 = newBand();
    const f4 = newBand();
    const f5 = newBand();
    const hBand = newBand();
    const starSides = newWin(); // RX 2+ sides with ⭐
    const heartSides = newWin(); // RX 2+ sides with ❤️
    const starHeartSides = newWin(); // RX 2+ sides with ⭐ and ❤️
    const boomSides = newWin(); // RX 2+ sides with 💥 (Neo rate 2+)
    const starHeartBoomSides = newWin(); // RX 2+ sides with ⭐, ❤️ and 💥 together
    const symCount = [newWin(), newWin(), newWin(), newWin(), newWin()]; // RX 2+ sides by number of symbols (0 to 4)
    const rxBands = [0, 1, 2].map(() => ({ all: newWin(), heart: newWin(), noHeart: newWin() })); // rx 2-3, 3-4, 4+
    const notRxSides = newWin(); // every side that is not an RX 2+ side (the baseline outside RX)
    const symStar = newSym(); // ⭐ on every side
    const symBoom = newSym(); // 💥 on every side
    const symHeart = newSym(); // ❤️ (T 60+) on every side
    const symTickMain = newSym(); // ✅ (D2 3+): the side with the bigger main point
    const rate16 = newSym(); // Rate study: Rate 1.6+ -> the predicted side won
    const rate2 = newSym(); // Rate study: Rate 2+ -> the predicted side won
    const rateBySym = { tick: newSplit(), star: newSplit(), heart: newSplit(), boom: newSplit(), shot: newSplit() }; // Rate 1.6+ by symbol
    let rateNoResult = 0; // matches with a zero average (no rate result)
    const dcRate16 = newWin(); // double chance: Rate 1.6+ supported side wins or draw
    const dcRate16Shot = newWin(); // same, Rate 1.6+ with 🎯
    const dcRate16NoShot = newWin(); // same, Rate 1.6+ without 🎯
    const dcRate2 = newWin(); // same, Rate 2+
    const shotSym = SHOT_TIERS.map(() => newSym()); // x/y shot study: the side at or above each cut
    const n15Hi = newWin(); // Final total = 3 and n > 1.5 -> Over 1.5 (2+ goals)
    const n15Lo = newWin(); // Final total = 3 and n <= 1.5 -> Over 1.5 (2+ goals)
    const n2Hi = newWin(); // Final total 4+ and n > 2 -> Over 2.5 (3+ goals)
    const n2Lo = newWin(); // Final total 4+ and n <= 2 -> Over 2.5 (3+ goals)
    const teamOver15 = newWin(); // Team Over 1.5 sides (team Neo 2+): the team scored 2+ goals
    const teamOver15Won = newWin(); // same sides: the team won the actual match
    const c60f3Over25 = newWin(); // C > 60 and f 3+ -> Over 2.5 (3+ goals)
    const c65f4Over35 = newWin(); // C >= 65 and f 4+ -> Over 3.5 (4+ goals)
    const finalT3Over25 = newWin(); // Final t from 3 to 3.5 (both included) -> Over 2.5 (3+ goals)
    const finalT35Over35 = newWin(); // Final t above 3.5 -> Over 3.5 (4+ goals)
    const tsBands = TS_BANDS.map(() => newGoalBand()); // tsquare fixed bands (no overlap)
    const tsCuts = TS_CUTS.map(() => newGoalBand()); // tsquare cumulative cuts (overlap)
    const tsList: { ts: number; goals: number }[] = []; // every match: tsquare (1/10000) and real total goals
    let totalGoalsAll = 0; // sum of the real total goals of every tracked match
    const tsF4Hi = newGoalBand(); // f 4+ and tsquare 2.00+
    const tsF4Lo = newGoalBand(); // f 4+ and tsquare below 2.00
    const tsHiF4No = newGoalBand(); // tsquare 2.00+ and f below 4
    const tsP80Hi = newGoalBand(); // P 80+ and tsquare 2.00+
    const tsP80Lo = newGoalBand(); // P 80+ and tsquare below 2.00
    const tsHiP80No = newGoalBand(); // tsquare 2.00+ and P below 80
    const finalTot3Plus = newBand(); // Final total (home + away) 3 or more (the OVER 2 list)
    const finalTot3 = newBand(); // Final total exactly 3
    const finalTot4Plus = newBand(); // Final total 4 or more
    const finalMix = newBand(); // OVER 2 list matches with 🎯 (the n check qualifies)
    const finalNoMix = newBand(); // OVER 2 list matches without 🎯
    const p75 = newBand(); // P 75+ (the OVER list)
    const pOver35 = newWin(); // P 80+ -> Over 3.5
    const p80Over25 = newWin(); // P 80+ -> Over 2.5
    const tierBelow80 = newBand(); // f 4+ and P below 80
    const tier80 = newBand(); // f 4+ and P 80+
    const tier83 = newBand(); // f 4+ and P 83+
    const tier85 = newBand(); // f 4+ and P 85+
    const tier90 = newBand(); // f 4+ and P 90+
    let matches = 0;
    let overCount = 0;
    let over15Count = 0;
    let over35Count = 0;
    let ggCount = 0;
    let sides2Plus = 0;
    let homeWinCount = 0;
    let drawCount = 0;
    let awayWinCount = 0;
    let drawMatches = 0;
    let drawHits = 0;

    rows.forEach((r) => {
      const hs = round2(Number(r.hs));
      const hc = round2(Number(r.hc));
      const as = round2(Number(r.asc_));
      const ac = round2(Number(r.ac));
      if (![hs, hc, as, ac].every((n) => isFinite(n))) return;
      matches++;
      const hsH = hundredths(hs);
      const hcH = hundredths(hc);
      const asH = hundredths(as);
      const acH = hundredths(ac);
      const rh = r.real_home;
      const ra = r.real_away;
      const hp = homePoint(hs, hc, as, ac);
      const ap = awayPoint(hs, hc, as, ac);
      const homeWon = rh > ra;
      const awayWon = ra > rh;
      const goals = rh + ra;

      // Baseline counts for every match.
      if (homeWon) homeWinCount++;
      else if (awayWon) awayWinCount++;
      else drawCount++;
      if (rh >= 1 && ra >= 1) ggCount++;
      if (goals >= 2) over15Count++;
      if (goals >= 3) overCount++;
      if (goals >= 4) over35Count++;
      if (rh >= 2) sides2Plus++;
      if (ra >= 2) sides2Plus++;
      totalGoalsAll += goals;

      addTo(winAcc, hp, homeWon);
      addTo(winAcc, ap, awayWon);
      const q = rxQualifies(hsH, hcH, asH, acH);
      if (q.home) addTo(rxAcc, hp / ap, homeWon);
      if (q.away) addTo(rxAcc, ap / hp, awayWon);

      // Symbol values for this match (used by the RX 2+ lines and by the study of every side).
      const xy = score2Xy(hsH, hcH, asH, acH);
      const hr = heartRates(hsH, hcH, asH, acH);
      const bm = boomQualifies(hsH, hcH, asH, acH);
      const d2 = d2Info(hsH, hcH, asH, acH);
      const rxTick = d2 !== null && d2.big;

      // RX 2+ sides: the symbols (⭐, ❤️ with T 60+, 💥), the number of symbols (✅ counted too) and
      // the rx size band.
      const rxSide = (rx: number, rate: number | null, won: boolean, star: boolean, boom: boolean) => {
        const t = rate !== null ? trustT(rx, rate) : null;
        const heart = t !== null && t >= 60;
        if (star) addWin(starSides, won);
        if (heart) addWin(heartSides, won);
        if (star && heart) addWin(starHeartSides, won);
        if (boom) addWin(boomSides, won);
        if (star && heart && boom) addWin(starHeartBoomSides, won);
        const count = (rxTick ? 1 : 0) + (star ? 1 : 0) + (heart ? 1 : 0) + (boom ? 1 : 0);
        addWin(symCount[count], won);
        const band = rx < 3 ? rxBands[0] : rx < 4 ? rxBands[1] : rxBands[2];
        addWin(band.all, won);
        addWin(heart ? band.heart : band.noHeart, won);
      };
      if (q.home) rxSide(hp / ap, hr !== null ? hr.rateHome : null, homeWon, xy.x > xy.y, bm.home);
      if (q.away) rxSide(ap / hp, hr !== null ? hr.rateAway : null, awayWon, xy.y > xy.x, bm.away);

      // SYMBOLS OUTSIDE RX (independent study): the same symbol rules on EVERY side.
      // rx of a side = its point / the opponent's point (null when the opponent's point is 0).
      const sideInfo = [
        {
          won: homeWon,
          inRx: q.home,
          rx: ap > 0 ? hp / ap : null,
          rate: hr !== null ? hr.rateHome : null,
          star: xy.x > xy.y,
          boom: bm.home,
        },
        {
          won: awayWon,
          inRx: q.away,
          rx: hp > 0 ? ap / hp : null,
          rate: hr !== null ? hr.rateAway : null,
          star: xy.y > xy.x,
          boom: bm.away,
        },
      ];
      sideInfo.forEach((si) => {
        if (!si.inRx) addWin(notRxSides, si.won);
        if (si.star) addSym(symStar, si.won, si.inRx);
        if (si.boom) addSym(symBoom, si.won, si.inRx);
        if (si.rx !== null && si.rate !== null) {
          const tAll = trustT(si.rx, si.rate);
          if (tAll !== null && tAll >= 60) addSym(symHeart, si.won, si.inRx);
        }
      });
      // ✅ (D2 3+) is one number for the match: the side with the bigger main point.
      if (rxTick) {
        const mainHome = mainIsHome(hsH, hcH, asH, acH);
        addSym(symTickMain, mainHome ? homeWon : awayWon, mainHome ? q.home : q.away);
      }

      if (isDraw(hsH, hcH, asH, acH)) {
        drawMatches++;
        const level = rh === ra;
        if (level) drawHits++;
        addTo(drawAcc, Math.abs(hp - ap), level);
      }

      const fH = fHundredths(hs, hc, as, ac);

      // Neo parts in 1/400 (exact integers). 2 = 800.
      const neo = neoParts400(hsH, hcH, asH, acH);

      // TEAM OVER 1.5: a team whose Neo is 2 or more (800 or more).
      // Counted twice per side: the team scored 2+ goals, and the team won the actual match
      // (scored more than its opponent; a draw is not a win).
      if (neo.home >= 800) {
        addWin(teamOver15, rh >= 2);
        addWin(teamOver15Won, homeWon);
      }
      if (neo.away >= 800) {
        addWin(teamOver15, ra >= 2);
        addWin(teamOver15Won, awayWon);
      }

      // C: C > 60 and f 3+ (fH 300 or more) -> Over 2.5. C >= 65 and f 4+ (fH 400 or more) -> Over 3.5.
      // Exact: C > 60 <=> product > 1,102,500. C >= 65 <=> product >= 1,690,000 (product = A*7 x B*7, hundredths).
      const cProd = cProduct700(hsH, hcH, asH, acH);
      if (cProd > 1102500 && fH >= 300) {
        addWin(c60f3Over25, goals >= 3);
      }
      if (cProd >= 1690000 && fH >= 400) {
        addWin(c65f4Over35, goals >= 4);
      }

      // FINAL t = tH + tA, exact in 1/300: 3 = 900, 3.5 = 1050.
      // t from 3 to 3.5 (both included) -> Over 2.5. t above 3.5 -> Over 3.5.
      const finalT = finalT300(hsH, acH) + finalT300(asH, hcH);
      if (finalT >= 900 && finalT <= 1050) {
        addWin(finalT3Over25, goals >= 3);
      }
      if (finalT > 1050) {
        addWin(finalT35Over35, goals >= 4);
      }

      // TSQUARE (independent, every match): tsquare = min(hs,ac) x min(as,hc), exact in 1/10000.
      // Counted in the fixed bands (no overlap), in the cumulative cuts (overlap, cut included),
      // and kept in a list for the equal-size groups and the correlation with the real total goals.
      // Also together with f 4+ (fH 400 or more): tsquare 2.00+ or below 2.00 (TS_COMBO_CUT).
      const tsH2 = tsquare10000(hsH, hcH, asH, acH);
      tsList.push({ ts: tsH2, goals });
      TS_BANDS.forEach((bd, k) => {
        if (tsH2 >= bd.lo && tsH2 < bd.hi) addGoalBand(tsBands[k], goals);
      });
      TS_CUTS.forEach((cut, k) => {
        if (tsH2 >= cut) addGoalBand(tsCuts[k], goals);
      });
      const tsHigh = tsH2 >= TS_COMBO_CUT;
      if (fH >= 400) {
        addGoalBand(tsHigh ? tsF4Hi : tsF4Lo, goals);
      } else if (tsHigh) {
        addGoalBand(tsHiF4No, goals);
      }

      // FINAL home:away: each side rounded to a whole number. Total 3 or more (the OVER 2 list),
      // exactly 3, and 4 or more. The OVER 2 list is also split by its 🎯: Final total 3 with n > 1.5,
      // or Final total 4+ with n > 2.
      const finalTotal = finalSide(hsH, acH) + finalSide(asH, hcH);
      const overTarget =
        (finalTotal === 3 && nAbove15(hsH, hcH, asH, acH)) || (finalTotal >= 4 && nAbove2(hsH, hcH, asH, acH));
      if (finalTotal >= 3) {
        addGoals(finalTot3Plus, goals);
        addGoals(overTarget ? finalMix : finalNoMix, goals);
      }
      if (finalTotal === 3) addGoals(finalTot3, goals);
      if (finalTotal >= 4) addGoals(finalTot4Plus, goals);

      // N CHECK (the OVER 2 list): n = (hs*hc*as*ac)^(1/4).
      // Final total exactly 3: n > 1.5 against n <= 1.5 -> Over 1.5 (2+ goals).
      // Final total above 3 (4+): n > 2 against n <= 2 -> Over 2.5 (3+ goals).
      if (finalTotal === 3) {
        addWin(nAbove15(hsH, hcH, asH, acH) ? n15Hi : n15Lo, goals >= 2);
      }
      if (finalTotal >= 4) {
        addWin(nAbove2(hsH, hcH, asH, acH) ? n2Hi : n2Lo, goals >= 3);
      }

      // RATE STUDY (independent, every match): Rate 1.6+ and Rate 2+ -> the predicted side (the side
      // with the bigger t) won, split by whether that side is an RX 2+ side. A zero average = no result.
      // Rate 1.6+ is also split by each symbol of the predicted side (✅ ⭐ ❤️ 💥 🎯 shot 57+).
      // DOUBLE CHANCE: the predicted side wins or the match is a draw (the side does not lose).
      const sr = studyRate(hsH, hcH, asH, acH);
      const shotMain = shotAtLeast(hsH, hcH, asH, acH, SHOT_CUT);
      const rateHome = sr !== null && sr.ge16 && sr.side === 'Home';
      const rateAway = sr !== null && sr.ge16 && sr.side === 'Away';
      if (sr === null) {
        rateNoResult++;
      } else {
        const predictedWon = sr.side === 'Home' ? homeWon : sr.side === 'Away' ? awayWon : false;
        const predictedInRx = sr.side === 'Home' ? q.home : sr.side === 'Away' ? q.away : false;
        if (sr.ge16) addSym(rate16, predictedWon, predictedInRx);
        if (sr.ge2) addSym(rate2, predictedWon, predictedInRx);
        if (sr.ge16 && sr.side !== 'Tie') {
          const isHome = sr.side === 'Home';
          const rxP = isHome ? (ap > 0 ? hp / ap : null) : hp > 0 ? ap / hp : null;
          const rtP = hr !== null ? (isHome ? hr.rateHome : hr.rateAway) : null;
          const tP = rxP !== null && rtP !== null ? trustT(rxP, rtP) : null;
          const hasShot = isHome ? shotMain.home : shotMain.away;
          addSplit(rateBySym.tick, rxTick, predictedWon);
          addSplit(rateBySym.star, isHome ? xy.x > xy.y : xy.y > xy.x, predictedWon);
          addSplit(rateBySym.heart, tP !== null && tP >= 60, predictedWon);
          addSplit(rateBySym.boom, isHome ? bm.home : bm.away, predictedWon);
          addSplit(rateBySym.shot, hasShot, predictedWon);
          // Double chance: the supported side does not lose.
          const notLost = isHome ? !awayWon : !homeWon;
          addWin(dcRate16, notLost);
          addWin(hasShot ? dcRate16Shot : dcRate16NoShot, notLost);
          if (sr.ge2) addWin(dcRate2, notLost);
        }
      }

      // x/y SHOT (independent study): for every match, the side whose x or y reaches each cut
      // (x + y = 100, so at most one side). Counted for all, and apart when it is not the Rate 1.6+ side.
      SHOT_TIERS.forEach((cut, k) => {
        const sh = shotAtLeast(hsH, hcH, asH, acH, cut);
        if (sh.home) addSym(shotSym[k], homeWon, rateHome);
        if (sh.away) addSym(shotSym[k], awayWon, rateAway);
      });

      // OVER P: A = f (2 decimals), B = NeoSum. P 75+ (the OVER list) and P 80+ -> Over 3.5 and Over 2.5.
      // f 4+ (fH 400 or more) by P tier: below 80, 80+, 83+, 85+, 90+.
      // Also P 80+ together with tsquare 2.00+ (and tsquare 2.00+ with P below 80).
      const overP = pValue(fH / 100, newScore(hs, hc, as, ac));
      if (overP !== null) {
        if (overP >= 75) addGoals(p75, goals);
        if (overP >= 80) {
          addWin(pOver35, goals >= 4);
          addWin(p80Over25, goals >= 3);
          addGoalBand(tsHigh ? tsP80Hi : tsP80Lo, goals);
        } else if (tsHigh) {
          addGoalBand(tsHiP80No, goals);
        }
        if (fH >= 400) {
          if (overP < 80) addGoals(tierBelow80, goals);
          if (overP >= 80) addGoals(tier80, goals);
          if (overP >= 83) addGoals(tier83, goals);
          if (overP >= 85) addGoals(tier85, goals);
          if (overP >= 90) addGoals(tier90, goals);
        }
      }

      // f bands: 5+ (5.00 and above), 4+ (4.00 to 4.99), 3+ (3.00 to 3.99).
      if (fH >= 500) {
        f5.n++;
        if (goals >= 4) f5.o35++;
      } else if (fH >= 400) {
        f4.n++;
        if (goals >= 4) f4.o35++;
        if (goals >= 3) f4.o25++;
      } else if (fH >= 300) {
        f3.n++;
        if (goals >= 3) f3.o25++;
        if (goals >= 2) f3.o15++;
      }

      // h list: f 3.00 or more and h 3.00 or more.
      if (fH >= 300) {
        const hH = hHundredths(fH, hcH, acH);
        if (hH !== null && hH >= 300) {
          hBand.n++;
          if (goals >= 3) hBand.o25++;
          if (goals >= 4) hBand.o35++;
        }
      }
    });

    if (matches === 0) {
      return {
        ok: true,
        messages: ['TRACKING - ' + name + '\n\nNo finished matches are tracked here yet. Matches appear after they are graded.'],
      };
    }

    // TSQUARE: equal-size groups (sorted by tsquare, smallest first) and the correlation.
    // Matches with the same tsquare can fall in two groups when the cut is in the middle of them.
    const tsSorted = tsList.slice().sort((a, b) => a.ts - b.ts);
    const tsGroups = Array.from({ length: TS_GROUPS }, () => ({ band: newGoalBand(), lo: -1, hi: -1 }));
    if (tsSorted.length >= TS_MIN_FOR_GROUPS) {
      tsSorted.forEach((m, i) => {
        const g = tsGroups[Math.min(TS_GROUPS - 1, Math.floor((i * TS_GROUPS) / tsSorted.length))];
        if (g.lo < 0) g.lo = m.ts;
        g.hi = m.ts;
        addGoalBand(g.band, m.goals);
      });
    }
    const tsCorr = pearson(
      tsList.map((m) => m.ts / 10000),
      tsList.map((m) => m.goals)
    );
    const tsFmt = (h2: number) => (h2 / 10000).toFixed(2);
    const comboLabel = tsFmt(TS_COMBO_CUT);

    const out: string[] = [];
    out.push('TRACKING - ' + name);
    out.push('Matches tracked: ' + matches + (matches < SMALL_SAMPLE ? '  (small sample, under ' + SMALL_SAMPLE + ': averages can jump)' : ''));
    out.push('');
    out.push('BASELINE (every tracked match: what happens with no filter)');
    out.push('Home won: ' + fpct(homeWinCount, matches));
    out.push('Draw: ' + fpct(drawCount, matches));
    out.push('Away won: ' + fpct(awayWinCount, matches));
    out.push('Both teams scored (GG): ' + fpct(ggCount, matches));
    out.push('Over 1.5 (2+ goals): ' + fpct(over15Count, matches));
    out.push('Over 2.5 (3+ goals): ' + fpct(overCount, matches));
    out.push('Over 3.5 (4+ goals): ' + fpct(over35Count, matches));
    out.push('Average total goals per match: ' + (totalGoalsAll / matches).toFixed(2));
    out.push('A team scored 2+ goals (any side): ' + fpct(sides2Plus, matches * 2));
    out.push('');
    out.push('WIN (a side wins when its team scored more)');
    out.push('Sides: ' + winAcc.n + ', won ' + winAcc.won + ' (' + pct(winAcc) + ')');
    out.push(line('Score', winAcc, 'winners', 'others'));
    out.push('RX 2+ sides: ' + rxAcc.n + ', won ' + rxAcc.won + ' (' + pct(rxAcc) + ')');
    out.push(line('RX   ', rxAcc, 'winners', 'others'));
    out.push('RX 2+ with ⭐: ' + starSides.n + ' sides, won ' + fpct(starSides.won, starSides.n));
    out.push('RX 2+ with ❤️: ' + heartSides.n + ' sides, won ' + fpct(heartSides.won, heartSides.n));
    out.push('RX 2+ with ⭐ and ❤️: ' + starHeartSides.n + ' sides, won ' + fpct(starHeartSides.won, starHeartSides.n));
    out.push('RX 2+ with 💥: ' + boomSides.n + ' sides, won ' + fpct(boomSides.won, boomSides.n));
    out.push('RX 2+ with ⭐, ❤️ and 💥: ' + starHeartBoomSides.n + ' sides, won ' + fpct(starHeartBoomSides.won, starHeartBoomSides.n));
    out.push('');
    out.push('RX 2+ BY NUMBER OF SYMBOLS (✅ ⭐ ❤️ 💥 counted on each RX 2+ side)');
    symCount.forEach((w, i) => {
      out.push(i + ' symbols: ' + w.n + ' sides, won ' + fpct(w.won, w.n));
    });
    out.push('');
    out.push('RX 2+ BY RX SIZE (is ❤️ only a big rx?)');
    ['rx 2 to 3', 'rx 3 to 4', 'rx 4 or more'].forEach((label, i) => {
      const b = rxBands[i];
      out.push(
        label + ': ' + b.all.n + ' sides, won ' + fpct(b.all.won, b.all.n) +
          ' | with ❤️ ' + b.heart.n + ', won ' + fpct(b.heart.won, b.heart.n) +
          ' | without ❤️ ' + b.noHeart.n + ', won ' + fpct(b.noHeart.won, b.noHeart.n)
      );
    });
    out.push('');
    out.push('SYMBOLS OUTSIDE RX (independent: the same symbol rules on every side, not only RX 2+)');
    out.push('Sides that are not RX 2+: ' + notRxSides.n + ' sides, won ' + fpct(notRxSides.won, notRxSides.n));
    symLines('⭐ X:Y bigger than the opponent', symStar).forEach((l) => out.push(l));
    symLines('💥 Neo rate 2+', symBoom).forEach((l) => out.push(l));
    symLines('❤️ T 60+ (rx of the side, any value)', symHeart).forEach((l) => out.push(l));
    symLines('✅ D2 3+, the side with the bigger main point', symTickMain).forEach((l) => out.push(l));
    out.push('');
    out.push('DRAW');
    out.push('Draw list matches: ' + drawMatches + ', ended level ' + drawHits + ' (' + (drawMatches > 0 ? Math.round((drawHits * 100) / drawMatches) + '%' : '-') + ')');
    out.push(line('Difference', drawAcc, 'draws', 'others'));
    out.push('');
    out.push('RATE STUDY (the ranking RATE 1.6+ section; every match, not only RX 2+)');
    rateLines('Rate 1.6+', rate16).forEach((l) => out.push(l));
    rateLines('Rate 2+', rate2).forEach((l) => out.push(l));
    if (rateNoResult > 0) out.push('No rate result (a zero average): ' + rateNoResult + ' matches');
    out.push('');
    out.push('RATE 1.6+ BY SYMBOL (the predicted side; which symbol pushes the accuracy?)');
    out.push(splitLine('✅', rateBySym.tick));
    out.push(splitLine('⭐', rateBySym.star));
    out.push(splitLine('❤️', rateBySym.heart));
    out.push(splitLine('💥', rateBySym.boom));
    out.push(splitLine('🎯 (x/y ' + SHOT_CUT + '+)', rateBySym.shot));
    out.push('');
    out.push('DOUBLE CHANCE (the Rate 1.6+ supported side wins or the match is a draw)');
    out.push('Baseline, any side does not lose: ' + fpct(matches + drawCount, matches * 2));
    out.push(hitLine('Rate 1.6+', dcRate16, 'double chance'));
    out.push(hitLine('Rate 1.6+ with 🎯', dcRate16Shot, 'double chance'));
    out.push(hitLine('Rate 1.6+ without 🎯', dcRate16NoShot, 'double chance'));
    out.push(hitLine('Rate 2+', dcRate2, 'double chance'));
    out.push('');
    out.push('x/y SHOT (independent: every match, the side whose x or y reaches the cut; x + y = 100)');
    SHOT_TIERS.forEach((cut, k) => {
      out.push(shotLine('x/y ' + cut + '+', shotSym[k]));
    });
    out.push('');
    out.push('N CHECK (the OVER 2 list; n = (hs x hc x as x ac)^(1/4); Final total = predicted home + away)');
    out.push(hitLine('Final total = 3, n above 1.5', n15Hi, 'Over 1.5'));
    out.push(hitLine('Final total = 3, n 1.5 or less', n15Lo, 'Over 1.5'));
    out.push(hitLine('Final total 4+, n above 2', n2Hi, 'Over 2.5'));
    out.push(hitLine('Final total 4+, n 2 or less', n2Lo, 'Over 2.5'));
    out.push('');
    out.push('TEAM OVER 1.5 (the team Neo is 2 or more)');
    out.push('Team Over 1.5 sides: ' + teamOver15.n);
    out.push('  Scored 2+: ' + fpct(teamOver15.won, teamOver15.n));
    out.push('  Won the match: ' + fpct(teamOver15Won.won, teamOver15Won.n));
    out.push('');
    out.push('C (from the conceded and the scored averages)');
    out.push('C above 60 and f 3+: ' + c60f3Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(c60f3Over25.won, c60f3Over25.n));
    out.push('C 65+ and f 4+: ' + c65f4Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(c65f4Over35.won, c65f4Over35.n));
    out.push('');
    out.push('FINAL t (t = tH + tA)');
    out.push('t from 3 to 3.5 (both included): ' + finalT3Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(finalT3Over25.won, finalT3Over25.n));
    out.push('t above 3.5: ' + finalT35Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(finalT35Over35.won, finalT35Over35.n));
    out.push('');
    out.push('TSQUARE BY BAND (tsquare = min(hs,ac) x min(as,hc); every match; does a higher tsquare give more goals?)');
    out.push('Baseline: avg goals ' + (totalGoalsAll / matches).toFixed(2) + ' | Over 1.5 ' + fpct(over15Count, matches) + ' | Over 2.5 ' + fpct(overCount, matches) + ' | Over 3.5 ' + fpct(over35Count, matches));
    TS_BANDS.forEach((bd, k) => {
      out.push(goalBandLine('tsquare ' + bd.label, tsBands[k]));
    });
    out.push('');
    out.push('TSQUARE CUTS (tsquare at or above the cut; each cut includes its own number)');
    TS_CUTS.forEach((cut, k) => {
      out.push(goalBandLine('tsquare ' + tsFmt(cut) + '+', tsCuts[k]));
    });
    out.push('');
    out.push('TSQUARE IN ' + TS_GROUPS + ' EQUAL GROUPS (matches sorted by tsquare, the same number of matches in each group)');
    if (tsSorted.length >= TS_MIN_FOR_GROUPS) {
      tsGroups.forEach((g, i) => {
        out.push(goalBandLine('Group ' + (i + 1) + ' of ' + TS_GROUPS + ' (tsquare ' + tsFmt(g.lo) + ' to ' + tsFmt(g.hi) + ')', g.band));
      });
    } else {
      out.push('Not enough matches yet (under ' + TS_MIN_FOR_GROUPS + ').');
    }
    out.push('Correlation, tsquare and real total goals: ' + (tsCorr !== null ? tsCorr.toFixed(3) : '-') + '   (n ' + tsList.length + ')');
    out.push('');
    out.push('TSQUARE WITH f AND P (tsquare ' + comboLabel + '+ together with f 4+ and with P 80+: does tsquare add something?)');
    out.push('Baseline: avg goals ' + (totalGoalsAll / matches).toFixed(2) + ' | Over 1.5 ' + fpct(over15Count, matches) + ' | Over 2.5 ' + fpct(overCount, matches) + ' | Over 3.5 ' + fpct(over35Count, matches));
    out.push(goalBandLine('f 4+ (all)', mergeGoalBand(tsF4Hi, tsF4Lo)));
    out.push(goalBandLine('f 4+ and tsquare ' + comboLabel + '+', tsF4Hi));
    out.push(goalBandLine('f 4+ and tsquare below ' + comboLabel, tsF4Lo));
    out.push(goalBandLine('tsquare ' + comboLabel + '+ and f below 4', tsHiF4No));
    out.push(goalBandLine('P 80+ (all)', mergeGoalBand(tsP80Hi, tsP80Lo)));
    out.push(goalBandLine('P 80+ and tsquare ' + comboLabel + '+', tsP80Hi));
    out.push(goalBandLine('P 80+ and tsquare below ' + comboLabel, tsP80Lo));
    out.push(goalBandLine('tsquare ' + comboLabel + '+ and P below 80', tsHiP80No));
    out.push('');
    out.push('FINAL home:away (each side rounded to a whole number; the ranking OVER 2 list)');
    out.push(tierLine('Final total 3+', finalTot3Plus));
    out.push(tierLine('Final total = 3', finalTot3));
    out.push(tierLine('Final total 4+', finalTot4Plus));
    out.push(tierLine('Final total 3+ with 🎯 (n check)', finalMix));
    out.push(tierLine('Final total 3+ without 🎯', finalNoMix));
    out.push('');
    out.push('f BANDS (f = Score 2 x total scored)');
    out.push('f 3+ (3.00 to 3.99): ' + f3.n + ' matches');
    out.push('  Over 2.5: ' + fpct(f3.o25, f3.n));
    out.push('  Over 1.5: ' + fpct(f3.o15, f3.n));
    out.push('f 4+ (4.00 to 4.99): ' + f4.n + ' matches');
    out.push('  Over 3.5: ' + fpct(f4.o35, f4.n));
    out.push('  Over 2.5: ' + fpct(f4.o25, f4.n));
    out.push('f 5+ (5.00 and above): ' + f5.n + ' matches');
    out.push('  Over 3.5: ' + fpct(f5.o35, f5.n));
    out.push('');
    out.push('h LIST (matches with f 3.00+ and h 3.00+, h = f x g)');
    out.push('Matches: ' + hBand.n);
    out.push('  Over 2.5: ' + fpct(hBand.o25, hBand.n));
    out.push('  Over 3.5: ' + fpct(hBand.o35, hBand.n));
    out.push('');
    out.push('OVER P (P from f and NeoSum; the ranking OVER list is P 75+)');
    out.push(tierLine('P 75+', p75));
    out.push('P 80+ : ' + pOver35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(pOver35.won, pOver35.n));
    out.push('  Over 2.5: ' + fpct(p80Over25.won, p80Over25.n));
    out.push('');
    out.push('f 4+ BY P TIER (f 4.00 or more, split by P)');
    out.push(tierLine('P below 80', tierBelow80));
    out.push(tierLine('P 80+', tier80));
    out.push(tierLine('P 83+', tier83));
    out.push(tierLine('P 85+', tier85));
    out.push(tierLine('P 90+', tier90));
    out.push('');
    out.push('Lift = winners avg / (winners avg + others avg) x 100. 50 = no difference. Draw: a draw has a SMALL difference, so a lift below 50 is the good sign there.');
    out.push('Symbols: ✅ = D2 3+ (D2 = |X - Y|, X = hs/hc + ac/as, Y = as/ac + hc/hs). ⭐ = the side X:Y number was bigger than its opponent. ❤️ = T (trust) was 60 or more. 💥 = the Neo rate (Neo Home/Neo Away for a home side, Neo Away/Neo Home for an away side) was 2 or more. A draw counts as not winning.');
    out.push('RX 2+ by number of symbols = how many of ✅ ⭐ ❤️ 💥 an RX 2+ side has. RX 2+ by rx size = rx from 2 up to 3, from 3 up to 4, and 4 or more, each split by with / without ❤️.');
    out.push('Symbols outside RX: the same rules on every side (2 sides per match). All sides = every side with the symbol. Outside RX 2+ = only the sides with the symbol that are not RX 2+ sides. ❤️ uses the side rx whatever its value. ✅ is one number for the match: the side with the bigger main point is counted. Compare each line with the baseline above.');
    out.push('Rate study: tH = 27/40 x 1/hc + 9/40 x 1/as + 3/40 x hs + 1/40 x ac. tA = 27/40 x 1/ac + 9/40 x 1/hs + 3/40 x as + 1/40 x hc. Rate = the bigger of tH and tA divided by the smaller. The predicted side is the side with the bigger t. Every match is counted except matches with a zero average. Rate 2+ is a part of Rate 1.6+. Predicted side won = that team scored more (a draw counts as not winning). Rate 1.6+ by symbol = the predicted side of each Rate 1.6+ match, with and without each symbol.');
    out.push('🎯 on the Rate list = x/y shot ' + SHOT_CUT + '+: home a = (hs x 1/hc x ac x 1/as)^(1/4) and x = a/(1+a) x 100; away b = (as x 1/ac x hc x 1/hs)^(1/4) and y = b/(1+b) x 100. b = 1/a, so x + y = 100 and only one side can reach a cut above 50. The 🎯 goes on the Rate 1.6+ supported side only when its own value reaches the cut. The x/y shot block tracks the side at each cut (55, 57, 60, 65) on every match: "the Rate 1.6+ side" = that side is also the Rate 1.6+ predicted side. A formula that divides by 0 (hc, as, ac or hs equal 0) gives no shot.');
    out.push('Double chance = the Rate 1.6+ supported side wins OR the match is a draw (home side: 1X, away side: X2). Compare it with the "Predicted side won" lines above and with the baseline (the share of sides that do not lose, any side). Rate 2+ is a part of Rate 1.6+; 🎯 in the double chance lines is the Rate list 🎯 (x/y shot ' + SHOT_CUT + '+).');
    out.push('N check: n = (hs x hc x as x ac)^(1/4), the fourth root of the four averages multiplied. It looks at the OVER 2 list by its Final total (predicted home + away, not the real goals): Final total exactly 3 with n above 1.5 against n of 1.5 or less, hit = Over 1.5 (2+ goals); Final total 4 or more with n above 2 against n of 2 or less, hit = Over 2.5 (3+ goals). n of exactly 1.5 or 2 falls in the "or less" group. Compare the two lines of each pair, and with the Over 1.5 and Over 2.5 baselines above.');
    out.push('🎯 on the Over 2 list = the n check qualifies: Final total 3 with n above 1.5, or Final total 4 or more with n above 2 (n is shown in brackets next to each match in the ranking). "Final total 3+ with 🎯 / without 🎯" splits the OVER 2 list by it (Over 3.5 and Over 2.5 percentages). It is a different 🎯 from the Rate list one.');
    out.push('Team Over 1.5 = a team whose own Neo (Neo Home for the home team, Neo Away for the away team) is 2 or more (2 included). Neo Home = 1/4 x bigger + 3/4 x smaller of (hs, ac). Neo Away = the same with (as, hc). Both teams of one match can be counted. Scored 2+ = that team scored 2 or more goals. Compare with the baseline line for a team scoring 2+.');
    out.push('C: A = 6/7 x smaller conceded + 1/7 x bigger conceded, B = 6/7 x smaller scored + 1/7 x bigger scored, C = P formula on A and B. C above 60 = strictly more than 60. C 65+ = 65 included. f 3+ = f of 3.00 or more, f 4+ = f of 4.00 or more.');
    out.push('Final t = tH + tA, where tH = 1/3 x bigger + 2/3 x smaller of (hs, ac) and tA = the same with (as, hc); t from 3 to 3.5 includes both 3 and 3.5, t above 3.5 does not include 3.5. Final home:away = each side ((1/3 x bigger + 2/3 x smaller) x (smaller / bigger)) rounded to the nearest whole number (0.5 goes up); Final total = home + away. The Final total groups overlap (3+ holds 3 and 4+).');
    out.push('TSQUARE: a = smaller / bigger of (hs, ac), b = smaller / bigger of (as, hc). Home = hs x ac x a, Away = as x hc x b, tsquare = square root of (Home x Away). This is the same as the smaller of (hs, ac) x the smaller of (as, hc). By band = fixed ranges that do not overlap (the lower number is included, the upper number is not). Cuts = tsquare at or above the number (the groups overlap). Equal groups = all matches sorted by tsquare and split into ' + TS_GROUPS + ' parts with the same number of matches. Avg goals = real home + away goals divided by the matches. Correlation goes from -1 to 1: 0 = no link, above 0 = a higher tsquare goes with more goals. If tsquare carries signal, avg goals and the Over percentages should rise from the first band / group to the last, and stay above the baseline line.');
    out.push('TSQUARE with f and P: "f 4+ (all)" = f 4.00 or more, then split by tsquare ' + comboLabel + '+ (included) and below ' + comboLabel + '. "tsquare ' + comboLabel + '+ and f below 4" = high tsquare matches that are NOT in f 4+. Same for P 80+ (P 80 included). If "f 4+ and tsquare ' + comboLabel + '+" is clearly above "f 4+ and tsquare below ' + comboLabel + '", tsquare adds something on top of f. If "tsquare ' + comboLabel + '+ and f below 4" is still above the baseline, tsquare carries signal that f does not see. Same reading for P. The groups with f / P are small: do not chase gaps under about 10 points.');
    out.push('f 4+ by P tier: the tiers from P 80+ upwards overlap (a match with P 90+ is also in P 85+, 83+ and 80+). P below 80 is the rest of f 4+. P 75+ holds P 80+.');
    out.push('Over 1.5 = 2+ goals, Over 2.5 = 3+ goals, Over 3.5 = 4+ goals. The C groups can overlap each other and the f bands. A group under about 60 matches can swing by about 12 points, so do not chase small gaps.');
    out.push('Averages of matches that already finished. No accuracy is promised.');
    // Telegram refuses a message over 4096 characters: send the text as several messages.
    return { ok: true, messages: splitForTelegram(out.join('\n')) };
  } catch (e) {
    console.error('track messages failed');
    return { ok: false, error: 'something went wrong' };
  }
}
