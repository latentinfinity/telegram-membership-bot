// lib/fd/ranking.ts  (REPLACES the earlier version) - Rankings. Read only. Private chat only.
// WHAT THE RANKING SHOWS (football, in this order):
//   1) RATE 1.5+   2) DRAW   3) GG + OVER 2.5   4) TEAM OVER 1.5   5) OVER (P 75+)   6) OVER 2
//   7) OVER 3 (the goal pick of every match)   8) OVER 4 (Over 2.5 confidence 80%+)
//   The plain WIN list (every side by point) is gone.
// Home point = ((hs / (1 + hc)) * ac) / (1 + as)
// Away point = ((as / (1 + ac)) * hc) / (1 + hs)
// RATE 1.5+ (football only):
//   Home = (3/40)*hs + (18/40)*(1/hc) + (18/40)*(1/as) + (1/40)*ac
//   Away = (3/40)*as + (18/40)*(1/ac) + (18/40)*(1/hs) + (1/40)*hc
//   Rate = Home / Away if Home > Away, else Away / Home
//   A team is listed when the Rate is 1.5 or more (1.5 included): the home team when Home > Away, the
//   away team when Away > Home. One list, highest rate first, formatted like the old Win list: team name,
//   rate (3 decimals), Home vs / Away at, date.
//   The team gets a 💥 when its Neo rate is 2 or more (Home side: Neo Home / Neo Away, Away side:
//   Neo Away / Neo Home, 2 included, needs the opposing part above 0).
//   Exact integer maths (listRate): Home and Away are compared as fractions, and Rate >= 1.5 <=>
//   2 * big >= 3 * small. A match with a zero average (hs, hc, as or ac) has no rate and is left out.
// RX 2+ (BASKETBALL only, kept as it was): Home rx = Home point / Away point,
//   Away rx = Away point / Home point. A side qualifies when its rx is 2 or more
//   (exact integer maths). If the opposing point is 0 the side is eliminated.
//   A side gets a check mark when D2 >= 3 (3 included), a star when its X:Y number is bigger than
//   its opponent's, a 💥 when its Neo rate is 2 or more, a heart when its T is 60 or more.
//   SUPPORTING FORMULA: X = hs/hc + ac/as (Home), Y = as/ac + hc/hs (Away), D2 = |X - Y|.
//   If hs, hc, as or ac is 0 there is no supporting result (no tick, tag shows "-").
//   TRUST (T): a = rx, b = heart rate, T = 100 * |a - b| / (a + b). Shown in brackets.
// HEART FORMULA (one single formula, exact integer maths, averages in hundredths):
//   Home = 1/((27/40)*hc) + (9/40)*ac + 1/((3/40)*as) + (1/40)*hs
//   Away = 1/((27/40)*ac) + (9/40)*hc + 1/((3/40)*hs) + (1/40)*as
//   The predicted side is the RX side. Home side: rate = Home / Away. Away side: rate = Away / Home.
//   The rate is the b value used by T. If hs, hc, as or ac is 0 there is no result.
// DRAW section (football only): a match qualifies when |Home point - Away point| (main D) is
//   between 0.0 and 0.2, both ends included (exact integer maths). Closest first. A match gets
//   a tick only when BOTH the main D and D2 are between 0 and 0.2 (included). Each match shows
//   the tag (main stronger, supporting stronger), e.g. (Home, Away).
// GG + OVER 2.5 section (football only): a match qualifies when Neo Home is 1.7 or more, Neo Away
//   is 1.7 or more, and NeoSum (Neo Home + Neo Away) is 3.5 or more (each number included, exact
//   integer maths). Ranked by NeoSum, highest first. The number in brackets is NeoSum.
// TEAM OVER 1.5 section (football only): every side whose Neo is 2 or more (2 included, exact
//   integer maths) qualifies: the home team when Neo Home is 2 or more, the away team when Neo Away
//   is 2 or more. Both teams of one match can qualify. Formatted like the old WIN list: team name
//   and its Neo (3 decimals), then Home vs / Away at, then the date or league. Highest Neo first.
// NEO: Neo Home = (1/4)*max(hs,ac) + (3/4)*min(hs,ac),
//   Neo Away = (1/4)*max(as,hc) + (3/4)*min(as,hc).
//   NeoSum = Neo Home + Neo Away. (In the code: newScoreParts = the two Neo parts,
//   newScore = NeoSum, neoParts400 = the two Neo parts as exact integers in 1/400.)
// SCORE 2 = min(hs,ac)/(1+max(hs,ac)) + min(as,hc)/(1+max(as,hc)). Its home part and away part
//   give X:Y: X = home part * hs, Y = away part * as, each rounded half up (0.5 up).
// f = Score 2 * total scored (t = hs + as), rounded to 2 decimals.
// P = 100 * sqrt(A*B) / (1 + sqrt(A*B)), A = f (2 decimals), B = NeoSum.
// OVER (P 75+) (football only, list 1): only the matches with P of 75 or more (75 included), ranked
//   by P, highest first. Each entry is the match with its P (1 decimal), then the date or league
//   line underneath.
// FINAL (home:away): a predicted score. Home: a = (1/3)*max(hs,ac), b = (2/3)*min(hs,ac),
//   tH = a + b, c = min(hs,ac)/max(hs,ac), d = tH*c, home = d rounded to the nearest whole number
//   (0.5 up). Away: the same with (as,hc). If max is 0 the side is 0. Exact integer maths.
// OVER 2 (football only, list 2): matches with Final home + away of 3 or more (3 included), ranked by
//   P, highest first (a match with no P goes last). Each entry is the match with its home:away next
//   to it, then 🎯 when the n check qualifies, then n in brackets (3 decimals, shown on every match of
//   the list), then a tsquare tag when the match's tsquare is 2.5 or more: (B, tsquare) when tsquare
//   is 2.9 or more (2.9 included), (C, tsquare) when tsquare is from 2.5 (included) up to below 2.9.
//   Then (Rec, c) when c is 0.8 or more (see REC below). Then the date or league line underneath.
//   n = (hs*hc*as*ac)^(1/4) (the fourth root of the four averages multiplied).
//   🎯 when the Final total (home + away) is exactly 3 and n > 1.5, or when the Final total is above 3
//   (4 or more) and n > 2. Exact integer maths on n^4 = the product of the four averages:
//   n > 1.5 <=> product > 81/16, n > 2 <=> product > 16 (nAbove15, nAbove2).
//   B / C + tsquare: tsquare = min(hs,ac) * min(as,hc) (same as sqrt(Home*Away) with a = min(hs,ac)/max(hs,ac),
//   b = min(as,hc)/max(as,hc), Home = hs*ac*a, Away = as*hc*b). Exact in 1/10000 (tsquare10000);
//   2.5 = 25000 (TSQUARE_C_CUT), 2.9 = 29000 (TSQUARE_B_CUT). The value is shown with 2 decimals,
//   e.g. (C, 2.64) or (B, 3.10).
// REC (OVER 2): a = min(hs,ac)/max(hs,ac), b = min(as,hc)/max(as,hc), c = min(a,b)/max(a,b)
//   (c is 1 when a = b). A match with c of 0.8 or more (0.8 included) shows (Rec, c) with c in 2 decimals.
//   Exact integer test (recC): with the averages in hundredths, a = m1/M1 and b = m2/M2 (m = smaller,
//   M = bigger of the side's two averages); compare m1*M2 with m2*M1 (same denominator), c = smaller/bigger
//   of the two, c >= 0.8 <=> 5*smaller >= 4*bigger. No c (no tag) when a side has both averages 0 (a or b
//   does not exist) or when a and b are both 0.
// GOAL PICK (OVER 3 and OVER 4, football only), from goalPick:
//   Home: a = (hs*ac)^(1/2), c = min(hs,ac)/max(hs,ac), y = a*c.
//   Away: b = (as*hc)^(1/2), d = min(as,hc)/max(as,hc), z = b*d.
//   t = a + b. Home:Away = a and b rounded to the nearest whole number (0.5 up). Y:Z = y and z rounded the
//   same way. Since a*c = min^(3/2)/max^(1/2), y = (min^3 / max)^(1/2): every cut and every rounding is an
//   exact integer test on the hundredths (minH^3 against (cut*100)^2 * maxH, BigInt).
//   Markets of a side (y; z for the away side): y from 1 (included) up to below 1.6 -> Over 0.5 for that
//   side, confidence = y/1.6*100. y of 1.6 or more -> Over 1.5 for that side only (not also Over 0.5),
//   confidence = min(y/2.2*100, 100). y below 1 -> no market.
//   Over 2.5 confidence = min((y+z)/3*100, 100), y and z NOT rounded.
//   THE PICK of a match: if the rounded Y + Z is 3 or more -> the biggest confidence among the Home market,
//   the Away market and Over 2.5 (same confidence: Over 2.5 first, then Over 1.5, then Over 0.5; still
//   equal: Home before Away). If the rounded Y + Z is below 3 -> only Home Over 0.5 and Away Over 0.5 are
//   checked, one counts only when its confidence is 75 or more (y >= 1.2, exact), and only the bigger one
//   is kept. A match with no pick is not in OVER 3.
// OVER 3 (football only, list 3): the pick of every match that has one, ranked by its confidence, highest
//   first (same confidence: Over 2.5, then Over 1.5, then Over 0.5, then the original order). Each entry:
//   the match, the pick with its confidence (1 decimal), then the line "t | Home:Away | Y:Z", then the
//   date or league line.
// OVER 4 (football only, list 4): every match with Over 2.5 confidence of 80 or more (that is y + z of
//   2.4 or more), ranked by y + z (not rounded), highest first (many are at the 100 cap, so the sum keeps
//   the order meaningful; same sum: the original order). Same entry format as OVER 3 with the pick shown
//   as Over 2.5.
// BASKETBALL main list: every match, highest Score (X + Y) first. Bracket number: Score - 10, floored.
// BASKETBALL h LIST (after the basketball main list): ALL matches (no 3+ cut), ranked by h,
//   highest first. A match with both conceded averages 0 has no g and is left out.
//   h = f * g, g = smaller conceded / bigger conceded (both 0 = no g).
// BASKETBALL (pasted matches only): the word Basketball on the first line of the paste marks
//   every match in it as basketball (the stored league starts with "Basketball"). Basketball
//   gets the RX 2+ section above, NO Draw, NO GG + Over 2.5, NO Team Over 1.5, NO Rate, and its Over lists.
// Part 1: one competition's stored pending matches (fd_fixtures). Football only.
// Part 2: the matches pasted into the storage (one list across all leagues).
// Exported for lib/fd/track.ts and lib/fd/scoreXY.ts: isDraw, rxQualifies, overRate, the score
// functions, fHundredths, hHundredths, heartRates, score2Xy, boomQualifies, ggOverQualifies,
// neoParts400, qValue, cAtLeast65, studyRate (the fourth-root rate: ge14, ge15, ge16 and ge2), rateAtLeast,
// shotAtLeast (no longer used by the Rate list, kept because other files may import it), finalSide,
// finalT300, nAbove15, nAbove2, tsquare10000, recC and goalPick. Also exported: listRate (the Rate list).
import { createAdminClient } from '@/lib/supabase/admin';

