import { z } from "zod";
import { MAX_PAGE_SIZE } from "../constants/pagination.constant";

export const pageSchema = z.coerce.number().int().positive();

export const cursorSchema = z.object({
	id: z.ulid(),
});

export const cursorPaginationFields = (defaultLimit: number) => ({
	cursor: cursorSchema.shape.id.optional(),
	limit: z.coerce
		.number()
		.int()
		.min(1)
		.max(MAX_PAGE_SIZE)
		.default(defaultLimit),
});

export function apiPayload<T extends z.ZodType>(zodSchema: T) {
	return z.object({
		data: zodSchema,
	});
}

export function apiCursorPaginatedPayload<T extends z.ZodType>(zodSchema: T) {
	return z.object({
		data: z.array(zodSchema),
		pagination: z.object({
			next: cursorSchema.shape.id.optional(),
		}),
	});
}

export function apiOffsetPaginatedPayload<T extends z.ZodType>(zodSchema: T) {
	return z.object({
		data: z.array(zodSchema),
		pagination: z.object({
			page: z.number().int().positive(),
			totalPages: z.number().int().nonnegative(),
			hasNextPage: z.boolean(),
			hasPreviousPage: z.boolean(),
		}),
	});
}
