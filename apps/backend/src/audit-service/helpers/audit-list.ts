import { ORPCError } from "@orpc/nest";
import { decodeCursor, encodeCursor } from "@repo/api/helpers";
import { auditSchema } from "@repo/api/schemas";
import type { Cursor } from "@repo/api/types";
import { type AnyColumn, lt } from "drizzle-orm";

const INVALID_CURSOR = "Invalid cursor";

export const belongsTo = (
	actions: readonly string[],
	group: readonly string[],
) => actions.every((event) => group.includes(event));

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

export const toAuditPage = (
	rows: { id: string; createdAt: Date }[],
	limit: number,
) => {
	const hasNextPage = rows.length > limit;
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	const next = hasNextPage && last ? encodeCursor({ id: last.id }) : undefined;

	return {
		data: page.flatMap((row) => {
			const parsed = auditSchema.safeParse({
				...row,
				createdAt: row.createdAt.toISOString(),
			});
			return parsed.success ? [parsed.data] : [];
		}),
		pagination: next ? { next } : {},
	};
};