const LIMIT = 3500;

// The cut of the OVER (P 75+) list: P of 75 or more (75 included).
const P_CUT = 75;

// The cuts for the tsquare tag of the OVER 2 list, in 1/10000 (1.00 = 10000):
//   tsquare 2.9 or more (2.9 included) = (B, tsquare); from 2.5 (included) up to below 2.9 = (C, tsquare).
const TSQUARE_B_CUT = 29000;
const TSQUARE_C_CUT = 25000;

// The cut of the OVER 4 list: Over 2.5 confidence of 80 or more (80 included).
const OVER25_CONF_CUT = 80;

export function homePoint(hs: number, hc: number, as: number, ac: number): number {
  return ((hs / (1 + hc)) * ac) / (1 + as);
}

export function awayPoint(hs: number, hc: number, as: number, ac: number): number {
  return ((as / (1 + ac)) * hc) / (1 + hs);
}

// Score S = X + Y, X = 2*hs*ac/(hs+ac), Y = 2*as*hc/(as+hc). A zero denominator gives 0.
export function overScore(hs: number, hc: number, as: number, ac: number): number {
  const x = hs + ac > 0 ? (2 * hs * ac) / (hs + ac) : 0;
  const y = as + hc > 0 ? (2 * as * hc) / (as + hc) : 0;
  return x + y;
}

// Score 2 = min(hs,ac)/(1+max(hs,ac)) + min(as,hc)/(1+max(as,hc)).
export function overScore2(hs: number, hc: number, as: number, ac: number): number {
  return Math.min(hs, ac) / (1 + Math.max(hs, ac)) + Math.min(as, hc) / (1 + Math.max(as, hc));
}

// f = Score 2 * total scored, in hundredths (rounded to 2 decimals as shown).
export function fHundredths(hs: number, hc: number, as: number, ac: number): number {
  return Math.round(overScore2(hs, hc, as, ac) * (hs + as) * 100);
}

// h = f * g in hundredths, rounded half up, where g = smaller conceded / bigger conceded.
// fH = f in hundredths; hcH and acH = the conceded averages in hundredths.
// null when both conceded averages are 0 (no g). Exact integer maths.
export function hHundredths(fH: number, hcH: number, acH: number): number | null {
  const big = Math.max(hcH, acH);
  const small = Math.min(hcH, acH);
  if (big <= 0) return null;
  return Math.floor((2 * fH * small + big) / (2 * big));
}

// The two parts of Neo: Neo Home = (1/4)*max(hs,ac) + (3/4)*min(hs,ac),
// Neo Away = (1/4)*max(as,hc) + (3/4)*min(as,hc).
export function newScoreParts(hs: number, hc: number, as: number, ac: number): { home: number; away: number } {
  const home = 0.25 * Math.max(hs, ac) + 0.75 * Math.min(hs, ac);
  const away = 0.25 * Math.max(as, hc) + 0.75 * Math.min(as, hc);
  return { home, away };
}

// NeoSum for P: Neo Home + Neo Away, each = (1/4)*max + (3/4)*min.
export function newScore(hs: number, hc: number, as: number, ac: number): number {
  const parts = newScoreParts(hs, hc, as, ac);
  return parts.home + parts.away;
}

// The two parts of Neo as exact integers in 1/400, with the averages in hundredths.
//   Neo Home (in 1/400) = max(hsH,acH) + 3*min(hsH,acH); Neo Away = max(asH,hcH) + 3*min(asH,hcH).
//   So 1.7 = 680, 2 = 800, 3.5 = 1400, 4.5 = 1800 (NeoSum = home + away).
export function neoParts400(hsH: number, hcH: number, asH: number, acH: number): { home: number; away: number } {
  return {
    home: Math.max(hsH, acH) + 3 * Math.min(hsH, acH),
    away: Math.max(asH, hcH) + 3 * Math.min(asH, hcH),
  };
}

// 💥 test on the Neo parts, exact integer maths, averages in hundredths.
//   Home side: Neo Home / Neo Away >= 2, and needs Neo Away > 0.
//   Away side: Neo Away / Neo Home >= 2, and needs Neo Home > 0.
export function boomQualifies(hsH: number, hcH: number, asH: number, acH: number): { home: boolean; away: boolean } {
  const n = neoParts400(hsH, hcH, asH, acH);
  return {
    home: n.away > 0 && n.home >= 2 * n.away,
    away: n.home > 0 && n.away >= 2 * n.home,
  };
}

// SHOT test (the old 🎯 of the Rate list; NOT used by the Rate list any more, kept because other files
// may import it), exact integer maths, averages in hundredths.
//   Home: a = (hs * (1/hc) * ac * (1/as))^(1/4),  x = a / (1 + a) * 100
//   Away: b = (as * (1/ac) * hc * (1/hs))^(1/4),  y = b / (1 + b) * 100     (b = 1/a, so x + y = 100)
//   x >= p  <=>  a >= p / (100 - p)  <=>  a^4 >= (p / (100 - p))^4. With a^4 = (hsH*acH) / (hcH*asH)
//   (the hundredths cancel), that is:
//     home: hsH * acH * (100 - p)^4 >= hcH * asH * p^4   (needs hcH > 0 and asH > 0)
//     away: asH * hcH * (100 - p)^4 >= acH * hsH * p^4   (needs acH > 0 and hsH > 0)
//   A formula that divides by 0 (1/hc, 1/as, 1/ac or 1/hs) has no result: false.
//   p is a whole number from 51 to 99.
export function shotAtLeast(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number,
  p: number
): { home: boolean; away: boolean } {
  const B = (n: number) => BigInt(n);
  const q = B(100 - p);
  const q4 = q * q * q * q;
  const pp = B(p);
  const p4 = pp * pp * pp * pp;
  const home = hcH > 0 && asH > 0 && B(hsH) * B(acH) * q4 >= B(hcH) * B(asH) * p4;
  const away = acH > 0 && hsH > 0 && B(asH) * B(hcH) * q4 >= B(acH) * B(hsH) * p4;
  return { home, away };
}

// RATE test at any cut, exact integer maths, averages in hundredths. The rate of a team is the fourth
// root of its ratio: Home a = (hs*(1/hc)*ac*(1/as))^(1/4), Away b = 1/a. With the cut written as the
// fraction num/den (1.4 = 7/5, 1.5 = 3/2, 1.6 = 8/5, 2 = 2/1): home rate >= num/den <=>
// hsH*acH * den^4 >= hcH*asH * num^4; away rate >= num/den <=> hcH*asH * den^4 >= hsH*acH * num^4.
// Needs all four averages above 0.
export function rateAtLeast(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number,
  num: number,
  den: number
): { home: boolean; away: boolean } {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return { home: false, away: false };
  const B = (n: number) => BigInt(n);
  const top = B(hsH) * B(acH); // a^4 = top / bot
  const bot = B(hcH) * B(asH);
  const n4 = B(num) * B(num) * B(num) * B(num);
  const d4 = B(den) * B(den) * B(den) * B(den);
  return { home: top * d4 >= bot * n4, away: bot * d4 >= top * n4 };
}

