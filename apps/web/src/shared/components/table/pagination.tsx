import { PAGE_SIZES } from "@repo/api/constants";
import type { RowData } from "@tanstack/react-table";
import { useTranslation } from "react-i18next";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/lib/ui/select";
import { Button } from "../button";
import { Icon } from "../icons";
import { Text } from "../typography";
import type { DataTableInstance } from "./table";

type PaginationProps<TData extends RowData> = {
	table: DataTableInstance<TData>;
};

export const Pagination = <TData extends RowData>({
	table,
}: PaginationProps<TData>) => {
	const { t } = useTranslation();

	return (
		<div className="flex items-center justify-between flex-wrap gap-2">
			<div className="flex items-center gap-2">
				<Text size="xs">{t("pagination.rows-per-page", { ns: "common" })}</Text>
				<Select
					value={`${table.state.pagination.pageSize}`}
					onValueChange={(value) => {
						table.setPageSize(Number(value));
					}}
				>
					<SelectTrigger>
						<SelectValue placeholder={table.state.pagination.pageSize} />
					</SelectTrigger>
					<SelectContent side="top">
						{PAGE_SIZES.map((pageSize) => (
							<SelectItem key={pageSize} value={`${pageSize}`}>
								{pageSize}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
			<div className="flex items-center gap-2 flex-wrap">
				<Text size="xs">
					{t("pagination.page", { ns: "common" })}{" "}
					{table.state.pagination.pageIndex + 1}{" "}
					{t("pagination.of", { ns: "common" })} {table.getPageCount()}
				</Text>

				<div className="flex items-center gap-2">
					<Button
						variant="secondary"
						size="sm"
						onClick={() => table.previousPage()}
						disabled={!table.getCanPreviousPage()}
					>
						{t("pagination.previous", { ns: "common" })}
						<Icon name="arrowLeft" />
					</Button>
					<Button
						variant="secondary"
						size="sm"
						onClick={() => table.nextPage()}
						disabled={!table.getCanNextPage()}
					>
						{t("pagination.next", { ns: "common" })}
						<Icon name="arrowRight" />
					</Button>
				</div>
			</div>
		</div>
	);
};
