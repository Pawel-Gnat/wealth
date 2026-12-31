import { flexRender, type RowData } from "@tanstack/react-table";
import { cn } from "cn";
import { TableHead, TableHeader, TableRow } from "@/shared/lib/ui/table";
import type { DataTableInstance } from "./table";

type DataTableHeaderProps<TData extends RowData> = {
	table: DataTableInstance<TData>;
	className?: string;
};

export const DataTableHeader = <TData extends RowData>({
	table,
	className,
}: DataTableHeaderProps<TData>) => {
	return (
		<TableHeader className={cn("bg-muted", className)}>
			{table.getHeaderGroups().map((headerGroup) => (
				<TableRow key={headerGroup.id}>
					{headerGroup.headers.map((header) => (
						<TableHead
							key={header.id}
							className={header.column.columnDef.meta?.className}
						>
							{header.isPlaceholder
								? null
								: flexRender(
										header.column.columnDef.header,
										header.getContext(),
									)}
						</TableHead>
					))}
				</TableRow>
			))}
		</TableHeader>
	);
};
