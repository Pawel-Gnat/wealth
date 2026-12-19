import { useCallback, useRef } from "react";

type UseInfiniteScrollOptions = {
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore?: () => void | Promise<void>;
	getRoot?: (node: HTMLElement) => Element | null;
};

export const useInfiniteScroll = ({
	hasNextPage,
	isFetchingNextPage,
	onLoadMore,
	getRoot,
}: UseInfiniteScrollOptions) => {
	const blockedAfterErrorRef = useRef(false);

	return useCallback(
		(node: HTMLElement | null) => {
			if (!node || !hasNextPage || isFetchingNextPage || !onLoadMore) {
				return;
			}

			const root = getRoot?.(node) ?? null;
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
		[getRoot, hasNextPage, isFetchingNextPage, onLoadMore],
	);
};
