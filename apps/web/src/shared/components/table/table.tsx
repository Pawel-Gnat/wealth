import { DEFAULT_PAGE_SIZE } from "@repo/api/constants";
import {
	type ColumnDef,
	createPaginatedRowModel,
	type PaginationState,
	type ReactTable,
	type RowData,
	rowPaginationFeature,
	tableFeatures,
	type Updater,
	useTable,
} from "@tanstack/react-table";
import { cn } from "cn";
import type { CSSProperties } from "react";
import { TableBody, Table as TableUI } from "@/shared/lib/ui/table";
import type { IconName } from "../icons";
import { type TableScroll, useTableScroll } from "./hooks/use-table-scroll";
import { Pagination } from "./pagination";
import { DataTableEmpty } from "./table-empty";
import { DataTableHeader } from "./table-header";
import { DataTableRows } from "./table-rows";
import { DataTableSkeletonBody } from "./table-skeleton-body";

export const dataTableFeatures = tableFeatures({
	columnMeta: {} as { className?: string },
	rowPaginationFeature,
	paginatedRowModel: createPaginatedRowModel(),
});

export type DataTableFeatures = typeof dataTableFeatures;

declare module "@tanstack/react-table" {
	interface ColumnMeta<TFeatures, TData, TValue> {
		className?: string;
	}
}

const resolveUpdater = (
	updater: Updater<PaginationState>,
	current: PaginationState,
) => (typeof updater === "function" ? updater(current) : updater);

type DataTableProps<TData extends RowData> = {
	columns: ColumnDef<DataTableFeatures, TData>[];
	data: TData[];
	isLoading: boolean;
	noResultsTitle: string;
	noResultsDescription: string;
	noResultsIcon: IconName;
	page?: number;
	pageSize?: number;
	pageCount?: number;
	onPaginationChange?: (pagination: { page: number; pageSize: number }) => void;
	scroll?: TableScroll;
};

export const Table = <TData extends RowData>({
	columns,
	data,
	isLoading,
	noResultsTitle,
	noResultsDescription,
	noResultsIcon,
	page = 1,
	pageSize = DEFAULT_PAGE_SIZE,
	pageCount,
	onPaginationChange,
	scroll,
}: DataTableProps<TData>) => {
	const onSentinelRef = useTableScroll(scroll);
	const pageIndex = Math.max(0, page - 1);
	const serverPaged =
		onPaginationChange !== undefined && pageCount !== undefined;
	const scrolled = scroll !== undefined;
	const pagination: PaginationState = {
		pageIndex,
		pageSize,
	};

	const table = useTable({
		features: dataTableFeatures,
		data,
		columns,
		...(serverPaged
			? {
					manualPagination: true,
					pageCount,
					autoResetPageIndex: false,
					state: { pagination },
					onPaginationChange: (updater: Updater<PaginationState>) => {
						const next = resolveUpdater(updater, pagination);

						if (next.pageIndex === pageIndex && next.pageSize === pageSize) {
							return;
						}

						onPaginationChange({
							page: next.pageIndex + 1,
							pageSize: next.pageSize,
						});
					},
				}
			: scrolled
				? { manualPagination: true }
				: {}),
	});

	return (
		<div className="flex flex-col gap-4">
			<div
				className={cn(
					"overflow-hidden rounded-md border",
					scrolled &&
						"**:data-[slot=table-container]:max-h-(--table-scroll-height) **:data-[slot=table-container]:overflow-auto",
				)}
				style={
					scroll
						? ({
								"--table-scroll-height": `calc(3rem + ${scroll.visibleRowCount} * 2.75rem - 1px)`,
							} as CSSProperties)
						: undefined
				}
			>
				<TableUI>
					<DataTableHeader
						table={table}
						{...(scrolled ? { className: "sticky top-0 z-10" } : {})}
					/>
					<TableBody>
						{isLoading ? (
							<DataTableSkeletonBody
								table={table}
								{...(scroll ? { rowCount: scroll.visibleRowCount } : {})}
							/>
						) : table.getRowModel().rows.length ? (
							<>
								<DataTableRows table={table} />
								{scroll?.isFetchingNextPage ? (
									<DataTableSkeletonBody
										table={table}
										rowCount={1}
										rowKeyPrefix="next-skeleton-row"
									/>
								) : null}
								{scroll?.hasNextPage ? (
									<tr ref={onSentinelRef} aria-hidden>
										<td colSpan={columns.length} className="h-px p-0" />
									</tr>
								) : null}
							</>
						) : (
							<DataTableEmpty
								colSpan={columns.length}
								title={noResultsTitle}
								description={noResultsDescription}
								icon={noResultsIcon}
							/>
						)}
					</TableBody>
				</TableUI>
			</div>
			{!isLoading && !scrolled && data.length > 0 && (
				<Pagination table={table} />
			)}
		</div>
	);
};

export type DataTableInstance<TData extends RowData> = ReactTable<
	DataTableFeatures,
	TData
>;
