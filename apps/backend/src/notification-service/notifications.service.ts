import { Inject, Injectable, Logger } from "@nestjs/common";
import { ORPCError } from "@orpc/nest";
import { NOTIFICATION_PAGE_SIZE } from "@repo/api/constants";
import { toCursorPage } from "@repo/api/helpers";
import { NOTIFICATION_NOT_FOUND } from "@repo/api/schemas";
import type {
	NotificationCreatedEvent,
	NotificationListParams,
	NotificationReadEvent,
	NotificationsReadEvent,
} from "@repo/api/types";
import { and, desc, eq, isNull } from "drizzle-orm";
import { ulid } from "ulid";
import { DBS } from "../database-service/constants";
import { olderThan, readCursor } from "../database-service/helpers/cursor-page";
import { notificationsTable } from "../database-service/tables/index";
import type {
	Database,
	DatabaseTransaction,
	NotificationRow,
} from "../database-service/types/types";
import { SsePublisher } from "../sse-service/sse-publisher.service";
import { parseNotification } from "./helpers/parse-notification";
import { toIso } from "./helpers/to-iso";

export type NewNotification = Pick<
	NotificationRow,
	"userId" | "event" | "metadata"
>;

@Injectable()
export class NotificationsService {
	private readonly logger = new Logger(NotificationsService.name);

	constructor(
		@Inject(DBS.APP) private readonly db: Database,
		private readonly ssePublisher: SsePublisher,
	) {}

	async create(tx: DatabaseTransaction, entries: NewNotification[]) {
		if (entries.length === 0) {
			return [];
		}

		return tx.insert(notificationsTable).values(entries).returning();
	}

	async publish(rows: NotificationRow[]) {
		for (const row of rows) {
			const notification = parseNotification(row);
			if (!notification) {
				continue;
			}

			const event: NotificationCreatedEvent = {
				type: "notification-created",
				id: ulid(),
				occurredAt: new Date().toISOString(),
				notification,
			};

			await this.publishBestEffort(row.userId, event);
		}
	}

	async list(userId: string, params: Partial<NotificationListParams> = {}) {
		const cursor = readCursor(params.cursor);
		const limit = params.limit ?? NOTIFICATION_PAGE_SIZE;

		const [rows, hasUnread] = await Promise.all([
			this.db
				.select()
				.from(notificationsTable)
				.where(
					and(
						eq(notificationsTable.userId, userId),
						cursor ? olderThan(notificationsTable.id, cursor) : undefined,
					),
				)
				.orderBy(desc(notificationsTable.id))
				.limit(limit + 1),
			this.hasUnread(userId),
		]);
		const { page, pagination } = toCursorPage(rows, limit);

		return {
			data: page.flatMap((row) => {
				const notification = parseNotification(row);
				return notification ? [notification] : [];
			}),
			pagination,
			hasUnread,
		};
	}

	async markRead(userId: string, id: string) {
		const existing = await this.findOwn(userId, id);
		if (existing.readAt) {
			return this.readResult(userId, id, toIso(existing.readAt));
		}

		const readAt = new Date();
		const [updated] = await this.db
			.update(notificationsTable)
			.set({ readAt })
			.where(
				and(
					eq(notificationsTable.id, id),
					eq(notificationsTable.userId, userId),
					isNull(notificationsTable.readAt),
				),
			)
			.returning({ id: notificationsTable.id });

		if (!updated) {
			const current = await this.findOwn(userId, id);
			return this.readResult(userId, id, toIso(current.readAt ?? readAt));
		}

		const readAtIso = toIso(readAt);
		const hasUnread = await this.hasUnread(userId);
		const event: NotificationReadEvent = {
			type: "notification-read",
			id: ulid(),
			occurredAt: new Date().toISOString(),
			notificationId: id,
			readAt: readAtIso,
			hasUnread,
		};

		await this.publishBestEffort(userId, event);

		return { data: { id, readAt: readAtIso, hasUnread } };
	}

	async markAllRead(userId: string) {
		const readAt = new Date();
		const updated = await this.db
			.update(notificationsTable)
			.set({ readAt })
			.where(
				and(
					eq(notificationsTable.userId, userId),
					isNull(notificationsTable.readAt),
				),
			)
			.returning({ id: notificationsTable.id });

		if (updated.length === 0) {
			return { data: { readAt: null, ids: [], hasUnread: false } };
		}

		const readAtIso = toIso(readAt);
		const ids = updated.map((row) => row.id);
		const hasUnread = await this.hasUnread(userId);
		const event: NotificationsReadEvent = {
			type: "notifications-read",
			id: ulid(),
			occurredAt: new Date().toISOString(),
			readAt: readAtIso,
			ids,
			hasUnread,
		};

		await this.publishBestEffort(userId, event);

		return { data: { readAt: readAtIso, ids, hasUnread } };
	}

	private async hasUnread(userId: string) {
		const [row] = await this.db
			.select({ id: notificationsTable.id })
			.from(notificationsTable)
			.where(
				and(
					eq(notificationsTable.userId, userId),
					isNull(notificationsTable.readAt),
				),
			)
			.limit(1);

		return row !== undefined;
	}

	private async readResult(userId: string, id: string, readAt: string) {
		return {
			data: {
				id,
				readAt,
				hasUnread: await this.hasUnread(userId),
			},
		};
	}

	private async findOwn(userId: string, id: string) {
		const [row] = await this.db
			.select()
			.from(notificationsTable)
			.where(
				and(
					eq(notificationsTable.id, id),
					eq(notificationsTable.userId, userId),
				),
			);

		if (!row) {
			throw new ORPCError("NOT_FOUND", { message: NOTIFICATION_NOT_FOUND });
		}

		return row;
	}

	private async publishBestEffort(
		userId: string,
		event:
			| NotificationCreatedEvent
			| NotificationReadEvent
			| NotificationsReadEvent,
	) {
		try {
			await this.ssePublisher.publish(userId, event);
		} catch (error) {
			this.logger.warn(
				`Failed to publish ${event.type} for ${userId}: ${error instanceof Error ? error.message : "unknown error"}`,
			);
		}
	}
}
