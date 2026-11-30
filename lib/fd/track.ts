// lib/fd/track.ts - Tracking: average ranking numbers of what came true, and the lift against the rest.
// League matches only (pasted matches have no results). Read only, except copyTracked().
//   copyTracked(): copies newly graded fd_fixtures rows into fd_track (permanent: only the
//   four averages and the real score), so the 30-day cleanup never loses them.
//   OUTPUT SIZE: Telegram refuses a message over 4096 characters, so the tracking text is split
//   into several messages (splitForTelegram), cut only at blank lines, each under 3500 characters.
//   BASELINE: every tracked match: home win, draw, away win, GG (both scored), Over 1.5, Over 2.5
//   and Over 3.5 percentages, to judge every other group against.
//   WIN: every side's main point; won = that team scored more. RX 2+ sides: rx value.
//   STAR: RX 2+ sides whose X:Y number (Score 2 x average scored, rounded half up) was bigger than
//   the opponent's. Reports how often star sides won, against RX sides without a star.
//   HEART: RX 2+ sides whose T (trust) was 60 or more (60 included), the same rule as the ranking
//   list. Reports how often heart sides won, how often sides with BOTH star and heart won, and
//   sides without a heart for comparison (including sides with no heart result).
//   BOOM (💥): RX 2+ sides whose Neo rate was 2 or more (2 included), the same rule as the
//   ranking list (boomQualifies). Home side: Neo Home / Neo Away. Away side:
//   Neo Away / Neo Home. Reports how often 💥 sides won (the accuracy), and how often
//   sides with star, heart AND 💥 together won.
//   TRUST: tracked on its own, not decided by the star or the heart. Every RX 2+ side that has a
//   heart rate gets T (trustT from rx and the heart rate). Reports how often the sides with
//   T of 60 or more (60 included) won.
//   SYMBOLS OUTSIDE RX (independent study, like the rate study): the same symbol rules applied to
//   EVERY side (990 sides for 495 matches), not only RX 2+ sides. Each symbol reports "All sides"
//   and "Outside RX 2+" (the sides that are not RX 2+ sides). Won = that team scored more.
//   ⭐ = the side's X:Y number is bigger than its opponent's.
//   💥 = the side's Neo rate (its Neo / the opponent's Neo) is 2 or more.
//   ❤️ = T is 60 or more, with a = the side's rx (its point / the opponent's point, any value) and
//        b = the side's heart rate. A side with no heart result or no rx is not counted.
//   ✅ = D2 is 3 or more (D2 is one number for the match). Two readings are tracked:
//        main side = the side with the bigger main point (the side that gets ✅ in the RX list);
//        supporting side = the side with the bigger supporting number (X for home, Y for away).
//   DRAW: matches in the Draw list, difference |Home point - Away point|; hit = ended level.
//   GG + OVER 2.5: matches in the GG + Over 2.5 list of the ranking (ggOverQualifies: Neo
//   Home 1.7+, Neo Away 1.7+, NeoSum 3.5+). Hit = both teams scored (1+ goal each) AND 3 or more
//   goals. Also reports, for the same matches, how often both teams scored (GG alone) and how
//   often they went Over 2.5 alone.
//   TEAM OVER 1.5: every side in the ranking's Team Over 1.5 section (the team's Neo is 2 or more,
//   2 included, exact integer maths via neoParts400: Neo Home for the home team, Neo Away for the
//   away team; both teams of one match can qualify). Reports the number of sides, the percentage
//   that scored 2 or more goals, and the percentage that won the actual match (the team scored
//   more than its opponent; a draw counts as not winning).
//   NEOSUM 4.5+: matches with NeoSum (Neo Home + Neo Away) of 4.5 or more (4.5 included, exact
//   integer maths via neoParts400). Reports how often they produced Over 3.5 (4+ goals).
//   NEOSUM 4+: matches with NeoSum of 4 or more (4 included, exact integer maths).
//   Reports how often they produced Over 2.5 (3+ goals).
//   f 4+ AND NEOSUM 4+: matches where BOTH f is 4.00 or more (4 included) AND NeoSum is 4 or
//   more (4 included). Reports how often they produced Over 3.5 (4+ goals) and Over 2.5
//   (3+ goals).
//   C: A = (6/7)*min(ac,hc) + (1/7)*max(ac,hc), B = (6/7)*min(as,hs) + (1/7)*max(as,hs),
//   C = 100 * sqrt(A*B) / (1 + sqrt(A*B)). Exact integer maths (A and B in 1/700 units):
//   C > 60 <=> A*B > 2.25, C >= 65 <=> A*B >= 169/49.
//   C > 60 (strictly greater) and f 3+ (f 3.00 or more) -> how often Over 2.5 (3+ goals).
//   C >= 65 (65 included) and f 4+ (f 4.00 or more) -> how often Over 3.5 (4+ goals).
//   FINAL (home:away): a predicted score. Home: a = (1/3)*max(hs,ac), b = (2/3)*min(hs,ac),
//   tH = a + b, c = min(hs,ac)/max(hs,ac), d = tH*c, home = d rounded to the nearest whole
//   number (0.5 up). Away: the same with (as,hc): tA = a + b, away = d rounded. If max is 0 the
//   side is 0. Exact integer maths.
//   Final total (home + away) = 3 -> how often Over 2.5 (3+ goals).
//   Final total (home + away) 4 or more (4 included) -> how often Over 3.5 (4+ goals).
//   FINAL t: t = tH + tA (before the c factor and before rounding). Exact integer maths.
//   t from 3 to 3.5 (both included) -> how often Over 2.5 (3+ goals).
//   t above 3.5 (3.5 not included) -> how often Over 3.5 (4+ goals).
//   RATE STUDY (independent: every match, not only RX 2+ matches):
//   tH = (27/40)*(1/hc) + (9/40)*(1/as) + (3/40)*hs + (1/40)*ac
//   tA = (27/40)*(1/ac) + (9/40)*(1/hs) + (3/40)*as + (1/40)*hc
//   Rate = tH / tA when tH > tA, else tA / tH (so the rate is 1 or more). The side with the
//   bigger t is the predicted side. A match with a zero average (hs, hc, as or ac) has no
//   result and is not counted. Exact integer maths (BigInt).
//   Rate 1.6 or more (1.6 included) -> how often the predicted side won the match.
//   Rate 2 or more (2 included) -> how often the predicted side won the match.
//   Rate 1.1 or less (1.1 included) -> how often the match ended level (a draw).
//   OVER: Score, Score 2, Value 1, Value 2 (rate x score); hit = 3 or more goals.
//   OVER P: Neo Home = (1/4)*max(hs,ac) + (3/4)*min(hs,ac),
//   Neo Away = (1/4)*max(as,hc) + (3/4)*min(as,hc), NeoSum = Neo Home + Neo Away.
//   A = f (2 decimals), B = NeoSum,
//   P = 100 * sqrt(A*B) / (1 + sqrt(A*B)). Tracked only.
//   P 80+ -> how often Over 3.5 (4+ goals) and how often Over 2.5 (3+ goals).
//   P 70+ -> how often Over 2.5 (3+ goals).
//   P 70+ and f 4+ (f 4.00 or more) -> how often Over 3.5 and Over 2.5.
//   P 80+ AND f 4+ (both, 80 and 4.00 included): how often Over 3.5 and Over 2.5. The two real goal
//   signals together.
//   Each threshold includes its own number.
//   LIFT = Main / (Main + Others) x 100, where Main = average of the ones that came true and
//   Others = average of the rest. 50 = no difference.
//   f BANDS: f = Score 2 x total scored (2 decimals). Band 3+ = 3.00 to 3.99, 4+ = 4.00 to 4.99,
//   5+ = 5.00 and above. Reports how often each band produced Over 1.5 (2+ goals),
//   Over 2.5 (3+ goals) and Over 3.5 (4+ goals).
//   h LIST: matches that made the football h list (f 3.00 or more and h 3.00 or more, h = f x g).
//   Reports how often they produced Over 2.5 (3+ goals) and Over 3.5 (4+ goals).
import { createAdminClient } from '@/lib/supabase/admin';
import {
  homePoint,
  awayPoint,
  overScore,
  overScore2,
  overRate,
  rxQualifies,
  boomQualifies,
  ggOverQualifies,
  neoParts400,
  isDraw,
  fHundredths,
  hHundredths,
  score2Xy,
  heartRates,
  trustT,
} from '@/lib/fd/ranking';

