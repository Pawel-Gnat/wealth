import { useCallback, useRef } from "react";

export type TableScroll = {
	visibleRowCount: number;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore: () => void | Promise<void>;
};

export const useTableScroll = (scroll: TableScroll | undefined) => {
	const blockedAfterErrorRef = useRef(false);
	const hasNextPage = scroll?.hasNextPage ?? false;
	const isFetchingNextPage = scroll?.isFetchingNextPage ?? false;
	const onLoadMore = scroll?.onLoadMore;

	return useCallback(
		(node: HTMLTableRowElement | null) => {
			if (!node || !hasNextPage || isFetchingNextPage || !onLoadMore) {
				return;
			}

			const root = node.closest("[data-slot=table-container]");
			const observer = new IntersectionObserver(
				(entries) => {
					const isVisible = entries.some((entry) => entry.isIntersecting);

					if (!isVisible) {
						blockedAfterErrorRef.current = false;
						return;
					}

					if (blockedAfterErrorRef.current) {
						return;
					}

					void Promise.resolve(onLoadMore()).catch(() => {
						blockedAfterErrorRef.current = true;
					});
				},
				{ root: root instanceof HTMLElement ? root : null },
			);

			observer.observe(node);

			return () => {
				observer.disconnect();
			};
		},
		[hasNextPage, isFetchingNextPage, onLoadMore],
	);
};
