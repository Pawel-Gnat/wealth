import { cursorSchema } from "../schemas/common.schema";
import type { Cursor } from "../types/common.types";

export const encodeCursor = (cursor: Cursor) => cursorSchema.parse(cursor).id;

export const decodeCursor = (id: string): Cursor => cursorSchema.parse({ id });
