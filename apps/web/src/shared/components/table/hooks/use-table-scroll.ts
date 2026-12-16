import { useCallback, useEffect, useRef } from "react";

export type TableScroll = {
	visibleRowCount: number;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore: () => void;
};

export const useTableScroll = (scroll: TableScroll | undefined) => {
	const loadMoreArmedRef = useRef(true);
	const hasNextPage = scroll?.hasNextPage ?? false;
	const isFetchingNextPage = scroll?.isFetchingNextPage ?? false;
	const onLoadMore = scroll?.onLoadMore;

	useEffect(() => {
		if (!hasNextPage) {
			loadMoreArmedRef.current = true;
		}
	}, [hasNextPage]);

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
						loadMoreArmedRef.current = true;
						return;
					}

					if (!loadMoreArmedRef.current) {
						return;
					}

					loadMoreArmedRef.current = false;
					onLoadMore();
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