const PAGE = 1000;
const MAX_PAGES = 40;
const SMALL_SAMPLE = 30;
const COLS = 'fd_match_id, comp_code, hs, hc, asc_, ac, real_home, real_away';
const TG_LIMIT = 3500; // Telegram refuses messages over 4096 characters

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

// FINAL, one side. xH and yH = the two averages of that side in hundredths
// (home side: hs and ac, away side: as and hc).
//   a = (1/3)*max, b = (2/3)*min, t = a + b, c = min/max, d = t*c, the side = d rounded to the
//   nearest whole number (0.5 goes up). With M = max and m = min in hundredths: t = (M + 2m)/300
//   and c = m/M, so d = (M + 2m)*m / (300*M). Exact integer rounding half up. If max is 0 the
//   side is 0.
function finalSide(xH: number, yH: number): number {
  const M = Math.max(xH, yH);
  const m = Math.min(xH, yH);
  if (M <= 0) return 0;
  const num = (M + 2 * m) * m;
  const den = 300 * M;
  return Math.floor((2 * num + den) / (2 * den));
}

// FINAL t, one side, as an exact integer in 1/300: tH (or tA) = (M + 2m) / 300 with M = max and
// m = min of the side's two averages in hundredths. The match t = tH + tA is the sum of the two
// sides, so t = (that sum) / 300: 3 = 900, 3.5 = 1050.
function finalT300(xH: number, yH: number): number {
  return Math.max(xH, yH) + 2 * Math.min(xH, yH);
}

