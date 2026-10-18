import { getRepository } from "@/lib/data";
import { calibrationPairs, fitCalibration, type Calibration } from "@/lib/scoring/calibration";
import type { Post } from "@/lib/types";

/**
 * The workspace's predictor calibration, fitted from its publications (stored prediction) and the
 * posts their insights became. Pass `posts` when the caller already loaded them. Returns an unapplied
 * calibration (identity) until there are enough results; never throws for lack of data.
 */
export async function calibrationFor(workspaceId: string, posts?: Post[], now = new Date()): Promise<Calibration> {
  const repo = await getRepository();
  const [publications, workspacePosts] = await Promise.all([repo.listPublications(workspaceId, { limit: 500 }), posts ?? repo.listPosts(workspaceId)]);
  return fitCalibration(calibrationPairs(publications, workspacePosts, now), now);
}