// N CHECK (the 🎯 of the OVER 2 list). n = (hs*hc*as*ac)^(1/4), so n^4 = hs*hc*as*ac. With the averages
// in hundredths the product of the four hundredths values is n^4 x 100,000,000 (1e8). Exact integer tests:
//   n > 1.5  <=>  n^4 > 81/16   <=>  product * 16 > 81 x 1e8 = 8,100,000,000
//   n > 2    <=>  n^4 > 16      <=>  product > 16 x 1e8 = 1,600,000,000
// A zero average makes the product 0, so n = 0: not above either cut.
export function nAbove15(hsH: number, hcH: number, asH: number, acH: number): boolean {
  return hsH * hcH * asH * acH * 16 > 8100000000;
}
export function nAbove2(hsH: number, hcH: number, asH: number, acH: number): boolean {
  return hsH * hcH * asH * acH > 1600000000;
}

// TSQUARE, exact, in 1/10000 (1.00 = 10000). Averages in hundredths.
//   a = min(hs,ac)/max(hs,ac), b = min(as,hc)/max(as,hc)
//   Home = hs*ac*a = min(hs,ac)^2, Away = as*hc*b = min(as,hc)^2
//   tsquare = (Home*Away)^(1/2) = min(hs,ac) * min(as,hc)
// With hundredths the product is in 1/10000. A zero average gives 0 (Home or Away is 0).
// (Used by the (B, tsquare) and (C, tsquare) tags of the OVER 2 list, and the same rule as lib/fd/track.ts.)
export function tsquare10000(hsH: number, hcH: number, asH: number, acH: number): number {
  return Math.min(hsH, acH) * Math.min(asH, hcH);
}

// REC (the (Rec, c) tag of the OVER 2 list), averages in hundredths.
//   a = min(hs,ac)/max(hs,ac), b = min(as,hc)/max(as,hc), c = min(a,b)/max(a,b)
// With m = smaller and M = bigger of a side's two averages: a = m1/M1, b = m2/M2. Same denominator
// M1*M2, so compare the numerators an = m1*M2 and bn = m2*M1: c = smaller/bigger of (an, bn).
// c >= 0.8 <=> 5*smaller >= 4*bigger (0.8 included). Returns c (a number) when c >= 0.8, else null.
// null too when a or b does not exist (a side with both averages 0) or when a and b are both 0.
export function recC(hsH: number, hcH: number, asH: number, acH: number): number | null {
  const M1 = Math.max(hsH, acH);
  const m1 = Math.min(hsH, acH);
  const M2 = Math.max(asH, hcH);
  const m2 = Math.min(asH, hcH);
  if (M1 <= 0 || M2 <= 0) return null;
  const an = m1 * M2;
  const bn = m2 * M1;
  const hi = Math.max(an, bn);
  const lo = Math.min(an, bn);
  if (hi <= 0) return null;
  return 5 * lo >= 4 * hi ? lo / hi : null;
}

// GOAL PICK (the OVER 3 and OVER 4 lists), averages in hundredths.
//   Home: a = (hs*ac)^(1/2), c = min(hs,ac)/max(hs,ac), y = a*c
//   Away: b = (as*hc)^(1/2), d = min(as,hc)/max(as,hc), z = b*d
//   t = a + b. a*c = (min*max)^(1/2) * min/max = (min^3 / max)^(1/2), so with m = the smaller and
//   M = the bigger of the side's two averages in hundredths: y*100 = (m^3 / M)^(1/2) and y^2 is exact:
//     y >= k  <=>  m^3 >= (100*k)^2 * M      (k = 1: 10000, k = 1.6: 25600, k = 1.2: 14400)
//   Rounding to the nearest whole number (0.5 up): rounded y >= j  <=>  m^3 >= (100*j - 50)^2 * M.
//   a (and b) the same way: a*100 = (hsH*acH)^(1/2), rounded a >= j <=> hsH*acH >= (100*j - 50)^2.
//   A side whose two averages are both 0 gives 0 for everything (no division by 0).
// Markets: y from 1 up to below 1.6 -> Over 0.5 (confidence y/1.6*100); y of 1.6 or more -> Over 1.5 only
// (confidence min(y/2.2*100, 100)); y below 1 -> none. Over 2.5 confidence = min((y+z)/3*100, 100).
export type GoalMarket = { label: string; conf: number; prio: number };
export type GoalPick = {
  a: number; // Home a (a number)
  b: number; // Away b
  y: number; // Home y (not rounded)
  z: number; // Away z (not rounded)
  t: number; // a + b
  ra: number; // a rounded (Home:Away)
  rb: number; // b rounded
  ry: number; // y rounded (Y:Z)
  rz: number; // z rounded
  over25: number; // Over 2.5 confidence (y and z not rounded)
  sumYZ: number; // y + z (not rounded)
  pick: GoalMarket | null; // the pick of the match (null = no pick)
};

type SideGoal = { root: number; y: number; ry: number; rr: number; ge1: boolean; ge16: boolean; ge12: boolean };

function sideGoal(xH: number, yH: number): SideGoal {
  const B = (n: number) => BigInt(n);
  const mn = Math.min(xH, yH);
  const mx = Math.max(xH, yH);
  const prod = B(xH) * B(yH);
  // rounded a (or b): the biggest j with prod >= (100*j - 50)^2
  let rr = 0;
  while (rr < 200 && prod >= B((100 * (rr + 1) - 50) * (100 * (rr + 1) - 50))) rr++;
  const root = Math.sqrt(xH * yH) / 100;
  if (mx <= 0 || mn <= 0) {
    return { root, y: 0, ry: 0, rr, ge1: false, ge16: false, ge12: false };
  }
  const cube = B(mn) * B(mn) * B(mn);
  const M = B(mx);
  // rounded y: the biggest j with cube >= (100*j - 50)^2 * M
  let ry = 0;
  while (ry < 200 && cube >= B((100 * (ry + 1) - 50) * (100 * (ry + 1) - 50)) * M) ry++;
  return {
    root,
    y: Math.sqrt((mn * mn * mn) / mx) / 100,
    ry,
    rr,
    ge1: cube >= B(10000) * M,
    ge16: cube >= B(25600) * M,
    ge12: cube >= B(14400) * M,
  };
}

export function goalPick(hsH: number, hcH: number, asH: number, acH: number): GoalPick {
  const h = sideGoal(hsH, acH); // Home: hs and ac
  const w = sideGoal(asH, hcH); // Away: as and hc
  const sumYZ = h.y + w.y;
  const over25 = Math.min((sumYZ / 3) * 100, 100);

  // The market of a side (null when y is below 1).
  const market = (s: SideGoal, who: string): GoalMarket | null => {
    if (s.ge16) return { label: who + ' Over 1.5', conf: Math.min((s.y / 2.2) * 100, 100), prio: 2 };
    if (s.ge1) return { label: who + ' Over 0.5', conf: (s.y / 1.6) * 100, prio: 1 };
    return null;
  };
  const homeM = market(h, 'Home');
  const awayM = market(w, 'Away');

  let pick: GoalMarket | null = null;
  const better = (cur: GoalMarket | null, c: GoalMarket | null): GoalMarket | null => {
    if (c === null) return cur;
    if (cur === null) return c;
    if (c.conf > cur.conf) return c;
    if (c.conf === cur.conf && c.prio > cur.prio) return c;
    return cur;
  };
  if (h.ry + w.ry >= 3) {
    // Rounded Y + Z of 3 or more: the biggest confidence of the Home market, the Away market and Over 2.5.
    pick = better(pick, homeM);
    pick = better(pick, awayM);
    pick = better(pick, { label: 'Over 2.5', conf: over25, prio: 3 });
  } else {
    // Below 3: only Home Over 0.5 and Away Over 0.5, one counts when its confidence is 75 or more (y >= 1.2).
    if (homeM !== null && homeM.prio === 1 && h.ge12) pick = better(pick, homeM);
    if (awayM !== null && awayM.prio === 1 && w.ge12) pick = better(pick, awayM);
  }

  return {
    a: h.root,
    b: w.root,
    y: h.y,
    z: w.y,
    t: h.root + w.root,
    ra: h.rr,
    rb: w.rr,
    ry: h.ry,
    rz: w.ry,
    over25,
    sumYZ,
    pick,
  };
}

// GG + OVER 2.5 test on the Neo parts, exact integer maths, averages in hundredths.
//   Qualifies when Neo Home >= 1.7, Neo Away >= 1.7 and NeoSum >= 3.5 (all included).
//   In 1/400: 1.7 = 680 and 3.5 = 1400.
export function ggOverQualifies(hsH: number, hcH: number, asH: number, acH: number): boolean {
  const n = neoParts400(hsH, hcH, asH, acH);
  return n.home >= 680 && n.away >= 680 && n.home + n.away >= 1400;
}

// P = 100 * sqrt(A*B) / (1 + sqrt(A*B)). null when A*B is not usable.
export function pValue(a: number, b: number): number | null {
  const ab = a * b;
  if (!isFinite(ab) || ab < 0) return null;
  const s = Math.sqrt(ab);
  const p = (100 * s) / (1 + s);
  return isFinite(p) ? p : null;
}

// Q = the same formula as P, with A = t (home scored + away scored, 2 decimals) and
// B = total conceded (home conceded + away conceded, 2 decimals). null when not usable.
export function qValue(totalScored: number, totalConceded: number): number | null {
  return pValue(totalScored, totalConceded);
}

