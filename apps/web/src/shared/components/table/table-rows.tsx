import { flexRender, type RowData } from "@tanstack/react-table";
import { TableCell, TableRow } from "@/shared/lib/ui/table";
import type { DataTableInstance } from "./table";

type DataTableRowsProps<TData extends RowData> = {
	table: DataTableInstance<TData>;
};

export const DataTableRows = <TData extends RowData>({
	table,
}: DataTableRowsProps<TData>) => {
	return table.getRowModel().rows.map((row) => (
		<TableRow key={row.id}>
			{row.getAllCells().map((cell) => (
				<TableCell
					key={cell.id}
					className={cell.column.columnDef.meta?.className}
				>
					{flexRender(cell.column.columnDef.cell, cell.getContext())}
				</TableCell>
			))}
		</TableRow>
	));
};
