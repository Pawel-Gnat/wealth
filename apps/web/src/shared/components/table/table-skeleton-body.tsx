import type { Table } from "@tanstack/react-table";
import { TableCell, TableRow } from "@/shared/lib/ui/table";
import { Skeleton } from "../skeleton";

const SKELETON_ROW_COUNT = 10;

type DataTableSkeletonBodyProps<TData> = {
	table: Table<TData>;
	rowCount?: number;
	rowKeyPrefix?: string;
};

export const DataTableSkeletonBody = <TData,>({
	table,
	rowCount = SKELETON_ROW_COUNT,
	rowKeyPrefix = "skeleton-row",
}: DataTableSkeletonBodyProps<TData>) => {
	const rowKeys = Array.from(
		{ length: rowCount },
		(_, index) => `${rowKeyPrefix}-${index}`,
	);

	return rowKeys.map((rowKey) => (
		<TableRow key={rowKey}>
			{table.getVisibleFlatColumns().map((column) => (
				<TableCell
					key={`${rowKey}-${column.id}`}
					className={column.columnDef.meta?.className}
				>
					<Skeleton className="h-4 w-full max-w-48" />
				</TableCell>
			))}
		</TableRow>
	));
};