// C: A = (6/7)*min(ac,hc) + (1/7)*max(ac,hc), B = (6/7)*min(as,hs) + (1/7)*max(as,hs).
// With the averages in hundredths, A*7 = 6*min(acH,hcH) + max(acH,hcH) and
// B*7 = 6*min(asH,hsH) + max(asH,hsH), exact integers. A*B = (A*7 x B*7) / 490000.
// C = 100*sqrt(A*B)/(1+sqrt(A*B)) is 65 or more exactly when A*B >= 169/49,
// that is (A*7 x B*7) >= 1,690,000 (65 included). Exact integer maths.
// (Not shown in the ranking any more; kept because other files may read it.)
export function cAtLeast65(hsH: number, hcH: number, asH: number, acH: number): boolean {
  const aH7 = 6 * Math.min(acH, hcH) + Math.max(acH, hcH);
  const bH7 = 6 * Math.min(asH, hsH) + Math.max(asH, hsH);
  return aH7 * bH7 >= 1690000;
}

// FINAL, one side. xH and yH = the two averages of that side in hundredths
// (home side: hs and ac, away side: as and hc).
//   a = (1/3)*max, b = (2/3)*min, t = a + b, c = min/max, d = t*c, the side = d rounded to the
//   nearest whole number (0.5 goes up). With M = max and m = min in hundredths: t = (M + 2m)/300
//   and c = m/M, so d = (M + 2m)*m / (300*M). Exact integer rounding half up. If max is 0 the
//   side is 0.
export function finalSide(xH: number, yH: number): number {
  const M = Math.max(xH, yH);
  const m = Math.min(xH, yH);
  if (M <= 0) return 0;
  const num = (M + 2 * m) * m;
  const den = 300 * M;
  return Math.floor((2 * num + den) / (2 * den));
}

// FINAL t, one side, as an exact integer in 1/300: tH (or tA) = (M + 2m) / 300 with M = max and
// m = min of the side's two averages in hundredths. The match t = tH + tA is the sum of the two
// sides, so t = (that sum) / 300: 3 = 900, 3.5 = 1050. (Used by lib/fd/track.ts.)
export function finalT300(xH: number, yH: number): number {
  return Math.max(xH, yH) + 2 * Math.min(xH, yH);
}

// RATE, exact integer maths with BigInt, averages in hundredths. (The name studyRate is kept because
// other files import it; the formula is the fourth-root rate. The Rate list uses listRate instead.)
//   Home: a = (hs * (1/hc) * ac * (1/as))^(1/4)
//   Away: b = (as * (1/ac) * hc * (1/hs))^(1/4) = 1 / a
// With every average in hundredths the hundredths cancel: a^4 = (hsH*acH) / (hcH*asH) = top / bot.
// side = the team with the rate above 1 (Home when top > bot, Away when bot > top, Tie when equal).
// rate = that team's rate = (big / small)^(1/4), 1 or more.
//   ge14: rate >= 1.4 <=> (7/5)^4 = 2401/625, so 625*big >= 2401*small.
//   ge15: rate >= 1.5 <=> (3/2)^4 = 81/16, so 16*big >= 81*small.
//   ge16 (kept for lib/fd/track.ts): rate >= 1.6 <=> (8/5)^4 = 4096/625, so 625*big >= 4096*small.
//   ge2: rate >= 2 <=> big >= 16*small.
// null when hs, hc, as or ac is 0 (a denominator would be 0).
export function studyRate(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number
): { side: 'Home' | 'Away' | 'Tie'; rate: number; ge14: boolean; ge15: boolean; ge16: boolean; ge2: boolean } | null {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return null;
  const B = (n: number) => BigInt(n);
  const top = B(hsH) * B(acH); // a^4 = top / bot
  const bot = B(hcH) * B(asH);
  const big = top > bot ? top : bot;
  const small = top > bot ? bot : top;
  return {
    side: top > bot ? 'Home' : bot > top ? 'Away' : 'Tie',
    rate: Math.pow(Number(big) / Number(small), 0.25),
    ge14: B(625) * big >= B(2401) * small,
    ge15: B(16) * big >= B(81) * small,
    ge16: B(625) * big >= B(4096) * small,
    ge2: big >= B(16) * small,
  };
}

// The rate of the RATE 1.5+ list, exact integer maths with BigInt, averages in hundredths.
//   Home = (3/40)*hs + (18/40)*(1/hc) + (18/40)*(1/as) + (1/40)*ac
//   Away = (3/40)*as + (18/40)*(1/ac) + (18/40)*(1/hs) + (1/40)*hc
//   Rate = Home / Away if Home > Away, else Away / Home
// With the averages in hundredths (the shared 1/4000 cancels in the division):
//   Home = nh/dh, nh = (3*hsH + acH)*hcH*asH + 180000*(hcH + asH), dh = hcH*asH
//   Away = na/da, na = (3*asH + hcH)*acH*hsH + 180000*(acH + hsH), da = acH*hsH
//   ge15: Rate >= 1.5  <=>  2 * big >= 3 * small.
// side = the stronger team (Tie when Home = Away, Rate 1).
// null when hs, hc, as or ac is 0 (a denominator would be 0).
export function listRate(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number
): { side: 'Home' | 'Away' | 'Tie'; rate: number; ge15: boolean } | null {
  if (hsH <= 0 || hcH <= 0 || asH <= 0 || acH <= 0) return null;
  const B = (n: number) => BigInt(n);
  const dh = B(hcH) * B(asH);
  const da = B(acH) * B(hsH);
  const nh = (B(3) * B(hsH) + B(acH)) * dh + B(180000) * (B(hcH) + B(asH));
  const na = (B(3) * B(asH) + B(hcH)) * da + B(180000) * (B(acH) + B(hsH));
  const homeTop = nh * da; // Home / Away = homeTop / awayTop
  const awayTop = na * dh;
  const big = homeTop > awayTop ? homeTop : awayTop;
  const small = homeTop > awayTop ? awayTop : homeTop;
  return {
    side: homeTop > awayTop ? 'Home' : awayTop > homeTop ? 'Away' : 'Tie',
    rate: Number(big) / Number(small),
    ge15: B(2) * big >= B(3) * small,
  };
}

// HEART FORMULA. Averages in hundredths, exact integer maths.
//   Home = 1/((27/40)*hc) + (9/40)*ac + 1/((3/40)*as) + (1/40)*hs
//   Away = 1/((27/40)*ac) + (9/40)*hc + 1/((3/40)*hs) + (1/40)*as
// With every average in hundredths the Home value is nh/dh and the Away value is na/da:
//   nh = 48,000,000*as + 729*ac*hc*as + 432,000,000*hc + 81*hs*hc*as,  dh = 324,000*hc*as
//   na = 48,000,000*hs + 729*hc*ac*hs + 432,000,000*ac + 81*as*ac*hs,  dh = 324,000*ac*hs
// home = Home/Away is 1.5 or more. away = Away/Home is 1.5 or more.
// (The ranking list no longer uses home/away for the heart: T decides it. They are kept
// because lib/fd/track.ts still reads them.)
// rateHome and rateAway are the two rates (the b value used by T).
// null when hs, hc, as or ac is 0 (a denominator would be 0).
export function heartRates(
  hs: number,
  hc: number,
  as: number,
  ac: number
): { home: boolean; away: boolean; rateHome: number; rateAway: number } | null {
  if (hs <= 0 || hc <= 0 || as <= 0 || ac <= 0) return null;
  const B = (n: number) => BigInt(n);
  const nh =
    B(48000000) * B(as) + B(729) * B(ac) * B(hc) * B(as) + B(432000000) * B(hc) + B(81) * B(hs) * B(hc) * B(as);
  const dh = B(324000) * B(hc) * B(as);
  const na =
    B(48000000) * B(hs) + B(729) * B(hc) * B(ac) * B(hs) + B(432000000) * B(ac) + B(81) * B(as) * B(ac) * B(hs);
  const da = B(324000) * B(ac) * B(hs);
  const homeTop = nh * da; // Home / Away = homeTop / awayTop
  const awayTop = na * dh;
  const two = B(2);
  const three = B(3);
  return {
    home: two * homeTop >= three * awayTop, // Home / Away >= 1.5
    away: two * awayTop >= three * homeTop, // Away / Home >= 1.5
    rateHome: Number(homeTop) / Number(awayTop),
    rateAway: Number(awayTop) / Number(homeTop),
  };
}

// TRUST. a = rx, b = heart rate, a >= 0, b >= 0, a + b > 0.
//   D = |a - b| / (a + b),  T = 100 * D (0 to 100).
// null when a or b is not usable.
export function trustT(a: number, b: number): number | null {
  if (!isFinite(a) || !isFinite(b) || a < 0 || b < 0 || a + b <= 0) return null;
  const d = Math.abs(a - b) / (a + b);
  const t = 100 * d;
  return isFinite(t) ? t : null;
}

// Rounds num/den half up (0.5 goes up), exact. num >= 0, den > 0.
function roundHalfUp(num: bigint, den: bigint): number {
  const two = BigInt(2);
  return Number((two * num + den) / (two * den));
}

