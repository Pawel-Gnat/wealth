import { useInfiniteScroll } from "@/shared/hooks/use-infinite-scroll";

export type TableScroll = {
	visibleRowCount: number;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	onLoadMore: () => void | Promise<void>;
};

const tableScrollRoot = (node: HTMLElement) =>
	node.closest("[data-slot=table-container]");

export const useTableScroll = (scroll: TableScroll | undefined) =>
	useInfiniteScroll({
		hasNextPage: scroll?.hasNextPage ?? false,
		isFetchingNextPage: scroll?.isFetchingNextPage ?? false,
		...(scroll?.onLoadMore ? { onLoadMore: scroll.onLoadMore } : {}),
		getRoot: tableScrollRoot,
	});
