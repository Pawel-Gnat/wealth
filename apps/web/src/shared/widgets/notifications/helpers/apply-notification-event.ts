import type { Notification, NotificationListResponse } from "@repo/api/types";
import type { InfiniteData } from "@tanstack/react-query";
import type { NotificationSseEvent } from "@/shared/lib/sse";

export const applyNotificationEvent = (
	items: Notification[],
	event: NotificationSseEvent,
) => {
	if (event.type === "notification-created") {
		const rest = items.filter((item) => item.id !== event.notification.id);
		return [event.notification, ...rest];
	}

	if (event.type === "notification-read") {
		return items.map((item) =>
			item.id === event.notificationId
				? { ...item, readAt: event.readAt }
				: item,
		);
	}

	const ids = new Set(event.ids);
	return items.map((item) =>
		ids.has(item.id) ? { ...item, readAt: event.readAt } : item,
	);
};

export const mergeNotifications = (
	items: Notification[],
	events: NotificationSseEvent[],
) => events.reduce(applyNotificationEvent, items);

const withHasUnread = (
	page: NotificationListResponse,
	hasUnread: boolean,
): NotificationListResponse => ({
	...page,
	hasUnread,
});

export const applyNotificationPages = (
	data: InfiniteData<NotificationListResponse>,
	event: NotificationSseEvent,
): InfiniteData<NotificationListResponse> => {
	if (data.pages.length === 0) {
		return data;
	}

	if (event.type === "notification-created") {
		const pages = data.pages.map((page) => ({
			...page,
			data: page.data.filter((item) => item.id !== event.notification.id),
		}));
		const [first, ...rest] = pages;

		if (!first) {
			return data;
		}

		return {
			...data,
			pages: [
				withHasUnread(
					{
						...first,
						data: applyNotificationEvent(first.data, event),
					},
					true,
				),
				...rest,
			],
		};
	}

	return {
		...data,
		pages: data.pages.map((page, index) => {
			const next = {
				...page,
				data: applyNotificationEvent(page.data, event),
			};

			return index === 0 ? withHasUnread(next, event.hasUnread) : next;
		}),
	};
};

export const mergeNotificationPages = (
	data: InfiniteData<NotificationListResponse>,
	events: NotificationSseEvent[],
) => events.reduce(applyNotificationPages, data);
