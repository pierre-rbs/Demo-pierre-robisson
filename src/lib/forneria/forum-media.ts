import "server-only";
/**
 * Forneria — images des messages du forum. Même pipeline que le blog (WebP,
 * 1600 px au plus), rangées sous platform/forum/<membre>/ dans le bucket
 * public. Elles n'entrent que par /api/forum/upload (service role) : les
 * policies Storage ne donnent plus d'écriture aux comptes sans pizzeria.
 */
import { storeBlogImageBytes, type RehostResult } from "./blog-media";

export const FORUM_IMAGE_FOLDER = "platform/forum";

export function storeForumImage(buffer: Buffer, mime: string, ext: string, memberId: string): Promise<RehostResult> {
  return storeBlogImageBytes(buffer, mime, ext, `${FORUM_IMAGE_FOLDER}/${memberId}`);
}
