import type { Audit, User } from "@repo/api/types";
import type { ColumnDef } from "@tanstack/react-table";
import type { TFunction } from "i18next";
import type { DataTableFeatures } from "@/shared/components";
import { Text } from "@/shared/components";
import { formatAuditDateTime } from "../helpers/format-audit-date-time";
import { formatAuditDetails } from "../helpers/format-audit-details";
import { AuditActor } from "../ui/audit-actor";

type AuditColumnsProps = {
	t: TFunction;
	language: string;
	users: User[];
};

export const auditColumns = ({
	t,
	language,
	users,
}: AuditColumnsProps): ColumnDef<DataTableFeatures, Audit>[] => [
	{
		accessorKey: "createdAt",
		meta: { className: "w-0 min-w-max whitespace-nowrap" },
		header: () => (
			<Text size="sm" weight="medium">
				{t("common.date", { ns: "common" })}
			</Text>
		),
		cell: ({ row }) => (
			<Text size="sm" className="whitespace-nowrap">
				{formatAuditDateTime(row.original.createdAt, language)}
			</Text>
		),
	},
	{
		accessorKey: "actorId",
		meta: { className: "w-0 min-w-max whitespace-nowrap" },
		header: () => (
			<Text size="sm" weight="medium">
				{t("actor", { ns: "audits" })}
			</Text>
		),
		cell: ({ row }) => (
			<AuditActor actorId={row.original.actorId} users={users} />
		),
	},
	{
		accessorKey: "metadata",
		meta: { className: "w-full whitespace-normal" },
		header: () => (
			<Text size="sm" weight="medium">
				{t("details", { ns: "audits" })}
			</Text>
		),
		cell: ({ row }) => (
			<Text size="sm" className="whitespace-normal">
				{formatAuditDetails(row.original, language, users, t)}
			</Text>
		),
	},
];