// RATE STUDY, exact integer maths with BigInt, averages in hundredths.
//   tH = (27/40)*(1/hc) + (9/40)*(1/as) + (3/40)*hs + (1/40)*ac
//   tA = (27/40)*(1/ac) + (9/40)*(1/hs) + (3/40)*as + (1/40)*hc
// With every average in hundredths (1/hc = 100/hcH, hs = hsH/100):
//   40*tH = 2700/hcH + 900/asH + (3*hsH + acH)/100 = nh / dh,
//     nh = 270000*asH + 90000*hcH + (3*hsH + acH)*hcH*asH,  dh = 100*hcH*asH
//   40*tA = 2700/acH + 900/hsH + (3*asH + hcH)/100 = na / da,
//     na = 270000*hsH + 90000*acH + (3*asH + hcH)*acH*hsH,  da = 100*acH*hsH
// tH / tA = (nh*da) / (na*dh). Rate = bigger t / smaller t (1 or more).
// Rate >= 1.6 <=> 5*big >= 8*small. Rate >= 2 <=> big >= 2*small. Rate <= 1.1 <=> 10*big <= 11*small.
// side = the side with the bigger t (Tie when both t are equal).
// null when hs, hc, as or ac is 0 (a denominator would be 0).
function studyRate(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number
): { side: 'Home' | 'Away' | 'Tie'; ge16: boolean; ge2: boolean; le11: boolean } | null {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return null;
  const B = (n: number) => BigInt(n);
  const nh = B(270000) * B(asH) + B(90000) * B(hcH) + (B(3) * B(hsH) + B(acH)) * B(hcH) * B(asH);
  const dh = B(100) * B(hcH) * B(asH);
  const na = B(270000) * B(hsH) + B(90000) * B(acH) + (B(3) * B(asH) + B(hcH)) * B(acH) * B(hsH);
  const da = B(100) * B(acH) * B(hsH);
  const top = nh * da; // tH / tA = top / bot
  const bot = na * dh;
  const big = top > bot ? top : bot;
  const small = top > bot ? bot : top;
  return {
    side: top > bot ? 'Home' : bot > top ? 'Away' : 'Tie',
    ge16: B(5) * big >= B(8) * small,
    ge2: big >= B(2) * small,
    le11: B(10) * big <= B(11) * small,
  };
}