// X:Y from Score 2. Averages are given in hundredths.
//   X = (min(hs,ac) / (1 + max(hs,ac))) * hs      (home part of Score 2 * home scored)
//   Y = (min(as,hc) / (1 + max(as,hc))) * as      (away part of Score 2 * away scored)
// x and y are rounded half up; rawX and rawY are the unrounded numbers.
export function score2Xy(
  hsH: number,
  hcH: number,
  asH: number,
  acH: number
): { x: number; y: number; rawX: number; rawY: number } {
  const B = (n: number) => BigInt(n);
  const hundred = B(100);
  const m1 = Math.min(hsH, acH);
  const M1 = Math.max(hsH, acH);
  const m2 = Math.min(asH, hcH);
  const M2 = Math.max(asH, hcH);
  const num1 = B(m1) * B(hsH);
  const den1 = (hundred + B(M1)) * hundred;
  const num2 = B(m2) * B(asH);
  const den2 = (hundred + B(M2)) * hundred;
  return {
    x: roundHalfUp(num1, den1),
    y: roundHalfUp(num2, den2),
    rawX: Number(num1) / Number(den1),
    rawY: Number(num2) / Number(den2),
  };
}

// Rate: bigger / smaller of (total scored, total conceded), both in hundredths.
// null when the smaller one is 0.
export function overRate(concedeH: number, tHundredths: number): number | null {
  const big = Math.max(concedeH, tHundredths);
  const small = Math.min(concedeH, tHundredths);
  if (small <= 0) return null;
  return big / small;
}

type RxItem = {
  team: string;
  rx: number;
  tick: boolean;
  star: boolean;
  boom: boolean; // 💥: the Neo rate (Neo Home/Neo Away or Neo Away/Neo Home) is 2 or more
  heart: boolean; // not used for the heart symbol any more (T decides it), kept as it was
  heartRate: number | null; // the heart rate (null = no heart result), the b value used by T
  line: string;
  extra: string;
  order: number;
};
type RateItem = {
  team: string; // the team whose rate is 1.5 or more
  rate: number; // its rate (listRate)
  boom: boolean; // 💥: the team's Neo rate is 2 or more
  line: string;
  extra: string;
  order: number;
};
type DrawEntry = {
  label: string;
  home: number;
  away: number;
  diff: number;
  tick: boolean;
  tag: string;
  extra: string;
  order: number;
};
type GgEntry = {
  label: string;
  home: number; // Neo Home
  away: number; // Neo Away
  sum: number; // NeoSum
  extra: string;
  order: number;
};
type TeamOverItem = {
  team: string;
  neo: number; // the team's Neo (Neo Home for the home team, Neo Away for the away team)
  line: string;
  extra: string;
  order: number;
};
type OverItem = {
  name: string;
  tHundredths: number; // t = hs + as in hundredths, exact
  concedeH: number; // home conceded + away conceded in hundredths, exact
  hcH: number; // home conceded in hundredths
  acH: number; // away conceded in hundredths
  score: number;
  score2: number;
  fH: number; // f = Score 2 * total scored, in hundredths
  p: number | null; // P from f and NeoSum (null = not usable)
  fh: number; // Final home (whole number)
  fa: number; // Final away (whole number)
  target: boolean; // 🎯 (OVER 2 list): Final total 3 with n > 1.5, or Final total above 3 with n > 2
  nValue: number; // n = (hs*hc*as*ac)^(1/4), shown in brackets in the OVER 2 list
  tsH2: number; // tsquare in 1/10000 (exact): (B, tsquare) when 2.9 or more, (C, tsquare) from 2.5 up to below 2.9
  rec: number | null; // c when c >= 0.8 (the (Rec, c) tag of the OVER 2 list), else null
  goal: GoalPick; // the goal pick data (OVER 3 and OVER 4 lists)
  extra: string; // the date (league matches) or the league (pasted matches)
  order: number;
};

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function hundredths(n: number): number {
  return Math.round(round2(n) * 100);
}

// n = (hs*hc*as*ac)^(1/4), as a decimal number for display (the 🎯 test itself is exact, see nAbove15).
function nOf(hs: number, hc: number, as: number, ac: number): number {
  const prod = hs * hc * as * ac;
  return prod > 0 ? Math.pow(prod, 0.25) : 0;
}

// The 🎯 of the OVER 2 list: Final total exactly 3 and n > 1.5, or Final total above 3 (4 or more)
// and n > 2. total = Final home + Final away. Averages in hundredths.
function overTarget(total: number, hsH: number, hcH: number, asH: number, acH: number): boolean {
  if (total === 3) return nAbove15(hsH, hcH, asH, acH);
  if (total >= 4) return nAbove2(hsH, hcH, asH, acH);
  return false;
}

// The tsquare tag of the OVER 2 list. tsH2 = tsquare in 1/10000 (exact).
//   2.9 or more (2.9 included): " (B, 3.10)". From 2.5 (included) up to below 2.9: " (C, 2.64)".
//   Below 2.5: nothing. The value is shown with 2 decimals.
function tsquareTag(tsH2: number): string {
  if (tsH2 >= TSQUARE_B_CUT) return ' (B, ' + (tsH2 / 10000).toFixed(2) + ')';
  if (tsH2 >= TSQUARE_C_CUT) return ' (C, ' + (tsH2 / 10000).toFixed(2) + ')';
  return '';
}

// The (Rec, c) tag of the OVER 2 list: shown when c is 0.8 or more (rec is not null).
// c is shown with 2 decimals.
function recTag(rec: number | null): string {
  return rec === null ? '' : ' (Rec, ' + rec.toFixed(2) + ')';
}

// One entry of the OVER 2 list: the match with its home:away, 🎯 when the n check qualifies, n in
// brackets, the B / C tsquare tag, (Rec, c), then the date or league on the next line.
function overEntry(m: OverItem, i: number): string {
  return (
    i + 1 + ') ' + m.name + '   ' + m.fh + ':' + m.fa + (m.target ? ' 🎯' : '') +
    ' (' + m.nValue.toFixed(3) + ')' +
    tsquareTag(m.tsH2) +
    recTag(m.rec) +
    (m.extra ? '\n' + m.extra : '')
  );
}

// One entry of the OVER 3 and OVER 4 lists: the match with the pick and its confidence (1 decimal), then
// the line t | Home:Away | Y:Z, then the date or league.
function goalEntry(m: OverItem, i: number, label: string, conf: number): string {
  const g = m.goal;
  return (
    i + 1 + ') ' + m.name + '   ' + label + ' (' + conf.toFixed(1) + '%)' +
    '\nt ' + g.t.toFixed(2) + ' | Home:Away ' + g.ra + ':' + g.rb + ' | Y:Z ' + g.ry + ':' + g.rz +
    (m.extra ? '\n' + m.extra : '')
  );
}

// Exact test of |Home point - Away point| <= 0.2, with the four averages in hundredths.
//   Home point = hs*ac / ((100+hc)*(100+as))
//   Away point = as*hc / ((100+ac)*(100+hs))
//   |Nh/Dh - Na/Da| <= 1/5  <=>  5 * |Nh*Da - Na*Dh| <= Dh*Da
export function isDraw(hs: number, hc: number, as: number, ac: number): boolean {
  const B = (n: number) => BigInt(n);
  const hundred = B(100);
  const nh = B(hs) * B(ac);
  const dh = (hundred + B(hc)) * (hundred + B(as));
  const na = B(as) * B(hc);
  const da = (hundred + B(ac)) * (hundred + B(hs));
  let cross = nh * da - na * dh;
  if (cross < B(0)) cross = -cross;
  return B(5) * cross <= dh * da;
}

// Which side the main formula favours: Home if Home point > Away point, else Away.
// Exact: Nh/Dh > Na/Da  <=>  Nh*Da > Na*Dh.
function mainStronger(hs: number, hc: number, as: number, ac: number): 'Home' | 'Away' {
  const B = (n: number) => BigInt(n);
  const hundred = B(100);
  const nh = B(hs) * B(ac);
  const dh = (hundred + B(hc)) * (hundred + B(as));
  const na = B(as) * B(hc);
  const da = (hundred + B(ac)) * (hundred + B(hs));
  return nh * da > na * dh ? 'Home' : 'Away';
}

// Exact RX test with the four averages in hundredths.
//   Home rx = Hp / Ap >= 2  <=>  Nh*Da >= 2*Na*Dh, and needs Ap > 0 (Na > 0)
//   Away rx = Ap / Hp >= 2  <=>  Na*Dh >= 2*Nh*Da, and needs Hp > 0 (Nh > 0)
export function rxQualifies(hs: number, hc: number, as: number, ac: number): { home: boolean; away: boolean } {
  const B = (n: number) => BigInt(n);
  const zero = B(0);
  const two = B(2);
  const hundred = B(100);
  const nh = B(hs) * B(ac);
  const dh = (hundred + B(hc)) * (hundred + B(as));
  const na = B(as) * B(hc);
  const da = (hundred + B(ac)) * (hundred + B(hs));
  return {
    home: na > zero && nh * da >= two * na * dh,
    away: nh > zero && na * dh >= two * nh * da,
  };
}

