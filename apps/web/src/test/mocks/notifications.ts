import { BUDGET_EVENTS, RECORD_EVENTS } from "@repo/api/events";
import type { Notification } from "@repo/api/types";
import { MOCK_BUDGET_ID } from "@/test/handlers/budgets";
import { MOCK_USER } from "./user";

const budget = {
	budgetId: MOCK_BUDGET_ID,
	budgetName: "Household",
};

export const MOCK_NOTIFICATIONS = [
	{
		id: "01JTZKQX2GT6PHGQER0M8FS6KD",
		event: BUDGET_EVENTS.memberInvited,
		metadata: budget,
		readAt: null,
		createdAt: "2026-10-29T07:14:00.000Z",
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS6KE",
		event: BUDGET_EVENTS.updated,
		metadata: budget,
		readAt: "2026-10-29T08:00:00.000Z",
		createdAt: "2026-10-29T07:20:00.000Z",
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS6KF",
		event: RECORD_EVENTS.expense.created,
		metadata: {
			...budget,
			recordId: MOCK_USER.id,
		},
		readAt: null,
		createdAt: "2026-10-29T07:30:00.000Z",
	},
] satisfies Notification[];

const record = {
	...budget,
	recordId: MOCK_USER.id,
};

const readAt = "2026-10-29T08:00:00.000Z";

const cursorCreatedAt = (index: number) =>
	new Date(Date.UTC(2026, 9, 29, 12, 0, 0) - index * 60_000).toISOString();

export const MOCK_CURSOR_NOTIFICATIONS: Notification[] = [
	{
		id: "01JTZKQX2GT6PHGQER0M8FS700",
		event: BUDGET_EVENTS.memberInvited,
		metadata: budget,
		readAt: null,
		createdAt: cursorCreatedAt(0),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS701",
		event: BUDGET_EVENTS.updated,
		metadata: budget,
		readAt,
		createdAt: cursorCreatedAt(1),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS702",
		event: RECORD_EVENTS.expense.created,
		metadata: record,
		readAt,
		createdAt: cursorCreatedAt(2),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS703",
		event: BUDGET_EVENTS.deleted,
		metadata: budget,
		readAt: null,
		createdAt: cursorCreatedAt(3),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS704",
		event: BUDGET_EVENTS.left,
		metadata: budget,
		readAt,
		createdAt: cursorCreatedAt(4),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS705",
		event: RECORD_EVENTS.income.created,
		metadata: record,
		readAt,
		createdAt: cursorCreatedAt(5),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS706",
		event: BUDGET_EVENTS.inviteRejected,
		metadata: budget,
		readAt: null,
		createdAt: cursorCreatedAt(6),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS707",
		event: BUDGET_EVENTS.inviteCancelled,
		metadata: budget,
		readAt,
		createdAt: cursorCreatedAt(7),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS708",
		event: RECORD_EVENTS.expense.updated,
		metadata: record,
		readAt,
		createdAt: cursorCreatedAt(8),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS709",
		event: BUDGET_EVENTS.updated,
		metadata: { ...budget, budgetName: "Summer house" },
		readAt: null,
		createdAt: cursorCreatedAt(9),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS70A",
		event: RECORD_EVENTS.income.deleted,
		metadata: budget,
		readAt,
		createdAt: cursorCreatedAt(10),
	},
	{
		id: "01JTZKQX2GT6PHGQER0M8FS70B",
		event: BUDGET_EVENTS.memberInvited,
		metadata: { ...budget, budgetName: "Trip" },
		readAt,
		createdAt: cursorCreatedAt(11),
	},
];
