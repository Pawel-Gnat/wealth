import { toCursorPage } from "@repo/api/helpers";
import { auditSchema } from "@repo/api/schemas";

export const belongsTo = (
	actions: readonly string[],
	group: readonly string[],
) => actions.every((event) => group.includes(event));

export const toAuditPage = (
	rows: { id: string; createdAt: Date }[],
	limit: number,
) => {
	const { page, pagination } = toCursorPage(rows, limit);

	return {
		data: page.flatMap((row) => {
			const parsed = auditSchema.safeParse({
				...row,
				createdAt: row.createdAt.toISOString(),
			});
			return parsed.success ? [parsed.data] : [];
		}),
		pagination,
	};
};