// Supporting formula, exact, averages in hundredths.
//   X = hs/hc + ac/as = N / (hc*as),  Y = as/ac + hc/hs = N / (ac*hs),  N = hs*as + ac*hc
//   D2 = |X - Y| = N * |ac*hs - hc*as| / (hc*as*ac*hs)
//   Returns null when hs, hc, as or ac is 0.
type Support = { small: boolean; big: boolean; stronger: 'Home' | 'Away' };
function support(hs: number, hc: number, as: number, ac: number): Support | null {
  if (hs <= 0 || hc <= 0 || as <= 0 || ac <= 0) return null;
  const B = (n: number) => BigInt(n);
  const n = B(hs) * B(as) + B(ac) * B(hc);
  const diff = B(ac) * B(hs) - B(hc) * B(as);
  const absDiff = diff < B(0) ? -diff : diff;
  const den = B(hc) * B(as) * B(ac) * B(hs);
  return {
    small: B(5) * n * absDiff <= den, // D2 <= 0.2
    big: n * absDiff >= B(3) * den, // D2 >= 3
    stronger: diff > B(0) ? 'Home' : 'Away', // X > Y <=> ac*hs > hc*as
  };
}

function kickoff(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Lagos',
  });
}

function pack(header: string, entries: string[], footer: string): string[] {
  const messages: string[] = [];
  let current = header + '\n';
  entries.forEach((entry) => {
    const piece = '\n' + entry + '\n';
    if (current.length + piece.length > LIMIT && current.length > header.length + 2) {
      messages.push(current);
      current = header + ' (continued)\n';
    }
    current += piece;
  });
  if (footer) {
    if (current.length + footer.length + 2 > LIMIT) {
      messages.push(current);
      current = header + ' (continued)\n';
    }
    current += '\n' + footer;
  }
  messages.push(current);
  return messages;
}

// The RATE 1.5+ section (football only): every team whose rate (listRate) is 1.5 or more,
// one list, highest rate first. Formatted like the old WIN list: team name, rate (3 decimals),
// Home vs / Away at, then the date or league. 💥 after the name when the team's Neo rate is 2+.
// The footer carries the notes (not ranked matches, no accuracy promised).
function rateMessages(title: string, items: RateItem[], footer: string): string[] {
  const header = 'RATE 1.5+ - ' + title + ' (' + items.length + ')';
  if (items.length === 0) return [header + '\nNone' + (footer ? '\n\n' + footer : '')];
  const sorted = items.slice().sort((a, b) => b.rate - a.rate || a.order - b.order);
  const entries = sorted.map(
    (x, i) =>
      i + 1 + ') ' + x.team + (x.boom ? ' 💥' : '') + '   rate ' + x.rate.toFixed(3) +
      '\n' + x.line + (x.extra ? '\n' + x.extra : '')
  );
  return pack(header, entries, footer);
}

// The RX 2+ section (BASKETBALL only): one descending list, highest rx first.
// Check mark when D2 >= 3. Star when the side's X:Y number is bigger than its opponent's.
// 💥 when the Neo rate is 2 or more (symbol only).
// Every side with a heart rate shows T in brackets (T from rx and the heart rate), and the
// heart only when T is 60 or more (60 included). No heart result = no brackets, no heart.
function rxMessages(title: string, items: RxItem[], footer: string): string[] {
  const header = 'RX 2+ - ' + title + ' (' + items.length + ')';
  if (items.length === 0) return [header + '\nNone' + (footer ? '\n\n' + footer : '')];
  const sorted = items.slice().sort((a, b) => b.rx - a.rx || a.order - b.order);
  const entries = sorted.map((x, i) => {
    let heartPart = '';
    if (x.heartRate !== null) {
      const t = trustT(x.rx, x.heartRate);
      if (t !== null) {
        heartPart = (t >= 60 ? ' ❤️' : '') + ' (' + t.toFixed(1) + ')';
      }
    }
    return (
      i + 1 + ') ' + x.team + (x.tick ? ' ✅' : '') + (x.star ? ' ⭐' : '') + (x.boom ? ' 💥' : '') + heartPart +
      '   rx ' + x.rx.toFixed(3) +
      '\n' + x.line + (x.extra ? '\n' + x.extra : '')
    );
  });
  return pack(header, entries, footer);
}

// The DRAW section: closest first (smallest difference on top).
function drawMessages(title: string, draws: DrawEntry[]): string[] {
  const header = 'DRAW - ' + title + ' (' + draws.length + ')';
  if (draws.length === 0) return [header + '\nNone'];
  const sorted = draws.slice().sort((a, b) => a.diff - b.diff || a.order - b.order);
  const entries = sorted.map(
    (d, i) =>
      i + 1 + ') ' + d.label + (d.tick ? ' ✅' : '') + ' ' + d.tag +
      '\nHome ' + d.home.toFixed(3) + ' | Away ' + d.away.toFixed(3) +
      ' | difference ' + d.diff.toFixed(3) + (d.extra ? '\n' + d.extra : '')
  );
  return pack(header, entries, '');
}

// The GG + OVER 2.5 section (football only): highest NeoSum first.
// The number in brackets is NeoSum (Neo Home + Neo Away).
function ggMessages(title: string, items: GgEntry[]): string[] {
  const header = 'GG + OVER 2.5 - ' + title + ' (' + items.length + ')';
  if (items.length === 0) return [header + '\nNone'];
  const sorted = items.slice().sort((a, b) => b.sum - a.sum || a.order - b.order);
  const entries = sorted.map(
    (g, i) =>
      i + 1 + ') ' + g.label + ' (' + g.sum.toFixed(2) + ')' +
      '\nHome ' + g.home.toFixed(2) + ' | Away ' + g.away.toFixed(2) +
      (g.extra ? '\n' + g.extra : '')
  );
  return pack(header, entries, '');
}

// The TEAM OVER 1.5 section (football only): every side whose Neo is 2 or more, one list,
// highest Neo first. Formatted like the old WIN list: team name and its Neo (3 decimals),
// then Home vs / Away at, then the date or league.
function teamOverMessages(title: string, items: TeamOverItem[]): string[] {
  const header = 'TEAM OVER 1.5 - ' + title + ' (' + items.length + ')';
  if (items.length === 0) return [header + '\nNone'];
  const sorted = items.slice().sort((a, b) => b.neo - a.neo || a.order - b.order);
  const entries = sorted.map(
    (t, i) => i + 1 + ') ' + t.team + '   ' + t.neo.toFixed(3) + '\n' + t.line + (t.extra ? '\n' + t.extra : '')
  );
  return pack(header, entries, '');
}

// Basketball bracket number: Score - 10, floored. The tiny 1e-9 stops a Score that is
// exactly on a whole number from dropping a point through floating-point error.
function bracketBasket(m: OverItem): number {
  return Math.floor(m.score - 10 + 1e-9);
}

// The basketball h LIST, after the basketball main list.
//   ALL matches (no 3+ cut), h = f * g, highest h first. No g (both conceded 0) = left out.
function hListBasketMessages(title: string, items: OverItem[]): string[] {
  const rows: { m: OverItem; g: number; hH: number }[] = [];
  let noG = 0;
  items.forEach((m) => {
    const hH = hHundredths(m.fH, m.hcH, m.acH);
    if (hH === null) {
      noG++;
      return;
    }
    const big = Math.max(m.hcH, m.acH);
    const small = Math.min(m.hcH, m.acH);
    rows.push({ m, g: small / big, hH });
  });
  rows.sort((a, b) => b.hH - a.hH || a.m.order - b.m.order);
  const header = 'BASKETBALL OVER h LIST (all matches) - ' + title + ' (' + rows.length + ')';
  const footer =
    (noG > 0 ? noG + ' match(es) left out: both conceded averages are 0, so no g.\n' : '') +
    'h = f x g, f = Score 2 x total scored, g = smaller conceded / bigger conceded. Highest h first.';
  if (rows.length === 0) return [header + '\nNone\n\n' + footer];
  const entries = rows.map(
    (x, i) =>
      i + 1 + ') ' + x.m.name + ' (' + (x.hH / 100).toFixed(2) + ')' +
      '\nf ' + (x.m.fH / 100).toFixed(2) + ' x g ' + x.g.toFixed(3) + ' = h ' + (x.hH / 100).toFixed(2) +
      (x.m.extra ? '\n' + x.m.extra : '')
  );
  return pack(header, entries, footer);
}

