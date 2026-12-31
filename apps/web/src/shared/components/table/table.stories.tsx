import { AUDIT_PAGE_SIZE, DEFAULT_PAGE_SIZE } from "@repo/api/constants";
import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ColumnDef } from "@tanstack/react-table";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { type DataTableFeatures, Table } from "./table";

type Row = {
	item: string;
	amount: string;
};

const offsetRows: Row[] = Array.from({ length: 25 }, (_, index) => ({
	item: `Item ${index + 1}`,
	amount: (index + 1).toFixed(2),
}));

const cursorRows: Row[] = Array.from({ length: 12 }, (_, index) => ({
	item: `Entry ${index + 1}`,
	amount: (index + 1).toFixed(2),
}));

const useColumns = () => {
	const { t } = useTranslation();
	const columns: ColumnDef<DataTableFeatures, Row>[] = [
		{
			accessorKey: "item",
			header: t("common.item", { ns: "common" }),
		},
		{
			accessorKey: "amount",
			header: t("common.amount", { ns: "common" }),
		},
	];

	return columns;
};

const EmptyTable = () => {
	const { t } = useTranslation();
	const columns = useColumns();

	return (
		<Table
			columns={columns}
			data={[]}
			isLoading={false}
			noResultsIcon="money"
			noResultsTitle={t("list.empty.title", { ns: "records" })}
			noResultsDescription={t("list.empty.description", { ns: "records" })}
		/>
	);
};

const LoadingTable = () => {
	const { t } = useTranslation();
	const columns = useColumns();

	return (
		<Table
			columns={columns}
			data={[]}
			isLoading
			noResultsIcon="money"
			noResultsTitle={t("list.empty.title", { ns: "records" })}
			noResultsDescription={t("list.empty.description", { ns: "records" })}
		/>
	);
};

const OffsetTable = () => {
	const { t } = useTranslation();
	const columns = useColumns();
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
	const start = (page - 1) * pageSize;

	return (
		<Table
			columns={columns}
			data={offsetRows.slice(start, start + pageSize)}
			isLoading={false}
			noResultsIcon="money"
			noResultsTitle={t("list.empty.title", { ns: "records" })}
			noResultsDescription={t("list.empty.description", { ns: "records" })}
			page={page}
			pageSize={pageSize}
			pageCount={Math.ceil(offsetRows.length / pageSize)}
			onPaginationChange={({ page: nextPage, pageSize: nextPageSize }) => {
				setPage(nextPage);
				setPageSize(nextPageSize);
			}}
		/>
	);
};

const CursorTable = ({
	isFetchingNextPage = false,
}: {
	isFetchingNextPage?: boolean;
}) => {
	const { t } = useTranslation();
	const columns = useColumns();
	const [visibleCount, setVisibleCount] = useState(AUDIT_PAGE_SIZE);
	const [isFetching, setIsFetching] = useState(isFetchingNextPage);

	return (
		<Table
			columns={columns}
			data={cursorRows.slice(0, visibleCount)}
			isLoading={false}
			noResultsIcon="money"
			noResultsTitle={t("list.empty.title", { ns: "records" })}
			noResultsDescription={t("list.empty.description", { ns: "records" })}
			scroll={{
				visibleRowCount: AUDIT_PAGE_SIZE,
				hasNextPage: visibleCount < cursorRows.length,
				isFetchingNextPage: isFetching,
				onLoadMore: () => {
					setIsFetching(true);
					window.setTimeout(() => {
						setVisibleCount((current) =>
							Math.min(current + AUDIT_PAGE_SIZE, cursorRows.length),
						);
						setIsFetching(false);
					}, 700);
				},
			}}
		/>
	);
};

const meta = {
	title: "Shared/Table",
	component: Table,
} satisfies Meta<typeof Table>;

export default meta;

type Story = StoryObj;

export const Loading: Story = {
	render: () => <LoadingTable />,
};

export const Empty: Story = {
	render: () => <EmptyTable />,
};

export const Offset: Story = {
	render: () => <OffsetTable />,
};

export const Cursor: Story = {
	render: () => <CursorTable />,
};

export const CursorLoadingNext: Story = {
	name: "Cursor loading next",
	render: () => <CursorTable isFetchingNextPage />,
};
