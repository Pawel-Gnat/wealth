import type { z } from "zod";
import type {
	auditListResponseSchema,
	auditSchema,
	auditsFiltersSchema,
} from "../schemas/audit.schema";

export type Audit = z.infer<typeof auditSchema>;
export type AuditListResponse = z.infer<typeof auditListResponseSchema>;
export type AuditsParams = z.infer<typeof auditsFiltersSchema>;
export type AuditsListParams = AuditsParams & {
	cursor?: string | undefined;
	limit?: number | undefined;
};
