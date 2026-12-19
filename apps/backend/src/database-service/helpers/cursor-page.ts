import { ORPCError } from "@orpc/nest";
import { decodeCursor } from "@repo/api/helpers";
import type { Cursor } from "@repo/api/types";
import { type AnyColumn, lt } from "drizzle-orm";

const INVALID_CURSOR = "Invalid cursor";

export const readCursor = (cursor: string | undefined) => {
	if (!cursor) {
		return;
	}

	try {
		return decodeCursor(cursor);
	} catch {
		throw new ORPCError("BAD_REQUEST", { message: INVALID_CURSOR });
	}
};

export const olderThan = (id: AnyColumn, cursor: Cursor) => lt(id, cursor.id);
