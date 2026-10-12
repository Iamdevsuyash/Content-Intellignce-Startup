/**
 * Turns a published post's raw numbers into the same engagement rate and 0–100 performance score the
 * rest of the product uses (the demo data and the analytics pages), so real posts and seeded ones
 * are comparable: a blend of relative reach (40 %), engagement rate (40 %) and save rate (20 %).
 */
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits;

export interface PostCounts {
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
}

/** Interactions as a percentage of reach, 0–100. */
export function engagementRateOf(c: PostCounts): number {
  return round(clamp(((c.likes + c.comments + c.shares + c.saves) / Math.max(c.reach, 1)) * 100, 0, 100));
}

/** 0–100: higher is a better post for this account's size of audience. */
export function performanceScoreOf(c: PostCounts): number {
  const engagementRate = engagementRateOf(c);
  const reachScore = clamp((Math.log10(c.reach + 1) / Math.log10(60000)) * 100, 0, 100);
  const engScore = clamp((engagementRate / 9) * 100, 0, 100);
  const saveScore = clamp((c.saves / Math.max(c.reach, 1)) * 100 * 45, 0, 100);
  return Math.round(clamp(reachScore * 0.4 + engScore * 0.4 + saveScore * 0.2, 5, 99));
}
