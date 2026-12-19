import { NOTIFICATION_PAGE_SIZE } from "@repo/api/constants";
import type { Notification } from "@repo/api/types";
import { delay, HttpResponse, http } from "msw";
import {
	MOCK_CURSOR_NOTIFICATIONS,
	MOCK_NOTIFICATIONS,
} from "../mocks/notifications";

const ROUTE = "*/notifications";

const firstNotification = MOCK_NOTIFICATIONS[0];
const nextNotification = MOCK_NOTIFICATIONS[2];

if (!firstNotification || !nextNotification) {
	throw new Error("Expected notification fixtures");
}

const notificationPage = (
	data: Notification[],
	next?: string,
	hasUnread = data.some((notification) => notification.readAt === null),
) =>
	HttpResponse.json({
		data,
		pagination: next ? { next } : {},
		hasUnread,
	});

const cursorHasUnread = MOCK_CURSOR_NOTIFICATIONS.some(
	(notification) => notification.readAt === null,
);

const cursorNotificationsPage = async (
	request: Request,
	nextPageDelay: number | "infinite",
) => {
	const cursor = new URL(request.url).searchParams.get("cursor");
	const cursorIndex = cursor
		? MOCK_CURSOR_NOTIFICATIONS.findIndex(
				(notification) => notification.id === cursor,
			)
		: -1;
	const start =
		cursor === null
			? 0
			: cursorIndex === -1
				? MOCK_CURSOR_NOTIFICATIONS.length
				: cursorIndex + 1;
	const page = MOCK_CURSOR_NOTIFICATIONS.slice(
		start,
		start + NOTIFICATION_PAGE_SIZE,
	);
	const hasNextPage =
		start + NOTIFICATION_PAGE_SIZE < MOCK_CURSOR_NOTIFICATIONS.length;
	const next = hasNextPage ? page.at(-1)?.id : undefined;

	if (cursor) {
		await delay(nextPageDelay);
	}

	return notificationPage(page, next, cursorHasUnread);
};

const getNotificationsHandler = () => notificationPage([firstNotification]);

const getEmptyNotificationsHandler = () => notificationPage([]);

const getErrorNotificationsHandler = () => {
	return HttpResponse.json({ message: "Server error" }, { status: 500 });
};

const getLoadingNotificationsHandler = async () => {
	await delay("infinite");
	return notificationPage([]);
};

const getNextNotificationsPage = ({ request }: { request: Request }) => {
	const cursor = new URL(request.url).searchParams.get("cursor");

	if (cursor) {
		return notificationPage([nextNotification]);
	}

	return notificationPage([firstNotification], firstNotification.id);
};

const getNextNotificationsPageError = ({ request }: { request: Request }) => {
	const cursor = new URL(request.url).searchParams.get("cursor");

	if (cursor) {
		return HttpResponse.json({ message: "Server error" }, { status: 500 });
	}

	return notificationPage([firstNotification], firstNotification.id);
};

export const notificationHandlers = [http.get(ROUTE, getNotificationsHandler)];

export const getNotificationsEmptyHandler = http.get(
	ROUTE,
	getEmptyNotificationsHandler,
);

export const getNotificationsErrorHandler = http.get(
	ROUTE,
	getErrorNotificationsHandler,
);

export const getNotificationsLoadingHandler = http.get(
	ROUTE,
	getLoadingNotificationsHandler,
);

export const getNotificationsNextPageHandler = http.get(
	ROUTE,
	getNextNotificationsPage,
);

export const getNotificationsNextPageErrorHandler = http.get(
	ROUTE,
	getNextNotificationsPageError,
);

export const getNotificationsCursorHandler = http.get(ROUTE, ({ request }) =>
	cursorNotificationsPage(request, 700),
);

export const getNotificationsCursorLoadingNextHandler = http.get(
	ROUTE,
	({ request }) => cursorNotificationsPage(request, "infinite"),
);
