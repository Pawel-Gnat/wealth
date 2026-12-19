import type { Notification } from "@repo/api/types";
import { describe, expect, it } from "vitest";
import type { NotificationSseEvent } from "@/shared/lib/sse";
import {
	applyNotificationEvent,
	applyNotificationPages,
	mergeNotifications,
} from "./apply-notification-event";

const notification = (
	id: string,
	createdAt: string,
	readAt: string | null = null,
): Notification =>
	({
		id,
		event: "budget.updated",
		metadata: { budgetId: "budget-1", budgetName: "House" },
		readAt,
		createdAt,
	}) as Notification;

describe("applyNotificationEvent", () => {
	it("keeps one row per id and puts the new notification first", () => {
		const older = notification("a", "2026-07-21T12:00:00.000Z");
		const created: NotificationSseEvent = {
			type: "notification-created",
			id: "event-1",
			occurredAt: "2026-07-21T12:05:00.000Z",
			notification: notification("b", "2026-07-21T12:05:00.000Z"),
		};
		const duplicate: NotificationSseEvent = {
			...created,
			id: "event-2",
			notification: notification("b", "2026-07-21T12:06:00.000Z"),
		};

		expect(
			mergeNotifications([older], [created, duplicate]).map((item) => item.id),
		).toEqual(["b", "a"]);
		expect(
			mergeNotifications([older], [created, duplicate])[0]?.createdAt,
		).toBe("2026-07-21T12:06:00.000Z");
	});

	it("marks one row and only the ids included in mark all", () => {
		const unread = notification("a", "2026-07-21T12:02:00.000Z");
		const alreadyRead = notification(
			"b",
			"2026-07-21T12:01:00.000Z",
			"2026-07-21T12:03:00.000Z",
		);
		const arrivedDuringMark = notification("c", "2026-07-21T12:06:00.000Z");
		const items = [unread, alreadyRead];
		const readOne = applyNotificationEvent(items, {
			type: "notification-read",
			id: "event-1",
			occurredAt: "2026-07-21T12:04:00.000Z",
			notificationId: "a",
			readAt: "2026-07-21T12:04:00.000Z",
			hasUnread: false,
		});
		const readAll = applyNotificationEvent(
			[
				notification("a", "2026-07-21T12:02:00.000Z"),
				alreadyRead,
				arrivedDuringMark,
			],
			{
				type: "notifications-read",
				id: "event-2",
				occurredAt: "2026-07-21T12:05:00.000Z",
				readAt: "2026-07-21T12:05:00.000Z",
				ids: ["a"],
				hasUnread: true,
			},
		);

		expect(readOne.find((item) => item.id === "a")?.readAt).toBe(
			"2026-07-21T12:04:00.000Z",
		);
		expect(readAll.find((item) => item.id === "b")?.readAt).toBe(
			"2026-07-21T12:03:00.000Z",
		);
		expect(readAll.find((item) => item.id === "a")?.readAt).toBe(
			"2026-07-21T12:05:00.000Z",
		);
		expect(readAll.find((item) => item.id === "c")?.readAt).toBeNull();
	});

	it("prepends a created notification on the first page and drops the duplicate", () => {
		const older = notification("a", "2026-07-21T12:00:00.000Z");
		const duplicate = notification("b", "2026-07-21T12:01:00.000Z");
		const created = notification("b", "2026-07-21T12:06:00.000Z");
		const pages = applyNotificationPages(
			{
				pages: [
					{
						data: [older],
						pagination: { next: "a" },
						hasUnread: false,
					},
					{
						data: [duplicate],
						pagination: {},
						hasUnread: false,
					},
				],
				pageParams: [undefined, "a"],
			},
			{
				type: "notification-created",
				id: "event-1",
				occurredAt: "2026-07-21T12:06:00.000Z",
				notification: created,
			},
		);

		expect(pages.pages[0]?.data.map((item) => item.id)).toEqual(["b", "a"]);
		expect(pages.pages[0]?.hasUnread).toBe(true);
		expect(pages.pages[0]?.pagination.next).toBe("a");
		expect(pages.pages[1]?.data).toEqual([]);
	});

	it("sets hasUnread from a read event on the first page only", () => {
		const pages = applyNotificationPages(
			{
				pages: [
					{
						data: [notification("a", "2026-07-21T12:02:00.000Z")],
						pagination: { next: "a" },
						hasUnread: true,
					},
					{
						data: [notification("c", "2026-07-21T12:00:00.000Z")],
						pagination: {},
						hasUnread: true,
					},
				],
				pageParams: [undefined, "a"],
			},
			{
				type: "notification-read",
				id: "event-1",
				occurredAt: "2026-07-21T12:04:00.000Z",
				notificationId: "a",
				readAt: "2026-07-21T12:04:00.000Z",
				hasUnread: true,
			},
		);

		expect(pages.pages[0]?.data[0]?.readAt).toBe("2026-07-21T12:04:00.000Z");
		expect(pages.pages[0]?.hasUnread).toBe(true);
		expect(pages.pages[1]?.hasUnread).toBe(true);
	});
});