// ✅ test (same rule as the ranking list), exact integer maths, averages in hundredths.
//   X = hs/hc + ac/as = N / (hc*as),  Y = as/ac + hc/hs = N / (ac*hs),  N = hs*as + ac*hc
//   D2 = |X - Y|. big = D2 >= 3. stronger = Home when X > Y (ac*hs > hc*as), else Away.
//   null when hs, hc, as or ac is 0 (no supporting result).
function d2Info(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number
): { big: boolean; stronger: 'Home' | 'Away' } | null {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return null;
  const B = (n: number) => BigInt(n);
  const n = B(hsH) * B(asH) + B(acH) * B(hcH);
  const diff = B(acH) * B(hsH) - B(hcH) * B(asH);
  const absDiff = diff < B(0) ? -diff : diff;
  const den = B(hcH) * B(asH) * B(acH) * B(hsH);
  return { big: n * absDiff >= B(3) * den, stronger: diff > B(0) ? 'Home' : 'Away' };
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

// Win counter for RX sides (star, heart, both, none, trust, boom). Also used for the GG, Team Over 1.5, NeoSum, C, Final, Rate study and OVER P counters.
type WinCount = { n: number; won: number };
const newWin = (): WinCount => ({ n: 0, won: 0 });
function addWin(w: WinCount, won: boolean) {
  w.n++;
  if (won) w.won++;
}

// A symbol counted on every side (all) and on the sides outside RX 2+ (out).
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
    const s1 = newAcc();
    const s2 = newAcc();
    const v1 = newAcc();
    const v2 = newAcc();
    const f3 = newBand();
    const f4 = newBand();
    const f5 = newBand();
    const hBand = newBand();
    const starSides = newWin();
    const noStarSides = newWin();
    const heartSides = newWin();
    const noHeartSides = newWin();
    const starHeartSides = newWin();
    const boomSides = newWin(); // RX 2+ sides with 💥 (Neo rate 2+)
    const starHeartBoomSides = newWin(); // RX 2+ sides with ⭐, ❤️ and 💥 together
    const trustSides = newWin();
    const notRxSides = newWin(); // every side that is not an RX 2+ side (the baseline outside RX)
    const symStar = newSym(); // ⭐ on every side
    const symBoom = newSym(); // 💥 on every side
    const symHeart = newSym(); // ❤️ (T 60+) on every side
    const symTickMain = newSym(); // ✅ (D2 3+): the side with the bigger main point
    const symTickSup = newSym(); // ✅ (D2 3+): the side with the bigger supporting number
    const ggBoth = newWin(); // GG + Over 2.5 list: both teams scored AND 3+ goals
    const ggOnly = newWin(); // same matches: both teams scored
    const ggOver25 = newWin(); // same matches: 3+ goals
    const teamOver15 = newWin(); // Team Over 1.5 sides (team Neo 2+): the team scored 2+ goals
    const teamOver15Won = newWin(); // same sides: the team won the actual match
    const neoSum45Over35 = newWin(); // NeoSum 4.5+ -> Over 3.5 (4+ goals)
    const neoSum4Over25 = newWin(); // NeoSum 4+ -> Over 2.5 (3+ goals)
    const fNeo4Over35 = newWin(); // f 4+ AND NeoSum 4+ -> Over 3.5 (4+ goals)
    const fNeo4Over25 = newWin(); // f 4+ AND NeoSum 4+ -> Over 2.5 (3+ goals)
    const c60f3Over25 = newWin(); // C > 60 and f 3+ -> Over 2.5 (3+ goals)
    const c65f4Over35 = newWin(); // C >= 65 and f 4+ -> Over 3.5 (4+ goals)
    const final3Over25 = newWin(); // Final total = 3 -> Over 2.5 (3+ goals)
    const final4Over35 = newWin(); // Final total 4+ -> Over 3.5 (4+ goals)
    const finalT3Over25 = newWin(); // Final t from 3 to 3.5 (both included) -> Over 2.5 (3+ goals)
    const finalT35Over35 = newWin(); // Final t above 3.5 -> Over 3.5 (4+ goals)
    const rate16Win = newWin(); // Rate study: Rate 1.6+ -> the predicted side won
    const rate2Win = newWin(); // Rate study: Rate 2+ -> the predicted side won
    const rate11Draw = newWin(); // Rate study: Rate 1.1 or less -> ended level
    let rateNoResult = 0; // matches with a zero average (no rate result)
    const pOver35 = newWin(); // P 80+ -> Over 3.5
    const p80Over25 = newWin(); // P 80+ -> Over 2.5
    const pOver25 = newWin(); // P 70+ -> Over 2.5
    const pf4Over35 = newWin(); // P 70+ and f 4+ -> Over 3.5
    const pf4Over25 = newWin(); // P 70+ and f 4+ -> Over 2.5
    const p80f4Over35 = newWin(); // P 80+ AND f 4+ -> Over 3.5
    const p80f4Over25 = newWin(); // P 80+ AND f 4+ -> Over 2.5
    let matches = 0;
    let overCount = 0;
    let over15Count = 0;
    let over35Count = 0;
    let ggCount = 0;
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

      // Baseline counts for every match.
      if (homeWon) homeWinCount++;
      else if (awayWon) awayWinCount++;
      else drawCount++;
      if (rh >= 1 && ra >= 1) ggCount++;
      if (rh + ra >= 2) over15Count++;
      if (rh + ra >= 4) over35Count++;

      addTo(winAcc, hp, homeWon);
      addTo(winAcc, ap, awayWon);
      const q = rxQualifies(hsH, hcH, asH, acH);
      if (q.home) addTo(rxAcc, hp / ap, homeWon);
      if (q.away) addTo(rxAcc, ap / hp, awayWon);

      // Star, heart and 💥 values for this match (used by the RX 2+ lines and by the study of
      // every side below).
      const xy = score2Xy(hsH, hcH, asH, acH);
      const hr = heartRates(hsH, hcH, asH, acH);
      const bm = boomQualifies(hsH, hcH, asH, acH);

      // Star, heart, 💥 and trust for RX 2+ sides. The heart is T of 60 or more (60 included),
      // the same rule as the ranking list. 💥 is the Neo rate of 2 or more (boomQualifies).
      // Trust is also counted on its own.
      if (q.home || q.away) {
        if (q.home) {
          const t = hr !== null ? trustT(hp / ap, hr.rateHome) : null;
          const star = xy.x > xy.y;
          const heart = t !== null && t >= 60;
          const boom = bm.home;
          addWin(star ? starSides : noStarSides, homeWon);
          addWin(heart ? heartSides : noHeartSides, homeWon);
          if (star && heart) addWin(starHeartSides, homeWon);
          if (boom) addWin(boomSides, homeWon);
          if (star && heart && boom) addWin(starHeartBoomSides, homeWon);
          if (t !== null && t >= 60) addWin(trustSides, homeWon);
        }
        if (q.away) {
          const t = hr !== null ? trustT(ap / hp, hr.rateAway) : null;
          const star = xy.y > xy.x;
          const heart = t !== null && t >= 60;
          const boom = bm.away;
          addWin(star ? starSides : noStarSides, awayWon);
          addWin(heart ? heartSides : noHeartSides, awayWon);
          if (star && heart) addWin(starHeartSides, awayWon);
          if (boom) addWin(boomSides, awayWon);
          if (star && heart && boom) addWin(starHeartBoomSides, awayWon);
          if (t !== null && t >= 60) addWin(trustSides, awayWon);
        }
      }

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
      // ✅ (D2 3+) is one number for the match: count the main side and the supporting side.
      const d2 = d2Info(hsH, hcH, asH, acH);
      if (d2 !== null && d2.big) {
        const mainHome = mainIsHome(hsH, hcH, asH, acH);
        addSym(symTickMain, mainHome ? homeWon : awayWon, mainHome ? q.home : q.away);
        const supHome = d2.stronger === 'Home';
        addSym(symTickSup, supHome ? homeWon : awayWon, supHome ? q.home : q.away);
      }

      if (isDraw(hsH, hcH, asH, acH)) {
        drawMatches++;
        const level = rh === ra;
        if (level) drawHits++;
        addTo(drawAcc, Math.abs(hp - ap), level);
      }

      const goals = rh + ra;
      const over = goals >= 3;
      if (over) overCount++;

      // GG + OVER 2.5: matches in the ranking's GG + Over 2.5 list.
      // Hit = both teams scored AND 3+ goals. Also counted: GG alone and Over 2.5 alone.
      if (ggOverQualifies(hsH, hcH, asH, acH)) {
        const bothScored = rh >= 1 && ra >= 1;
        addWin(ggBoth, bothScored && over);
        addWin(ggOnly, bothScored);
        addWin(ggOver25, over);
      }

      const fH = fHundredths(hs, hc, as, ac);

      // Neo parts in 1/400 (exact integers). 2 = 800, 4 = 1600, 4.5 = 1800.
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

      // NEOSUM: NeoSum in 1/400 (exact integers). 4.5 = 1800, 4 = 1600, both included.
      // NeoSum 4.5+ -> Over 3.5 (4+ goals). NeoSum 4+ -> Over 2.5 (3+ goals).
      // f 4+ (fH 400 or more) AND NeoSum 4+ -> Over 3.5 and Over 2.5.
      const neoSum400 = neo.home + neo.away;
      if (neoSum400 >= 1800) {
        addWin(neoSum45Over35, goals >= 4);
      }
      if (neoSum400 >= 1600) {
        addWin(neoSum4Over25, goals >= 3);
        if (fH >= 400) {
          addWin(fNeo4Over35, goals >= 4);
          addWin(fNeo4Over25, goals >= 3);
        }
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

      // FINAL (home:away): home uses (hs, ac), away uses (as, hc), each rounded to a whole number.
      // Final total = 3 -> Over 2.5 (3+ goals). Final total 4 or more -> Over 3.5 (4+ goals).
      const finalTotal = finalSide(hsH, acH) + finalSide(asH, hcH);
      if (finalTotal === 3) {
        addWin(final3Over25, goals >= 3);
      }
      if (finalTotal >= 4) {
        addWin(final4Over35, goals >= 4);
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

      // RATE STUDY (independent, every match): Rate 1.6+ and Rate 2+ -> the predicted side (the side
      // with the bigger t) won; Rate 1.1 or less -> ended level. A zero average = no result.
      const sr = studyRate(hsH, hcH, asH, acH);
      if (sr === null) {
        rateNoResult++;
      } else {
        const predictedWon = sr.side === 'Home' ? homeWon : sr.side === 'Away' ? awayWon : false;
        if (sr.ge16) addWin(rate16Win, predictedWon);
        if (sr.ge2) addWin(rate2Win, predictedWon);
        if (sr.le11) addWin(rate11Draw, rh === ra);
      }

      const sc1 = overScore(hs, hc, as, ac);
      const sc2 = overScore2(hs, hc, as, ac);
      addTo(s1, sc1, over);
      addTo(s2, sc2, over);
      const rate = overRate(hcH + acH, hsH + asH);
      if (rate !== null) {
        addTo(v1, rate * sc1, over);
        addTo(v2, rate * sc2, over);
      }

      // OVER P: A = f (2 decimals), B = NeoSum.
      // P 80+ -> Over 3.5 and Over 2.5. P 70+ -> Over 2.5. P 70+ and f 4+ -> Over 3.5 and Over 2.5.
      // P 80+ AND f 4+ -> Over 3.5 and Over 2.5.
      const overP = pValue(fH / 100, newScore(hs, hc, as, ac));
      if (overP !== null) {
        if (overP >= 80) {
          addWin(pOver35, goals >= 4);
          addWin(p80Over25, goals >= 3);
          if (fH >= 400) {
            addWin(p80f4Over35, goals >= 4);
            addWin(p80f4Over25, goals >= 3);
          }
        }
        if (overP >= 70) {
          addWin(pOver25, goals >= 3);
          if (fH >= 400) {
            addWin(pf4Over35, goals >= 4);
            addWin(pf4Over25, goals >= 3);
          }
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

      // h list: f 3.00 or more and h 3.00 or more (the matches that made the football h list).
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
    out.push('');
    out.push('WIN (a side wins when its team scored more)');
    out.push('Sides: ' + winAcc.n + ', won ' + winAcc.won + ' (' + pct(winAcc) + ')');
    out.push(line('Score', winAcc, 'winners', 'others'));
    out.push('RX 2+ sides: ' + rxAcc.n + ', won ' + rxAcc.won + ' (' + pct(rxAcc) + ')');
    out.push(line('RX   ', rxAcc, 'winners', 'others'));
    out.push('RX 2+ with ⭐: ' + starSides.n + ' sides, won ' + fpct(starSides.won, starSides.n));
    out.push('RX 2+ without ⭐: ' + noStarSides.n + ' sides, won ' + fpct(noStarSides.won, noStarSides.n));
    out.push('RX 2+ with ❤️: ' + heartSides.n + ' sides, won ' + fpct(heartSides.won, heartSides.n));
    out.push('RX 2+ with ⭐ and ❤️: ' + starHeartSides.n + ' sides, won ' + fpct(starHeartSides.won, starHeartSides.n));
    out.push('RX 2+ without ❤️: ' + noHeartSides.n + ' sides, won ' + fpct(noHeartSides.won, noHeartSides.n));
    out.push('RX 2+ with 💥: ' + boomSides.n + ' sides, won ' + fpct(boomSides.won, boomSides.n));
    out.push('RX 2+ with ⭐, ❤️ and 💥: ' + starHeartBoomSides.n + ' sides, won ' + fpct(starHeartBoomSides.won, starHeartBoomSides.n));
    out.push('');
    out.push('TRUST (T, on its own: any RX 2+ side with a heart rate, with or without ⭐ or ❤️)');
    out.push('RX 2+ with T 60+: ' + trustSides.n + ' sides, won ' + fpct(trustSides.won, trustSides.n));
    out.push('');
    out.push('SYMBOLS OUTSIDE RX (independent: the same symbol rules on every side, not only RX 2+)');
    out.push('Sides that are not RX 2+: ' + notRxSides.n + ' sides, won ' + fpct(notRxSides.won, notRxSides.n));
    symLines('⭐ X:Y bigger than the opponent', symStar).forEach((l) => out.push(l));
    symLines('💥 Neo rate 2+', symBoom).forEach((l) => out.push(l));
    symLines('❤️ T 60+ (rx of the side, any value)', symHeart).forEach((l) => out.push(l));
    symLines('✅ D2 3+, the side with the bigger main point', symTickMain).forEach((l) => out.push(l));
    symLines('✅ D2 3+, the side with the bigger supporting number', symTickSup).forEach((l) => out.push(l));
    out.push('');
    out.push('DRAW');
    out.push('Draw list matches: ' + drawMatches + ', ended level ' + drawHits + ' (' + (drawMatches > 0 ? Math.round((drawHits * 100) / drawMatches) + '%' : '-') + ')');
    out.push(line('Difference', drawAcc, 'draws', 'others'));
    out.push('');
    out.push('RATE STUDY (independent: every match, not only RX 2+)');
    out.push('Rate 1.6+ : ' + rate16Win.n + ' matches');
    out.push('  Predicted side won: ' + fpct(rate16Win.won, rate16Win.n));
    out.push('Rate 2+ : ' + rate2Win.n + ' matches');
    out.push('  Predicted side won: ' + fpct(rate2Win.won, rate2Win.n));
    out.push('Rate 1.1 or less: ' + rate11Draw.n + ' matches');
    out.push('  Ended level (draw): ' + fpct(rate11Draw.won, rate11Draw.n));
    if (rateNoResult > 0) out.push('No rate result (a zero average): ' + rateNoResult + ' matches');
    out.push('');
    out.push('GG + OVER 2.5 (both teams scored and 3 or more goals)');
    out.push('GG + Over 2.5 list matches: ' + ggBoth.n);
    out.push('  GG + Over 2.5: ' + fpct(ggBoth.won, ggBoth.n));
    out.push('  GG alone (both scored): ' + fpct(ggOnly.won, ggOnly.n));
    out.push('  Over 2.5 alone: ' + fpct(ggOver25.won, ggOver25.n));
    out.push('');
    out.push('TEAM OVER 1.5 (the team Neo is 2 or more)');
    out.push('Team Over 1.5 sides: ' + teamOver15.n);
    out.push('  Scored 2+: ' + fpct(teamOver15.won, teamOver15.n));
    out.push('  Won the match: ' + fpct(teamOver15Won.won, teamOver15Won.n));
    out.push('');
    out.push('NEOSUM (NeoSum = Neo Home + Neo Away)');
    out.push('NeoSum 4.5+ : ' + neoSum45Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(neoSum45Over35.won, neoSum45Over35.n));
    out.push('NeoSum 4+ : ' + neoSum4Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(neoSum4Over25.won, neoSum4Over25.n));
    out.push('f 4+ and NeoSum 4+ (both 4 or more): ' + fNeo4Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(fNeo4Over35.won, fNeo4Over35.n));
    out.push('  Over 2.5: ' + fpct(fNeo4Over25.won, fNeo4Over25.n));
    out.push('');
    out.push('C (from the conceded and the scored averages)');
    out.push('C above 60 and f 3+: ' + c60f3Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(c60f3Over25.won, c60f3Over25.n));
    out.push('C 65+ and f 4+: ' + c65f4Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(c65f4Over35.won, c65f4Over35.n));
    out.push('');
    out.push('FINAL (predicted score home:away, each side rounded to a whole number)');
    out.push('Final total = 3: ' + final3Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(final3Over25.won, final3Over25.n));
    out.push('Final total 4+: ' + final4Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(final4Over35.won, final4Over35.n));
    out.push('');
    out.push('FINAL t (t = tH + tA, before the c factor and before rounding)');
    out.push('t from 3 to 3.5 (both included): ' + finalT3Over25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(finalT3Over25.won, finalT3Over25.n));
    out.push('t above 3.5: ' + finalT35Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(finalT35Over35.won, finalT35Over35.n));
    out.push('');
    out.push('OVER 2.5 (3 or more goals)');
    out.push('Matches: ' + matches + ', went over ' + overCount + ' (' + Math.round((overCount * 100) / matches) + '%)');
    out.push(line('Score  ', s1, 'over', 'not over'));
    out.push(line('Score 2', s2, 'over', 'not over'));
    out.push(line('Value 1', v1, 'over', 'not over'));
    out.push(line('Value 2', v2, 'over', 'not over'));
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
    out.push('h LIST (matches that made the h list: f 3.00+ and h 3.00+, h = f x g)');
    out.push('Matches: ' + hBand.n);
    out.push('  Over 2.5: ' + fpct(hBand.o25, hBand.n));
    out.push('  Over 3.5: ' + fpct(hBand.o35, hBand.n));
    out.push('');
    out.push('OVER P (P from f and NeoSum)');
    out.push('P 80+ : ' + pOver35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(pOver35.won, pOver35.n));
    out.push('  Over 2.5: ' + fpct(p80Over25.won, p80Over25.n));
    out.push('P 70+ : ' + pOver25.n + ' matches');
    out.push('  Over 2.5: ' + fpct(pOver25.won, pOver25.n));
    out.push('P 70+ and f 4+ (f 4.00 or more): ' + pf4Over25.n + ' matches');
    out.push('  Over 3.5: ' + fpct(pf4Over35.won, pf4Over35.n));
    out.push('  Over 2.5: ' + fpct(pf4Over25.won, pf4Over25.n));
    out.push('');
    out.push('THE TWO GOAL SIGNALS TOGETHER (P 80+ and f 4+, both included)');
    out.push('P 80+ and f 4+: ' + p80f4Over35.n + ' matches');
    out.push('  Over 3.5: ' + fpct(p80f4Over35.won, p80f4Over35.n));
    out.push('  Over 2.5: ' + fpct(p80f4Over25.won, p80f4Over25.n));
    out.push('');
    out.push('Lift = winners avg / (winners avg + others avg) x 100. 50 = no difference. Above 60 = the winners score clearly higher than the others.');
    out.push('Draw: a draw has a SMALL difference, so a lift below 50 is the good sign there.');
    out.push('⭐ = the side X:Y number was bigger than its opponent. ❤️ = T (trust) was 60 or more. 💥 = the Neo rate (Neo Home/Neo Away for a home side, Neo Away/Neo Home for an away side) was 2 or more. A draw counts as not winning.');
    out.push('Symbols outside RX: the same rules on every side (2 sides per match). All sides = every side with the symbol. Outside RX 2+ = only the sides with the symbol that are not RX 2+ sides. ❤️ uses the side rx whatever its value (a side with no heart result or no rx is not counted). ✅ is one number for the match (D2 = |X - Y|, X = hs/hc + ac/as, Y = as/ac + hc/hs): the main side is the side with the bigger main point, the supporting side is the home side when X is bigger and the away side when Y is bigger. Compare each line with the baseline above.');
    out.push('Rate study: tH = 27/40 x 1/hc + 9/40 x 1/as + 3/40 x hs + 1/40 x ac. tA = 27/40 x 1/ac + 9/40 x 1/hs + 3/40 x as + 1/40 x hc. Rate = the bigger of tH and tA divided by the smaller. The predicted side is the side with the bigger t. It covers every match, not only RX 2+, except matches with a zero average. Rate 1.6+, 2+ and 1.1 or less all include their own number. Rate 2+ is a part of Rate 1.6+. Predicted side won = that team scored more (a draw counts as not winning).');
    out.push('GG + Over 2.5 list = Neo Home 1.7+, Neo Away 1.7+ and NeoSum 3.5+. GG = both teams scored at least 1 goal.');
    out.push('Team Over 1.5 = a team whose own Neo (Neo Home for the home team, Neo Away for the away team) is 2 or more (2 included). Both teams of one match can be counted. Scored 2+ = that team scored 2 or more goals. Won the match = that team scored more than its opponent (a draw counts as not winning).');
    out.push('NeoSum 4.5+ = Neo Home + Neo Away of 4.5 or more (4.5 included). NeoSum 4+ = 4 or more (4 included). f 4+ = f of 4.00 or more (4 included).');
    out.push('C: A = 6/7 x smaller conceded + 1/7 x bigger conceded, B = 6/7 x smaller scored + 1/7 x bigger scored, C = P formula on A and B. C above 60 = strictly more than 60. C 65+ = 65 included. f 3+ = f of 3.00 or more, f 4+ = f of 4.00 or more.');
    out.push('Final: each side = ((1/3 x bigger + 2/3 x smaller) x (smaller / bigger)) of its two averages (home: scored and away conceded, away: scored and home conceded), rounded to the nearest whole number (0.5 goes up). Final total = home + away. Final total 4+ = 4 included. Final t = tH + tA, where tH and tA are the (1/3 x bigger + 2/3 x smaller) parts of the two sides; t from 3 to 3.5 includes both 3 and 3.5, t above 3.5 does not include 3.5.');
    out.push('Over 1.5 = 2+ goals, Over 2.5 = 3+ goals, Over 3.5 = 4+ goals.');
    out.push('NeoSum groups overlap: a match with NeoSum 4.5+ is also counted in NeoSum 4+, and f 4+ with NeoSum 4+ is a part of NeoSum 4+. The two C groups can overlap each other and the f bands. The Final total groups and the Final t groups overlap each other. OVER P groups overlap too: a match with P 80+ is also counted in P 70+, and P 80+ and f 4+ is a part of P 80+.');
    out.push('Averages of matches that already finished. No accuracy is promised.');
    // Telegram refuses a message over 4096 characters: send the text as several messages.
    return { ok: true, messages: splitForTelegram(out.join('\n')) };
  } catch (e) {
    console.error('track messages failed');
    return { ok: false, error: 'something went wrong' };
  }
}