// The football OVER section: four lists. Every entry keeps its date or league line underneath.
//   List 1, OVER (P 75+): only the matches with P of 75 or more (75 included), ranked by P,
//   highest first. Each entry is the match with its P (1 decimal), then the date or league.
//   List 2, OVER 2: the matches with Final home + away of 3 or more (3 included), ranked by P,
//   highest first (a match with no P goes last). Each entry is the match with its home:away next to
//   it, then 🎯 when the n check qualifies (Final total 3 with n > 1.5, or Final total above 3 with
//   n > 2), then n in brackets (3 decimals, on every match of the list), then the tsquare tag when the
//   match's tsquare is 2.5 or more: (B, tsquare) from 2.9 (included), (C, tsquare) from 2.5 (included)
//   up to below 2.9 (tsquare with 2 decimals), then (Rec, c) when c is 0.8 or more, then the date or league.
//   List 3, OVER 3: the goal pick of every match that has one, ranked by its confidence, highest first
//   (same confidence: Over 2.5, then Over 1.5, then Over 0.5, then the original order).
//   List 4, OVER 4: every match with Over 2.5 confidence of 80 or more, ranked by y + z (not rounded),
//   highest first (same sum: the original order).
function overMessages(title: string, items: OverItem[]): string[] {
  // List 1
  const p75 = items
    .filter((m) => m.p !== null && m.p >= P_CUT - 1e-9)
    .sort((a, b) => (b.p as number) - (a.p as number) || a.order - b.order);
  const header1 = 'OVER (P 75+) - ' + title + ' (' + p75.length + ')';
  const list1 =
    p75.length === 0
      ? [header1 + '\nNone']
      : pack(
          header1,
          p75.map(
            (m, i) =>
              i + 1 + ') ' + m.name + ' (' + (m.p as number).toFixed(1) + ')' + (m.extra ? '\n' + m.extra : '')
          ),
          ''
        );

  // List 2: ranked by P, highest first; a match with no P goes last.
  const f3 = items
    .filter((m) => m.fh + m.fa >= 3)
    .sort((a, b) => {
      if (a.p !== null && b.p !== null) return b.p - a.p || a.order - b.order;
      if (a.p !== null) return -1;
      if (b.p !== null) return 1;
      return a.order - b.order;
    });
  const header2 = 'OVER 2 (Final home + away 3+) - ' + title + ' (' + f3.length + ')';
  const list2 =
    f3.length === 0
      ? [header2 + '\nNone']
      : pack(header2, f3.map((m, i) => overEntry(m, i)), '');

  // List 3: the pick of every match that has one, ranked by its confidence.
  const picked = items
    .filter((m) => m.goal.pick !== null)
    .sort((a, b) => {
      const pa = a.goal.pick as GoalMarket;
      const pb = b.goal.pick as GoalMarket;
      if (pb.conf !== pa.conf) return pb.conf - pa.conf;
      if (pb.prio !== pa.prio) return pb.prio - pa.prio;
      return a.order - b.order;
    });
  const header3 = 'OVER 3 (goal pick of the match) - ' + title + ' (' + picked.length + ')';
  const list3 =
    picked.length === 0
      ? [header3 + '\nNone']
      : pack(
          header3,
          picked.map((m, i) => goalEntry(m, i, (m.goal.pick as GoalMarket).label, (m.goal.pick as GoalMarket).conf)),
          ''
        );

  // List 4: Over 2.5 confidence of 80 or more, ranked by y + z (not rounded), highest first.
  const over80 = items
    .filter((m) => m.goal.over25 >= OVER25_CONF_CUT - 1e-9)
    .sort((a, b) => b.goal.sumYZ - a.goal.sumYZ || a.order - b.order);
  const header4 = 'OVER 4 (Over 2.5 confidence 80%+) - ' + title + ' (' + over80.length + ')';
  const list4 =
    over80.length === 0
      ? [header4 + '\nNone']
      : pack(header4, over80.map((m, i) => goalEntry(m, i, 'Over 2.5', m.goal.over25)), '');

  return list1.concat(list2).concat(list3).concat(list4);
}

// The basketball OVER RANKING: one single list, highest Score first, then the h list.
function overBasketballMessages(title: string, items: OverItem[]): string[] {
  const header = 'BASKETBALL OVER RANKING - ' + title + ' (' + items.length + ')';
  if (items.length === 0) return [header + '\nNone'];
  const sorted = items.slice().sort((a, b) => b.score - a.score || a.order - b.order);
  const entries = sorted.map(
    (m, i) =>
      i + 1 + ') ' + m.name + ' (' + bracketBasket(m) + ')' +
      '\nScore ' + m.score.toFixed(3) + (m.extra ? '\n' + m.extra : '')
  );
  return pack(header, entries, '').concat(hListBasketMessages(title, items));
}

// Builds the draw tag and tick for one match (averages already in hundredths).
function drawInfo(hsH: number, hcH: number, asH: number, acH: number): { tick: boolean; tag: string } {
  const sup = support(hsH, hcH, asH, acH);
  const main = mainStronger(hsH, hcH, asH, acH);
  const tick = sup !== null && sup.small && isDraw(hsH, hcH, asH, acH);
  return { tick, tag: '(' + main + ', ' + (sup ? sup.stronger : '-') + ')' };
}

// ── Part 1: football-data competitions ────────────────────────────────────
export type RankComp = { code: string; name: string; count: number };

export async function listRankComps(): Promise<
  { ok: true; comps: RankComp[] } | { ok: false; error: string }
> {
  try {
    const supabase = createAdminClient();
    const fx = await supabase.from('fd_fixtures').select('comp_code').eq('status', 'pending').limit(2000);
    if (fx.error) return { ok: false, error: 'could not read the fixtures' };
    const counts: Record<string, number> = {};
    ((fx.data ?? []) as unknown as { comp_code: string }[]).forEach((r) => {
      counts[r.comp_code] = (counts[r.comp_code] ?? 0) + 1;
    });

    const cp = await supabase.from('fd_competitions').select('code, name, in_season');
    if (cp.error) return { ok: false, error: 'could not read the competitions' };
    const comps: RankComp[] = [];
    ((cp.data ?? []) as unknown as { code: string; name: string; in_season: boolean }[]).forEach((c) => {
      if (c.in_season === true && counts[c.code]) {
        comps.push({ code: c.code, name: c.name, count: counts[c.code] });
      }
    });
    comps.sort((a, b) => a.name.localeCompare(b.name));
    return { ok: true, comps };
  } catch (e) {
    console.error('rank comps failed');
    return { ok: false, error: 'something went wrong' };
  }
}

type FxRow = {
  fd_match_id: number;
  match_date: string;
  home_name: string;
  away_name: string;
  hs: number | string | null;
  hc: number | string | null;
  asc_: number | string | null;
  ac: number | string | null;
  skip_reason: string | null;
};

export async function rankCompetition(
  code: string
): Promise<{ ok: true; messages: string[] } | { ok: false; error: string }> {
  try {
    const supabase = createAdminClient();
    const cp = await supabase.from('fd_competitions').select('name').eq('code', code).maybeSingle();
    const name = cp.data && typeof (cp.data as { name?: string }).name === 'string'
      ? (cp.data as { name: string }).name
      : code;

    const fx = await supabase
      .from('fd_fixtures')
      .select('fd_match_id, match_date, home_name, away_name, hs, hc, asc_, ac, skip_reason')
      .eq('comp_code', code)
      .eq('status', 'pending')
      .order('match_date', { ascending: true })
      .limit(200);
    if (fx.error) return { ok: false, error: 'could not read the fixtures' };
    const rows = (fx.data ?? []) as unknown as FxRow[];

    let valid = 0;
    const rateItems: RateItem[] = [];
    const draws: DrawEntry[] = [];
    const ggItems: GgEntry[] = [];
    const teamOvers: TeamOverItem[] = [];
    const overs: OverItem[] = [];
    const notRanked: string[] = [];
    rows.forEach((r, i) => {
      if (r.hs === null || r.hc === null || r.asc_ === null || r.ac === null) {
        notRanked.push(r.home_name + ' - ' + r.away_name + ': ' + (r.skip_reason ? r.skip_reason : 'no averages stored yet'));
        return;
      }
      const hs = round2(Number(r.hs));
      const hc = round2(Number(r.hc));
      const as = round2(Number(r.asc_));
      const ac = round2(Number(r.ac));
      if (![hs, hc, as, ac].every((n) => isFinite(n))) {
        notRanked.push(r.home_name + ' - ' + r.away_name + ': unreadable averages');
        return;
      }
      valid++;
      const hsH = hundredths(hs);
      const hcH = hundredths(hc);
      const asH = hundredths(as);
      const acH = hundredths(ac);
      const when = kickoff(r.match_date);
      const hp = homePoint(hs, hc, as, ac);
      const ap = awayPoint(hs, hc, as, ac);

      // RATE 1.5+: the team whose rate (listRate) is 1.5 or more, 💥 when its Neo rate is 2 or more.
      const bm = boomQualifies(hsH, hcH, asH, acH);
      const lr = listRate(hsH, hcH, asH, acH);
      if (lr !== null && lr.ge15 && lr.side !== 'Tie') {
        const isHome = lr.side === 'Home';
        rateItems.push({
          team: isHome ? r.home_name : r.away_name,
          rate: lr.rate,
          boom: isHome ? bm.home : bm.away,
          line: isHome ? 'Home vs ' + r.away_name : 'Away at ' + r.home_name,
          extra: when,
          order: i,
        });
      }
      if (isDraw(hsH, hcH, asH, acH)) {
        const info = drawInfo(hsH, hcH, asH, acH);
        draws.push({
          label: r.home_name + ' - ' + r.away_name,
          home: hp,
          away: ap,
          diff: Math.abs(hp - ap),
          tick: info.tick,
          tag: info.tag,
          extra: when,
          order: i,
        });
      }
      if (ggOverQualifies(hsH, hcH, asH, acH)) {
        const parts = newScoreParts(hs, hc, as, ac);
        ggItems.push({
          label: r.home_name + ' - ' + r.away_name,
          home: parts.home,
          away: parts.away,
          sum: parts.home + parts.away,
          extra: when,
          order: i,
        });
      }
      // TEAM OVER 1.5: a team whose Neo is 2 or more (800 or more in 1/400, exact).
      const neo = neoParts400(hsH, hcH, asH, acH);
      if (neo.home >= 800) {
        teamOvers.push({ team: r.home_name, neo: neo.home / 400, line: 'Home vs ' + r.away_name, extra: when, order: i * 2 });
      }
      if (neo.away >= 800) {
        teamOvers.push({ team: r.away_name, neo: neo.away / 400, line: 'Away at ' + r.home_name, extra: when, order: i * 2 + 1 });
      }
      const fH = fHundredths(hs, hc, as, ac);
      const finalHome = finalSide(hsH, acH);
      const finalAway = finalSide(asH, hcH);
      overs.push({
        name: r.home_name + ' - ' + r.away_name,
        tHundredths: hsH + asH,
        concedeH: hcH + acH,
        hcH,
        acH,
        score: overScore(hs, hc, as, ac),
        score2: overScore2(hs, hc, as, ac),
        fH,
        p: pValue(fH / 100, newScore(hs, hc, as, ac)),
        fh: finalHome,
        fa: finalAway,
        target: overTarget(finalHome + finalAway, hsH, hcH, asH, acH),
        nValue: nOf(hs, hc, as, ac),
        tsH2: tsquare10000(hsH, hcH, asH, acH),
        rec: recC(hsH, hcH, asH, acH),
        goal: goalPick(hsH, hcH, asH, acH),
        extra: when,
        order: i,
      });
    });

    const footerParts: string[] = [];
    if (notRanked.length > 0) footerParts.push('NOT RANKED:\n' + notRanked.join('\n'));
    footerParts.push('Rule-based order from the formula. No accuracy is promised.');
    if (valid === 0) {
      return { ok: true, messages: ['RANKING - ' + name + '\n\nNo stored match has averages yet.\n\n' + footerParts.join('\n\n')] };
    }
    const messages = rateMessages(name, rateItems, footerParts.join('\n\n'))
      .concat(drawMessages(name, draws))
      .concat(ggMessages(name, ggItems))
      .concat(teamOverMessages(name, teamOvers))
      .concat(overMessages(name, overs));
    return { ok: true, messages };
  } catch (e) {
    console.error('rank competition failed');
    return { ok: false, error: 'something went wrong' };
  }
}

