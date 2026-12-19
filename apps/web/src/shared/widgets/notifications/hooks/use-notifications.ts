import { NOTIFICATION_PAGE_SIZE } from "@repo/api/constants";
import type { NotificationListResponse } from "@repo/api/types";
import {
	hashKey,
	type InfiniteData,
	type QueryClient,
	useInfiniteQuery,
	useMutation,
	useQueryClient,
} from "@tanstack/react-query";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "@/shared/components";
import { controlledAsync } from "@/shared/helpers/controlled-fetch";
import { loadNextPage } from "@/shared/helpers/load-next-page";
import { orpcClient } from "@/shared/lib/orpc/orpc-client";
import type { NotificationSseEvent } from "@/shared/lib/sse";
import {
	subscribeSseConnectionOpen,
	subscribeSseNotifications,
} from "@/shared/lib/sse";
import { queryKeys } from "@/shared/lib/tanstack/query-key-factory";
import {
	applyNotificationPages,
	mergeNotificationPages,
} from "../helpers/apply-notification-event";

const notificationsKey = queryKeys.notifications();
const notificationsQueryHash = hashKey(notificationsKey);

type NotificationPages = InfiniteData<NotificationListResponse>;

const notificationQueryState = (queryClient: QueryClient) =>
	queryClient.getQueryState<NotificationPages>(notificationsKey);

const updateNotifications = (
	queryClient: QueryClient,
	updater: (data: NotificationPages) => NotificationPages,
) => {
	queryClient.setQueryData<NotificationPages>(notificationsKey, (current) => {
		if (!current) {
			return current;
		}

		return updater(current);
	});
};

export const useNotifications = () => {
	const { t } = useTranslation();
	const queryClient = useQueryClient();
	const pendingEvents = useRef<NotificationSseEvent[]>([]);

	const query = useInfiniteQuery({
		queryKey: notificationsKey,
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) =>
			controlledAsync(() =>
				orpcClient.notifications.list({
					limit: NOTIFICATION_PAGE_SIZE,
					...(pageParam ? { cursor: pageParam } : {}),
				}),
			),
		getNextPageParam: (lastPage) => lastPage.pagination.next,
		staleTime: Infinity,
		retry: 1,
		refetchOnReconnect: false,
	});

	useEffect(() => {
		const unsubscribeNotifications = subscribeSseNotifications((event) => {
			const state = notificationQueryState(queryClient);
			if (state?.status === "error") {
				return;
			}

			if (state?.fetchStatus === "fetching") {
				pendingEvents.current.push(event);
				return;
			}

			updateNotifications(queryClient, (data) =>
				applyNotificationPages(data, event),
			);
		});

		const unsubscribeOpen = subscribeSseConnectionOpen(() => {
			const state = notificationQueryState(queryClient);
			if (state?.status === "error") {
				return;
			}

			void queryClient.refetchQueries({ queryKey: notificationsKey });
		});

		const unsubscribeCache = queryClient.getQueryCache().subscribe((event) => {
			if (
				event.type !== "updated" ||
				event.action.type !== "success" ||
				event.action.manual
			) {
				return;
			}

			if (event.query.queryHash !== notificationsQueryHash) {
				return;
			}

			const pending = pendingEvents.current.splice(0);
			if (pending.length === 0) {
				return;
			}

			updateNotifications(queryClient, (data) =>
				mergeNotificationPages(data, pending),
			);
		});

		return () => {
			unsubscribeNotifications();
			unsubscribeOpen();
			unsubscribeCache();
		};
	}, [queryClient]);

	const markRead = useMutation({
		mutationFn: (id: string) =>
			controlledAsync(() => orpcClient.notifications.markRead({ id })),
		onSuccess: (response) => {
			updateNotifications(queryClient, (data) =>
				applyNotificationPages(data, {
					type: "notification-read",
					id: response.data.id,
					occurredAt: response.data.readAt,
					notificationId: response.data.id,
					readAt: response.data.readAt,
					hasUnread: response.data.hasUnread,
				}),
			);
		},
		onError: () => {
			toast.error(t("toast.error.notification-marked-read", { ns: "common" }));
		},
	});

	const markAllRead = useMutation({
		mutationFn: () =>
			controlledAsync(() => orpcClient.notifications.markAllRead()),
		onSuccess: (response) => {
			const { readAt, ids, hasUnread } = response.data;
			updateNotifications(queryClient, (data) => {
				if (!readAt) {
					return {
						...data,
						pages: data.pages.map((page, index) =>
							index === 0 ? { ...page, hasUnread } : page,
						),
					};
				}

				return applyNotificationPages(data, {
					type: "notifications-read",
					id: ids[0] ?? readAt,
					occurredAt: readAt,
					readAt,
					ids,
					hasUnread,
				});
			});

			toast.success(t("toast.success.notifications-updated", { ns: "common" }));
		},
		onError: () => {
			toast.error(t("toast.error.notifications-marked-read", { ns: "common" }));
		},
	});

	const fetchNextPage = query.fetchNextPage;
	const onLoadMore = useCallback(
		() =>
			loadNextPage(fetchNextPage, () => {
				toast.error(t("error.title", { ns: "notifications" }));
			}),
		[fetchNextPage, t],
	);

	const items = query.data?.pages.flatMap((page) => page.data) ?? [];

	return {
		items,
		isLoading: query.isPending,
		isError: query.isError && query.data === undefined,
		isSuccess: query.isSuccess,
		hasUnread: query.data?.pages[0]?.hasUnread ?? false,
		hasNextPage: query.hasNextPage,
		isFetchingNextPage: query.isFetchingNextPage,
		onLoadMore,
		markRead: markRead.mutate,
		markAllRead: markAllRead.mutate,
		isMarkingAll: markAllRead.isPending,
	};
};
