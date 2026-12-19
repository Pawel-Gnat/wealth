import { Inject, Injectable } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import { AUDIT_PAGE_SIZE } from "@repo/api/constants";
import { AUTH_AUDIT_EVENTS, RECORD_AUDIT_EVENTS } from "@repo/api/events";
import type { AuditsListParams, Cursor } from "@repo/api/types";
import { hasBudgetAccess } from "@repo/common/permissions";
import { and, desc, eq, inArray } from "drizzle-orm";
import { DBS } from "../database-service/constants";
import { olderThan, readCursor } from "../database-service/helpers/cursor-page";
import {
	budgetAuditsTable,
	userAuditsTable,
} from "../database-service/tables/index";
import type {
	Database,
	DatabaseTransaction,
} from "../database-service/types/types";
import { findBudgetAccess } from "../shared/budget/find-budget-access";
import { belongsTo, toAuditPage } from "./helpers/audit-list";
import type { BudgetAudit, NewAudit, UserAudit } from "./types/audits";

const BUDGET_NOT_FOUND = "Budget not found";

@Injectable()
export class AuditsService {
	constructor(@Inject(DBS.APP) private readonly db: Database) {}

	async createUserAudit(
		tx: DatabaseTransaction,
		entry: NewAudit<UserAudit> & { userId: string },
	) {
		await tx.insert(userAuditsTable).values(entry);
	}

	async createBudgetAudit(
		tx: DatabaseTransaction,
		entry: NewAudit<BudgetAudit> & { budgetId: string; actorUserId: string },
	) {
		await tx.insert(budgetAuditsTable).values(entry);
	}

	async createBudgetAudits(
		tx: DatabaseTransaction,
		entries: (NewAudit<BudgetAudit> & {
			budgetId: string;
			actorUserId: string;
		})[],
	) {
		if (entries.length === 0) {
			return;
		}

		await tx.insert(budgetAuditsTable).values(entries);
	}

	async list(userId: string, params: AuditsListParams) {
		const entityId = "entityId" in params ? params.entityId : undefined;
		const actions = [...params.actions];
		const cursor = readCursor(params.cursor);
		const limit = params.limit ?? AUDIT_PAGE_SIZE;

		if (belongsTo(actions, AUTH_AUDIT_EVENTS)) {
			return this.listUserAudits(userId, actions, limit, cursor);
		}

		if (belongsTo(actions, RECORD_AUDIT_EVENTS)) {
			if ("budgetId" in params) {
				return this.listBudgetAudits(
					userId,
					params.budgetId,
					actions,
					limit,
					cursor,
					entityId,
				);
			}

			return this.listUserAudits(userId, actions, limit, cursor, entityId);
		}

		return this.listBudgetAudits(userId, entityId, actions, limit, cursor);
	}

	private async listUserAudits(
		userId: string,
		actions: string[],
		limit: number,
		cursor?: Cursor,
		entityId?: string,
	) {
		const rows = await this.db
			.select()
			.from(userAuditsTable)
			.where(
				and(
					eq(userAuditsTable.userId, userId),
					inArray(userAuditsTable.event, actions),
					entityId ? eq(userAuditsTable.entityId, entityId) : undefined,
					cursor ? olderThan(userAuditsTable.id, cursor) : undefined,
				),
			)
			.orderBy(desc(userAuditsTable.id))
			.limit(limit + 1);

		return toAuditPage(
			rows.map((row) => ({ ...row, actorId: row.userId })),
			limit,
		);
	}

	private async listBudgetAudits(
		userId: string,
		budgetId: string | undefined,
		actions: string[],
		limit: number,
		cursor?: Cursor,
		recordId?: string,
	) {
		if (!budgetId) {
			throw new ORPCError("NOT_FOUND", { message: BUDGET_NOT_FOUND });
		}

		const access = await findBudgetAccess(this.db, userId, budgetId);
		if (!access || !hasBudgetAccess(userId, access)) {
			throw new ORPCError("NOT_FOUND", { message: BUDGET_NOT_FOUND });
		}

		const rows = await this.db
			.select()
			.from(budgetAuditsTable)
			.where(
				and(
					eq(budgetAuditsTable.budgetId, budgetId),
					inArray(budgetAuditsTable.event, actions),
					recordId ? eq(budgetAuditsTable.entityId, recordId) : undefined,
					cursor ? olderThan(budgetAuditsTable.id, cursor) : undefined,
				),
			)
			.orderBy(desc(budgetAuditsTable.id))
			.limit(limit + 1);

		return toAuditPage(
			rows.map((row) => ({ ...row, actorId: row.actorUserId })),
			limit,
		);
	}
}
