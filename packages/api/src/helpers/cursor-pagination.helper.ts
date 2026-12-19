import { cursorSchema } from "../schemas/common.schema";
import type { Cursor } from "../types/common.types";

export const encodeCursor = (cursor: Cursor) => cursorSchema.parse(cursor).id;

export const decodeCursor = (id: string): Cursor => cursorSchema.parse({ id });

export const toCursorPage = <T extends { id: string }>(
	rows: T[],
	limit: number,
) => {
	const hasNextPage = rows.length > limit;
	const page = rows.slice(0, limit);
	const last = page.at(-1);
	const next = hasNextPage && last ? encodeCursor({ id: last.id }) : undefined;
	const pagination: { next?: string } = {};

	if (next) {
		pagination.next = next;
	}

	return { page, pagination };
};