// ── Part 2: the matches pasted into the storage ───────────────────────────
export type PastedRow = { name: string; dataLine: string; league: string | null };

function splitTeams(name: string): { home: string; away: string } | null {
  const seps = [' - ', ' vs ', ' v '];
  for (const sep of seps) {
    const at = name.toLowerCase().indexOf(sep);
    if (at > 0) return { home: name.slice(0, at).trim(), away: name.slice(at + sep.length).trim() };
  }
  return null;
}

// A stored league that starts with the word Basketball marks a basketball match.
function isBasketball(league: string | null): boolean {
  if (!league) return false;
  return league.trim().toLowerCase().indexOf('basketball') === 0;
}

// Ranks one group of pasted matches: football (basketball = false) or basketball (true).
function rankPastedGroup(rows: PastedRow[], basketball: boolean): string[] {
  let valid = 0;
  const rxItems: RxItem[] = [];
  const rateItems: RateItem[] = [];
  const draws: DrawEntry[] = [];
  const ggItems: GgEntry[] = [];
  const teamOvers: TeamOverItem[] = [];
  const overs: OverItem[] = [];
  const unreadable: string[] = [];
  rows.forEach((r, i) => {
    const parts = r.dataLine.split(',').map((x) => x.trim());
    if (parts.length !== 4 && parts.length !== 6) {
      unreadable.push(r.name);
      return;
    }
    const nums = parts.slice(parts.length - 4).map((x) => Number(x));
    if (nums.some((n) => !isFinite(n) || n < 0)) {
      unreadable.push(r.name);
      return;
    }
    valid++;
    const [hs, hc, as, ac] = nums.map(round2);
    const hsH = hundredths(hs);
    const hcH = hundredths(hc);
    const asH = hundredths(as);
    const acH = hundredths(ac);
    const teams = splitTeams(r.name);
    const homeName = teams ? teams.home : 'Home team of ' + r.name;
    const awayName = teams ? teams.away : 'Away team of ' + r.name;
    const league = r.league ? r.league.replace(/^basketball\s*\|?\s*/i, '').trim() : '';
    const hp = homePoint(hs, hc, as, ac);
    const ap = awayPoint(hs, hc, as, ac);
    const bm = boomQualifies(hsH, hcH, asH, acH);

    if (basketball) {
      // Basketball keeps the RX 2+ section as it was.
      const q = rxQualifies(hsH, hcH, asH, acH);
      const sup = support(hsH, hcH, asH, acH);
      const rxTick = sup !== null && sup.big;
      const xy = score2Xy(hsH, hcH, asH, acH);
      const hr = heartRates(hsH, hcH, asH, acH);
      if (q.home) {
        rxItems.push({ team: homeName, rx: hp / ap, tick: rxTick, star: xy.x > xy.y, boom: bm.home, heart: hr !== null && hr.home, heartRate: hr !== null ? hr.rateHome : null, line: 'Home vs ' + awayName, extra: league, order: i * 2 });
      }
      if (q.away) {
        rxItems.push({ team: awayName, rx: ap / hp, tick: rxTick, star: xy.y > xy.x, boom: bm.away, heart: hr !== null && hr.away, heartRate: hr !== null ? hr.rateAway : null, line: 'Away at ' + homeName, extra: league, order: i * 2 + 1 });
      }
    } else {
      // RATE 1.5+: the team whose rate (listRate) is 1.5 or more, 💥 when its Neo rate is 2 or more.
      const lr = listRate(hsH, hcH, asH, acH);
      if (lr !== null && lr.ge15 && lr.side !== 'Tie') {
        const isHome = lr.side === 'Home';
        rateItems.push({
          team: isHome ? homeName : awayName,
          rate: lr.rate,
          boom: isHome ? bm.home : bm.away,
          line: isHome ? 'Home vs ' + awayName : 'Away at ' + homeName,
          extra: league,
          order: i,
        });
      }
      if (isDraw(hsH, hcH, asH, acH)) {
        const info = drawInfo(hsH, hcH, asH, acH);
        draws.push({
          label: r.name,
          home: hp,
          away: ap,
          diff: Math.abs(hp - ap),
          tick: info.tick,
          tag: info.tag,
          extra: league,
          order: i,
        });
      }
      if (ggOverQualifies(hsH, hcH, asH, acH)) {
        const np = newScoreParts(hs, hc, as, ac);
        ggItems.push({
          label: r.name,
          home: np.home,
          away: np.away,
          sum: np.home + np.away,
          extra: league,
          order: i,
        });
      }
      // TEAM OVER 1.5: a team whose Neo is 2 or more (800 or more in 1/400, exact).
      const neo = neoParts400(hsH, hcH, asH, acH);
      if (neo.home >= 800) {
        teamOvers.push({ team: homeName, neo: neo.home / 400, line: 'Home vs ' + awayName, extra: league, order: i * 2 });
      }
      if (neo.away >= 800) {
        teamOvers.push({ team: awayName, neo: neo.away / 400, line: 'Away at ' + homeName, extra: league, order: i * 2 + 1 });
      }
    }
    const fH = fHundredths(hs, hc, as, ac);
    const finalHome = finalSide(hsH, acH);
    const finalAway = finalSide(asH, hcH);
    overs.push({
      name: r.name,
      tHundredths: hsH + asH,
      concedeH: hcH + acH,
      hcH,
      acH,
      score: overScore(hs, hc, as, ac),
      score2: overScore2(hs, hc, as, ac),
      fH,
      p: pValue(fH / 100, newScore(hs, hc, as, ac)),
      fh: finalHome,
      fa: finalAway,
      target: overTarget(finalHome + finalAway, hsH, hcH, asH, acH),
      nValue: nOf(hs, hc, as, ac),
      tsH2: tsquare10000(hsH, hcH, asH, acH),
      rec: recC(hsH, hcH, asH, acH),
      goal: goalPick(hsH, hcH, asH, acH),
      extra: league,
      order: i,
    });
  });

  const footerParts: string[] = [];
  if (unreadable.length > 0) footerParts.push('Could not read: ' + unreadable.join(', '));
  footerParts.push('Rule-based order from the formula. No accuracy is promised.');
  const label = basketball ? 'basketball pasted matches' : 'pasted matches';
  if (valid === 0) {
    const head = basketball ? 'BASKETBALL RANKING - pasted matches' : 'RANKING - pasted matches';
    return [head + '\n\nNo stored match could be read.\n\n' + footerParts.join('\n\n')];
  }
  const footer = footerParts.join('\n\n');
  if (basketball) {
    return rxMessages(label, rxItems, footer).concat(overBasketballMessages('pasted matches', overs));
  }
  return rateMessages(label, rateItems, footer)
    .concat(drawMessages(label, draws))
    .concat(ggMessages(label, ggItems))
    .concat(teamOverMessages(label, teamOvers))
    .concat(overMessages(label, overs));
}

export function rankPasted(rows: PastedRow[]): string[] {
  const football = rows.filter((r) => !isBasketball(r.league));
  const basket = rows.filter((r) => isBasketball(r.league));
  let out: string[] = [];
  if (football.length > 0 || basket.length === 0) {
    out = out.concat(rankPastedGroup(football, false));
  }
  if (basket.length > 0) {
    out = out.concat(rankPastedGroup(basket, true));
  }
  return out;
}
