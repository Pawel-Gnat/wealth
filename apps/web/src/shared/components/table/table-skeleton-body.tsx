import type { RowData } from "@tanstack/react-table";
import { TableCell, TableRow } from "@/shared/lib/ui/table";
import { Skeleton } from "../skeleton";
import type { DataTableInstance } from "./table";

const SKELETON_ROW_COUNT = 10;

type DataTableSkeletonBodyProps<TData extends RowData> = {
	table: DataTableInstance<TData>;
	rowCount?: number;
	rowKeyPrefix?: string;
};

export const DataTableSkeletonBody = <TData extends RowData>({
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
			{table.getAllFlatColumns().map((column) => (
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
