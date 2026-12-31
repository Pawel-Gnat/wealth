import type { TestingModule } from "@nestjs/testing";
import { ORPCError } from "@orpc/nest";
import { DEFAULT_PAGE_SIZE } from "@repo/api/constants";
import { RECORD_EVENTS } from "@repo/api/events";
import {
	RECORD_CREATED_MESSAGE,
	RECORD_DELETED_MESSAGE,
	RECORD_UPDATED_MESSAGE,
} from "@repo/api/schemas";
import type { RecordType } from "@repo/api/types";
import { decodeDocumentDateFromStorage } from "@repo/common/helpers";
import { logger } from "@repo/observability/node";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { AuditsService } from "../audit-service/audits.service";
import { DBS } from "../database-service/constants";
import {
	budgetAuditsTable,
	budgetMemberTable,
	budgetTable,
	recordLineItemsTable,
	recordsTable,
	userAuditsTable,
} from "../database-service/tables/index";
import { NotificationsService } from "../notification-service/notifications.service";
import { SsePublisher } from "../sse-service/sse-publisher.service";
import { createTestApp } from "../test/helpers/modules";
import { seedBudget } from "../test/mocks/budgets";
import { createTestUser } from "../test/mocks/users";
import { UsersService } from "../users-service/users.service";
import { RECORD_NOT_FOUND, RecordsService } from "./records.service";

const documentMessages = {
	expense: {
		created: RECORD_CREATED_MESSAGE,
		updated: RECORD_UPDATED_MESSAGE,
		deleted: RECORD_DELETED_MESSAGE,
		notFound: RECORD_NOT_FOUND,
	},
	income: {
		created: RECORD_CREATED_MESSAGE,
		updated: RECORD_UPDATED_MESSAGE,
		deleted: RECORD_DELETED_MESSAGE,
		notFound: RECORD_NOT_FOUND,
	},
} as const;

const otherKind = (type: RecordType): RecordType =>
	type === "expense" ? "income" : "expense";

describe("Records service", () => {
	let moduleRef: TestingModule;
	let recordsService: RecordsService;
	let usersService: UsersService;
	let notificationsService: NotificationsService;
	const publish = vi.fn().mockResolvedValue(true);

	beforeAll(async () => {
		moduleRef = await createTestApp([
			RecordsService,
			AuditsService,
			NotificationsService,
			{ provide: SsePublisher, useValue: { publish } },
		]).compile();
		recordsService = moduleRef.get(RecordsService);
		usersService = moduleRef.get(UsersService);
		notificationsService = moduleRef.get(NotificationsService);
	});

	beforeEach(() => {
		publish.mockClear();
		publish.mockResolvedValue(true);
	});

	afterAll(async () => {
		await moduleRef.close();
	});

	it("returns the requested page of personal records", async () => {
		const db = moduleRef.get(DBS.APP);
		const user = await createTestUser(usersService, {
			passwordHash: "hashed-password",
			emailTag: "offset-page",
		});

		await db.insert(recordsTable).values(
			Array.from({ length: DEFAULT_PAGE_SIZE + 1 }, (_, index) => ({
				userId: user.id,
				type: "expense" as const,
				budgetId: null,
				totalAmount: String(index + 1),
				documentDate: "2024-01-01",
			})),
		);

		const second = await recordsService.listByUserId(
			user.id,
			"expense",
			undefined,
			2,
		);

		expect(second.data).toHaveLength(1);
		expect(second.pagination).toEqual({
			page: 2,
			totalPages: 2,
			hasNextPage: false,
			hasPreviousPage: true,
		});
	});

	it("lists personal records inside an inclusive document date range", async () => {
		const db = moduleRef.get(DBS.APP);
		const user = await createTestUser(usersService, {
			passwordHash: "hashed-password",
			emailTag: "date-range",
		});

		await db.insert(recordsTable).values([
			{
				userId: user.id,
				type: "expense",
				budgetId: null,
				totalAmount: "1",
				documentDate: "2024-01-01",
			},
			{
				userId: user.id,
				type: "expense",
				budgetId: null,
				totalAmount: "2",
				documentDate: "2024-01-15",
			},
			{
				userId: user.id,
				type: "expense",
				budgetId: null,
				totalAmount: "3",
				documentDate: "2024-01-31",
			},
			{
				userId: user.id,
				type: "expense",
				budgetId: null,
				totalAmount: "4",
				documentDate: "2024-02-01",
			},
		]);

		const listed = await recordsService.listByUserId(
			user.id,
			undefined,
			undefined,
			1,
			DEFAULT_PAGE_SIZE,
			"2024-01-15",
			"2024-01-31",
		);

		expect(listed.data.map((record) => record.totalAmount)).toEqual([3, 2]);
	});

	describe.each(["expense", "income"] as const)(
		"personal %s documents",
		(kind) => {
			const messages = documentMessages[kind];

			it("returns an empty list when the user has no documents of that kind", async () => {
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-empty`,
				});

				await expect(
					recordsService.listByUserId(user.id, kind),
				).resolves.toEqual({
					data: [],
					pagination: {
						page: 1,
						totalPages: 0,
						hasNextPage: false,
						hasPreviousPage: false,
					},
				});
			});

			it("lists only personal documents of that kind, newest date first", async () => {
				const db = moduleRef.get(DBS.APP);
				const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

				const userA = await createTestUser(usersService, {
					email: `docs-a-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});
				const userB = await createTestUser(usersService, {
					email: `docs-b-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const [budget] = await db
					.insert(budgetTable)
					.values({ title: "Group", ownerId: userA.id })
					.returning({ id: budgetTable.id });

				if (!budget) {
					throw new Error("Expected seeded budget");
				}

				await db.insert(recordsTable).values([
					{
						userId: userA.id,
						type: kind,
						budgetId: null,
						totalAmount: "100",
						documentDate: "2024-01-15",
					},
					{
						userId: userA.id,
						type: kind,
						budgetId: null,
						totalAmount: "50.50",
						documentDate: "2024-06-01",
					},
					{
						userId: userA.id,
						type: otherKind(kind),
						budgetId: null,
						totalAmount: "8",
						documentDate: "2024-12-01",
					},
					{
						userId: userA.id,
						type: kind,
						budgetId: budget.id,
						totalAmount: "77",
						documentDate: "2024-08-01",
					},
					{
						userId: userB.id,
						type: kind,
						budgetId: null,
						totalAmount: "9.99",
						documentDate: "2024-03-01",
					},
				]);

				const forA = await recordsService.listByUserId(userA.id, kind);

				expect(forA.pagination).toEqual({
					page: 1,
					totalPages: 1,
					hasNextPage: false,
					hasPreviousPage: false,
				});
				expect(forA.data).toHaveLength(2);
				expect(forA.data[0]).toMatchObject({
					type: kind,
					totalAmount: 50.5,
					date: decodeDocumentDateFromStorage("2024-06-01"),
				});
				expect(forA.data[1]).toMatchObject({
					totalAmount: 100,
					date: decodeDocumentDateFromStorage("2024-01-15"),
				});

				const forB = await recordsService.listByUserId(userB.id, kind);
				expect(forB.data).toHaveLength(1);
			});

			it("creates a personal document with computed total and line items", async () => {
				const db = moduleRef.get(DBS.APP);
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-create`,
				});
				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-01"),
					lineItems: [
						{ title: "Taxi", quantity: 2, singleAmount: 12.5 },
						{ title: "Lunch", quantity: 1, singleAmount: 30 },
					],
				};

				await expect(
					recordsService.createByUserId(user.id, kind, payload),
				).resolves.toEqual({
					data: { message: messages.created },
				});

				const [createdDocument] = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.userId, user.id));

				expect(createdDocument).toMatchObject({
					type: kind,
					budgetId: null,
					totalAmount: "55.00",
					documentDate: "2026-05-01",
				});

				if (!createdDocument) {
					throw new Error("Expected created document");
				}

				const createdLineItems = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, createdDocument.id));

				expect(createdLineItems).toEqual(
					expect.arrayContaining([
						expect.objectContaining({
							title: "Taxi",
							quantity: 2,
							singleAmount: "12.50",
						}),
						expect.objectContaining({
							title: "Lunch",
							quantity: 1,
							singleAmount: "30.00",
						}),
					]),
				);

				const audits = await db
					.select()
					.from(userAuditsTable)
					.where(eq(userAuditsTable.entityId, createdDocument.id));

				expect(audits).toEqual([
					expect.objectContaining({
						userId: user.id,
						event: RECORD_EVENTS[kind].created,
						metadata: {
							recordId: createdDocument.id,
							date: "2026-05-01",
							lineItems: [
								{ title: "Taxi", quantity: 2, singleAmount: 12.5 },
								{ title: "Lunch", quantity: 1, singleAmount: 30 },
							],
						},
					}),
				]);
			});

			it("returns the created document from the personal list", async () => {
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-create-list`,
				});
				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-02"),
					lineItems: [{ title: "Coffee", quantity: 3, singleAmount: 4 }],
				};

				await recordsService.createByUserId(user.id, kind, payload);
				const result = await recordsService.listByUserId(user.id, kind);

				expect(result.data).toHaveLength(1);
				expect(result.data[0]).toMatchObject({
					date: payload.date,
					totalAmount: 12,
				});
			});

			it("does not persist a document when the user does not exist", async () => {
				const db = moduleRef.get(DBS.APP);
				const missingUserId = "01K1MISSINGUSER000000000000";
				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-03"),
					lineItems: [{ title: "Train", quantity: 1, singleAmount: 15 }],
				};

				await expect(
					recordsService.createByUserId(missingUserId, kind, payload),
				).rejects.toThrow();

				const rows = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.userId, missingUserId));

				expect(rows).toHaveLength(0);
			});

			it("returns document details for the owner", async () => {
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-get`,
				});
				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-04"),
					lineItems: [{ title: "Ticket", quantity: 1, singleAmount: 18 }],
				};

				await recordsService.createByUserId(user.id, kind, payload);
				const listed = await recordsService.listByUserId(user.id, kind);
				const documentId = listed.data[0]?.id;

				if (!documentId) {
					throw new Error("Expected listed document");
				}

				const details = await recordsService.getByUserId(user.id, documentId);

				expect(details.data).toMatchObject({
					id: documentId,
					type: kind,
					date: payload.date,
					totalAmount: 18,
				});
				expect(details.data.lineItems).toEqual([
					expect.objectContaining({
						title: "Ticket",
						quantity: 1,
						singleAmount: 18,
					}),
				]);
			});

			it("deletes only the owner's personal document and its line items", async () => {
				const db = moduleRef.get(DBS.APP);
				const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
				const owner = await createTestUser(usersService, {
					email: `delete-owner-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});
				const otherUser = await createTestUser(usersService, {
					email: `delete-other-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const [ownerDocument] = await db
					.insert(recordsTable)
					.values({
						userId: owner.id,
						type: kind,
						budgetId: null,
						totalAmount: "20.00",
						documentDate: "2026-05-04",
					})
					.returning({ id: recordsTable.id });

				const [otherDocument] = await db
					.insert(recordsTable)
					.values({
						userId: otherUser.id,
						type: kind,
						budgetId: null,
						totalAmount: "30.00",
						documentDate: "2026-05-05",
					})
					.returning({ id: recordsTable.id });

				if (!ownerDocument || !otherDocument) {
					throw new Error("Expected seeded documents");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: ownerDocument.id,
					title: "Line item to delete",
					quantity: 1,
					singleAmount: "20.00",
				});

				await expect(
					recordsService.deleteByUserId(owner.id, ownerDocument.id, kind),
				).resolves.toEqual({
					data: { message: messages.deleted },
				});

				const ownerAfterDelete = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.id, ownerDocument.id));

				const lineItemsAfterDelete = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, ownerDocument.id));

				const otherAfterDelete = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.id, otherDocument.id));

				expect(ownerAfterDelete).toHaveLength(0);
				expect(lineItemsAfterDelete).toHaveLength(0);
				expect(otherAfterDelete).toHaveLength(1);
			});

			it("drops the record audits on delete and logs the deletion", async () => {
				const db = moduleRef.get(DBS.APP);
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-delete-audit`,
				});

				const payload = {
					date: decodeDocumentDateFromStorage("2026-08-01"),
					lineItems: [{ title: "Ticket", quantity: 1, singleAmount: 18 }],
				};

				await recordsService.createByUserId(user.id, kind, payload);

				const [created] = await db
					.select({ id: recordsTable.id })
					.from(recordsTable)
					.where(eq(recordsTable.userId, user.id));
				if (!created) {
					throw new Error("Expected created document");
				}

				const other = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-delete-audit-other`,
				});

				await db.insert(userAuditsTable).values({
					userId: other.id,
					entityId: created.id,
					event: RECORD_EVENTS[kind].created,
					metadata: {
						recordId: created.id,
						date: "2026-08-01",
						lineItems: [{ title: "Ticket", quantity: 1, singleAmount: 18 }],
					},
				});

				const info = vi.spyOn(logger, "info");
				await recordsService.deleteByUserId(user.id, created.id, kind);

				const audits = await db
					.select()
					.from(userAuditsTable)
					.where(eq(userAuditsTable.userId, user.id));

				const otherAudits = await db
					.select()
					.from(userAuditsTable)
					.where(
						and(
							eq(userAuditsTable.userId, other.id),
							eq(userAuditsTable.entityId, created.id),
						),
					);

				expect(audits).toEqual([]);
				expect(otherAudits).toHaveLength(1);
				expect(info).toHaveBeenCalledWith(
					RECORD_EVENTS[kind].deleted,
					expect.objectContaining({
						actorId: user.id,
						ownerType: "user",
						ownerId: user.id,
						subjectType: "record",
						subjectId: created.id,
					}),
				);
				info.mockRestore();
			});

			it("throws when the document belongs to another user", async () => {
				const db = moduleRef.get(DBS.APP);
				const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

				const owner = await createTestUser(usersService, {
					email: `delete-scope-owner-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const otherUser = await createTestUser(usersService, {
					email: `delete-scope-other-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const [otherDocument] = await db
					.insert(recordsTable)
					.values({
						userId: otherUser.id,
						type: kind,
						budgetId: null,
						totalAmount: "44.00",
						documentDate: "2026-05-06",
					})
					.returning({ id: recordsTable.id });

				if (!otherDocument) {
					throw new Error("Expected seeded document");
				}

				await expect(
					recordsService.deleteByUserId(owner.id, otherDocument.id, kind),
				).rejects.toThrow(messages.notFound);
			});

			it("updates the date, total, and replaces line items", async () => {
				const db = moduleRef.get(DBS.APP);

				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-update`,
				});

				const [document] = await db
					.insert(recordsTable)
					.values({
						userId: user.id,
						type: kind,
						budgetId: null,
						totalAmount: "20.00",
						documentDate: "2024-01-01",
					})
					.returning({ id: recordsTable.id });

				if (!document) {
					throw new Error("Expected seeded document");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: document.id,
					title: "Old item",
					quantity: 1,
					singleAmount: "20.00",
				});

				const payload = {
					date: decodeDocumentDateFromStorage("2025-06-15"),
					lineItems: [{ title: "Train", quantity: 2, singleAmount: 15 }],
				};

				await expect(
					recordsService.updateByUserId(user.id, document.id, kind, payload),
				).resolves.toEqual({
					data: { message: messages.updated },
				});

				const [documentAfter] = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.id, document.id));

				const lineItemsAfter = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, document.id));

				expect(documentAfter).toMatchObject({
					totalAmount: "30.00",
					documentDate: "2025-06-15",
				});
				expect(lineItemsAfter).toEqual([
					expect.objectContaining({
						title: "Train",
						quantity: 2,
						singleAmount: "15.00",
					}),
				]);
			});

			it("keeps date and total when they are unchanged and still replaces line items", async () => {
				const db = moduleRef.get(DBS.APP);

				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-update-skip`,
				});
				const documentDate = "2026-05-10";

				const [document] = await db
					.insert(recordsTable)
					.values({
						userId: user.id,
						type: kind,
						budgetId: null,
						totalAmount: "55.00",
						documentDate,
					})
					.returning({ id: recordsTable.id });

				if (!document) {
					throw new Error("Expected seeded document");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: document.id,
					title: "Taxi",
					quantity: 2,
					singleAmount: "12.50",
				});

				await recordsService.updateByUserId(user.id, document.id, kind, {
					date: decodeDocumentDateFromStorage(documentDate),
					lineItems: [{ title: "Coffee", quantity: 11, singleAmount: 5 }],
				});

				const [documentAfter] = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.id, document.id));

				const lineItemsAfter = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, document.id));

				expect(documentAfter).toMatchObject({
					totalAmount: "55.00",
					documentDate,
				});
				expect(lineItemsAfter).toEqual([
					expect.objectContaining({
						title: "Coffee",
						quantity: 11,
						singleAmount: "5.00",
					}),
				]);
			});

			it("does not write an audit when the date and line items stay the same", async () => {
				const db: NodePgDatabase = moduleRef.get(DBS.APP);
				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-update-noop`,
				});
				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-10"),
					lineItems: [{ title: "Taxi", quantity: 2, singleAmount: 12.5 }],
				};

				await recordsService.createByUserId(user.id, kind, payload);
				const [created] = await db
					.select({ id: recordsTable.id })
					.from(recordsTable)
					.where(eq(recordsTable.userId, user.id));
				if (!created) {
					throw new Error("Expected created document");
				}

				await recordsService.updateByUserId(user.id, created.id, kind, payload);

				const audits = await db
					.select({ event: userAuditsTable.event })
					.from(userAuditsTable)
					.where(eq(userAuditsTable.entityId, created.id));
				expect(audits.map((audit) => audit.event)).toEqual([
					RECORD_EVENTS[kind].created,
				]);
			});

			it("does not update a document that belongs to another user", async () => {
				const db = moduleRef.get(DBS.APP);
				const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

				const owner = await createTestUser(usersService, {
					email: `update-owner-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const otherUser = await createTestUser(usersService, {
					email: `update-other-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const [otherDocument] = await db
					.insert(recordsTable)
					.values({
						userId: otherUser.id,
						type: kind,
						budgetId: null,
						totalAmount: "22.00",
						documentDate: "2026-05-07",
					})
					.returning({ id: recordsTable.id });

				if (!otherDocument) {
					throw new Error("Expected seeded document");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: otherDocument.id,
					title: "Item",
					quantity: 1,
					singleAmount: "22.00",
				});

				await expect(
					recordsService.updateByUserId(owner.id, otherDocument.id, kind, {
						date: decodeDocumentDateFromStorage("2026-05-08"),
						lineItems: [{ title: "X", quantity: 1, singleAmount: 10 }],
					}),
				).rejects.toThrow(messages.notFound);

				const lineItems = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, otherDocument.id));

				expect(lineItems).toHaveLength(1);
				expect(lineItems[0]?.title).toBe("Item");
			});

			it("updates a group document for its creator", async () => {
				const db = moduleRef.get(DBS.APP);

				const user = await createTestUser(usersService, {
					passwordHash: "hashed-password",
					emailTag: `${kind}-group-update`,
				});

				const [budget] = await db
					.insert(budgetTable)
					.values({ title: "Shared", ownerId: user.id })
					.returning({ id: budgetTable.id });

				if (!budget) {
					throw new Error("Expected seeded budget");
				}

				const [groupDocument] = await db
					.insert(recordsTable)
					.values({
						userId: user.id,
						type: kind,
						budgetId: budget.id,
						totalAmount: "40.00",
						documentDate: "2026-05-09",
					})
					.returning({ id: recordsTable.id });

				if (!groupDocument) {
					throw new Error("Expected seeded document");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: groupDocument.id,
					title: "Rent",
					quantity: 1,
					singleAmount: "40.00",
				});

				await expect(
					recordsService.updateByUserId(user.id, groupDocument.id, kind, {
						date: decodeDocumentDateFromStorage("2026-05-11"),
						lineItems: [{ title: "Changed", quantity: 1, singleAmount: 1 }],
					}),
				).resolves.toEqual({
					data: { message: messages.updated },
				});

				const [documentAfter] = await db
					.select()
					.from(recordsTable)
					.where(eq(recordsTable.id, groupDocument.id));

				expect(documentAfter).toMatchObject({
					totalAmount: "1.00",
					documentDate: "2026-05-11",
					budgetId: budget.id,
				});
			});

			it("does not update or delete a group document created by someone else", async () => {
				const db = moduleRef.get(DBS.APP);
				const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

				const creator = await createTestUser(usersService, {
					email: `group-creator-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});
				const member = await createTestUser(usersService, {
					email: `group-member-${kind}-${suffix}@example.com`,
					passwordHash: "hash",
				});

				const [budget] = await db
					.insert(budgetTable)
					.values({ title: "Shared", ownerId: creator.id })
					.returning({ id: budgetTable.id });

				if (!budget) {
					throw new Error("Expected seeded budget");
				}

				await db.insert(budgetMemberTable).values({
					budgetId: budget.id,
					userId: member.id,
					status: "active",
				});

				const [groupDocument] = await db
					.insert(recordsTable)
					.values({
						userId: creator.id,
						type: kind,
						budgetId: budget.id,
						totalAmount: "12.00",
						documentDate: "2026-05-12",
					})
					.returning({ id: recordsTable.id });

				if (!groupDocument) {
					throw new Error("Expected seeded document");
				}

				await db.insert(recordLineItemsTable).values({
					documentId: groupDocument.id,
					title: "Rent",
					quantity: 1,
					singleAmount: "12.00",
				});

				const payload = {
					date: decodeDocumentDateFromStorage("2026-05-13"),
					lineItems: [{ title: "Changed", quantity: 1, singleAmount: 3 }],
				};

				await expect(
					recordsService.updateByUserId(
						member.id,
						groupDocument.id,
						kind,
						payload,
					),
				).rejects.toThrow(messages.notFound);
				await expect(
					recordsService.deleteByUserId(member.id, groupDocument.id, kind),
				).rejects.toThrow(messages.notFound);
				await expect(
					recordsService.getByUserId(member.id, groupDocument.id),
				).resolves.toMatchObject({
					data: { id: groupDocument.id, type: kind },
				});

				const lineItems = await db
					.select()
					.from(recordLineItemsTable)
					.where(eq(recordLineItemsTable.documentId, groupDocument.id));

				expect(lineItems).toHaveLength(1);
				expect(lineItems[0]?.title).toBe("Rent");
			});
		},
	);

	describe("listByUserId budget scope", () => {
		it("returns group records for the budget and skips personal ones", async () => {
			const db = moduleRef.get(DBS.APP);
			const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			const owner = await createTestUser(usersService, {
				email: `list-budget-owner-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Shared list", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			const [otherBudget] = await db
				.insert(budgetTable)
				.values({ title: "Other", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget || !otherBudget) {
				throw new Error("Expected seeded budgets");
			}

			await db.insert(recordsTable).values([
				{
					userId: owner.id,
					type: "expense",
					budgetId: null,
					totalAmount: "5.00",
					documentDate: "2026-01-01",
				},
				{
					userId: owner.id,
					type: "income",
					budgetId: budget.id,
					totalAmount: "25.50",
					documentDate: "2026-04-01",
				},
				{
					userId: owner.id,
					type: "expense",
					budgetId: budget.id,
					totalAmount: "10.00",
					documentDate: "2026-02-01",
				},
				{
					userId: owner.id,
					type: "expense",
					budgetId: otherBudget.id,
					totalAmount: "99.00",
					documentDate: "2026-06-01",
				},
			]);

			const listed = await recordsService.listByUserId(
				owner.id,
				undefined,
				budget.id,
			);

			expect(listed.data).toHaveLength(2);
			expect(listed.data[0]).toMatchObject({
				type: "income",
				totalAmount: 25.5,
			});
			expect(listed.data[1]).toMatchObject({
				type: "expense",
				totalAmount: 10,
			});
		});

		it("stores a created record on the budget and leaves the personal list unchanged", async () => {
			const db = moduleRef.get(DBS.APP);
			const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			const owner = await createTestUser(usersService, {
				email: `create-budget-owner-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Create target", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget) {
				throw new Error("Expected seeded budget");
			}

			await recordsService.createByUserId(
				owner.id,
				"expense",
				{
					date: decodeDocumentDateFromStorage("2026-07-01"),
					lineItems: [{ title: "Groceries", quantity: 1, singleAmount: 18 }],
				},
				budget.id,
			);

			const personal = await recordsService.listByUserId(owner.id);
			const shared = await recordsService.listByUserId(
				owner.id,
				undefined,
				budget.id,
			);

			expect(personal.data).toHaveLength(0);
			expect(shared.data).toHaveLength(1);

			const recordId = shared.data[0]?.id;
			const audits = await db
				.select()
				.from(budgetAuditsTable)
				.where(eq(budgetAuditsTable.budgetId, budget.id));

			expect(audits).toEqual([
				expect.objectContaining({
					actorUserId: owner.id,
					entityId: recordId,
					event: RECORD_EVENTS.expense.created,
				}),
			]);
			expect(shared.data[0]).toMatchObject({
				type: "expense",
				totalAmount: 18,
			});
		});

		it("orders records from the same day by id descending", async () => {
			const db = moduleRef.get(DBS.APP);
			const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			const owner = await createTestUser(usersService, {
				email: `same-day-order-${suffix}@example.com`,
				passwordHash: "hash",
			});

			await db.insert(recordsTable).values([
				{
					id: "01J00000000000000000000000",
					userId: owner.id,
					type: "expense",
					budgetId: null,
					totalAmount: "10.00",
					documentDate: "2026-08-01",
				},
				{
					id: "01K00000000000000000000000",
					userId: owner.id,
					type: "income",
					budgetId: null,
					totalAmount: "30.00",
					documentDate: "2026-08-01",
				},
				{
					id: "01M00000000000000000000000",
					userId: owner.id,
					type: "expense",
					budgetId: null,
					totalAmount: "5.00",
					documentDate: "2026-07-01",
				},
			]);

			const listed = await recordsService.listByUserId(owner.id);

			expect(listed.data.map((record) => record.totalAmount)).toEqual([
				30, 10, 5,
			]);
		});
	});

	describe("list budget access by user id", () => {
		it("returns group documents for the owner and an active member, newest first", async () => {
			const db = moduleRef.get(DBS.APP);
			const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			const owner = await createTestUser(usersService, {
				email: `budget-docs-owner-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const activeMember = await createTestUser(usersService, {
				email: `budget-docs-active-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Household", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget) {
				throw new Error("Expected seeded budget");
			}

			await db.insert(budgetMemberTable).values({
				budgetId: budget.id,
				userId: activeMember.id,
				status: "active",
			});

			await db.insert(recordsTable).values([
				{
					userId: owner.id,
					type: "expense",
					budgetId: budget.id,
					totalAmount: "10.00",
					documentDate: "2026-01-01",
				},
				{
					userId: activeMember.id,
					type: "income",
					budgetId: budget.id,
					totalAmount: "25.50",
					documentDate: "2026-04-01",
				},
				{
					userId: owner.id,
					type: "expense",
					budgetId: null,
					totalAmount: "99.00",
					documentDate: "2026-06-01",
				},
			]);

			const forOwner = await recordsService.listByUserId(
				owner.id,
				undefined,
				budget.id,
			);
			const forMember = await recordsService.listByUserId(
				activeMember.id,
				undefined,
				budget.id,
			);

			expect(forOwner.data).toEqual(forMember.data);
			expect(forOwner.data).toHaveLength(2);
			expect(forOwner.data[0]).toMatchObject({
				type: "income",
				totalAmount: 25.5,
				date: decodeDocumentDateFromStorage("2026-04-01"),
				owner: { id: activeMember.id, email: activeMember.email },
			});
			expect(forOwner.data[1]).toMatchObject({
				type: "expense",
				totalAmount: 10,
				date: decodeDocumentDateFromStorage("2026-01-01"),
				owner: { id: owner.id, email: owner.email },
			});
		});

		it("filters group documents by kind", async () => {
			const db = moduleRef.get(DBS.APP);

			const owner = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: "budget-docs-kind",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Filter", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget) {
				throw new Error("Expected seeded budget");
			}

			await db.insert(recordsTable).values([
				{
					userId: owner.id,
					type: "expense",
					budgetId: budget.id,
					totalAmount: "10.00",
					documentDate: "2026-02-01",
				},
				{
					userId: owner.id,
					type: "income",
					budgetId: budget.id,
					totalAmount: "20.00",
					documentDate: "2026-03-01",
				},
			]);

			const expenses = await recordsService.listByUserId(
				owner.id,
				"expense",
				budget.id,
			);

			expect(expenses.data).toHaveLength(1);
			expect(expenses.data[0]).toMatchObject({
				type: "expense",
				totalAmount: 10,
			});
		});

		it("filters group documents by member user id", async () => {
			const db = moduleRef.get(DBS.APP);

			const owner = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: "budget-docs-member-owner",
			});
			const member = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: "budget-docs-member",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Members", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget) {
				throw new Error("Expected seeded budget");
			}

			await db.insert(recordsTable).values([
				{
					userId: owner.id,
					type: "expense",
					budgetId: budget.id,
					totalAmount: "10.00",
					documentDate: "2026-02-01",
				},
				{
					userId: member.id,
					type: "income",
					budgetId: budget.id,
					totalAmount: "20.00",
					documentDate: "2026-03-01",
				},
			]);

			const listed = await recordsService.listByUserId(
				owner.id,
				undefined,
				budget.id,
				1,
				DEFAULT_PAGE_SIZE,
				undefined,
				undefined,
				[member.id],
			);

			expect(listed.data).toHaveLength(1);
			expect(listed.data[0]).toMatchObject({
				type: "income",
				totalAmount: 20,
				owner: { id: member.id, email: member.email },
			});
		});

		it("hides the budget from a pending member and from a stranger", async () => {
			const db = moduleRef.get(DBS.APP);
			const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

			const owner = await createTestUser(usersService, {
				email: `budget-docs-hidden-owner-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const pendingMember = await createTestUser(usersService, {
				email: `budget-docs-pending-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const stranger = await createTestUser(usersService, {
				email: `budget-docs-stranger-${suffix}@example.com`,
				passwordHash: "hash",
			});

			const [budget] = await db
				.insert(budgetTable)
				.values({ title: "Private", ownerId: owner.id })
				.returning({ id: budgetTable.id });

			if (!budget) {
				throw new Error("Expected seeded budget");
			}

			await db.insert(budgetMemberTable).values({
				budgetId: budget.id,
				userId: pendingMember.id,
				status: "pending",
			});

			await expect(
				recordsService.listByUserId(pendingMember.id, undefined, budget.id),
			).rejects.toBeInstanceOf(ORPCError);
			await expect(
				recordsService.listByUserId(stranger.id, undefined, budget.id),
			).rejects.toBeInstanceOf(ORPCError);
			await expect(
				recordsService.listByUserId(
					owner.id,
					undefined,
					"01K1MISSINGBUDGET00000000000",
				),
			).rejects.toBeInstanceOf(ORPCError);
		});
	});

	describe.each(["expense", "income"] as const)("%s notifications", (kind) => {
		const payload = {
			date: decodeDocumentDateFromStorage("2026-05-01"),
			lineItems: [{ title: "Taxi", quantity: 1, singleAmount: 10 }],
		};
		const changedPayload = {
			date: decodeDocumentDateFromStorage("2026-05-02"),
			lineItems: [{ title: "Taxi", quantity: 1, singleAmount: 12 }],
		};

		const sharedBudget = async () => {
			const db = moduleRef.get(DBS.APP);
			const owner = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-owner`,
			});
			const member = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-member`,
			});
			const other = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-other`,
			});
			const pending = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-pending`,
			});
			const budget = await seedBudget(db, owner.id, "House", [
				{ userId: member.id, status: "active" },
				{ userId: other.id, status: "active" },
				{ userId: pending.id, status: "pending" },
			]);

			return { db, owner, member, other, pending, budget };
		};

		it("does not notify for a personal record", async () => {
			const user = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-personal`,
			});

			await recordsService.createByUserId(user.id, kind, payload);
			const [record] = await moduleRef
				.get(DBS.APP)
				.select({ id: recordsTable.id })
				.from(recordsTable)
				.where(eq(recordsTable.userId, user.id));

			if (!record) {
				throw new Error("Expected created record");
			}

			await recordsService.updateByUserId(
				user.id,
				record.id,
				kind,
				changedPayload,
			);
			await recordsService.deleteByUserId(user.id, record.id, kind);

			await expect(notificationsService.list(user.id)).resolves.toEqual({
				data: [],
				pagination: {},
				hasUnread: false,
			});
			expect(publish).not.toHaveBeenCalled();
		});

		it("does not notify when the budget is solo", async () => {
			const db = moduleRef.get(DBS.APP);
			const owner = await createTestUser(usersService, {
				passwordHash: "hash",
				emailTag: `${kind}-notify-solo`,
			});
			const budget = await seedBudget(db, owner.id, "Solo");

			await recordsService.createByUserId(owner.id, kind, payload, budget.id);
			const [record] = await db
				.select({ id: recordsTable.id })
				.from(recordsTable)
				.where(eq(recordsTable.budgetId, budget.id));

			if (!record) {
				throw new Error("Expected created record");
			}

			await recordsService.updateByUserId(
				owner.id,
				record.id,
				kind,
				changedPayload,
			);
			await recordsService.deleteByUserId(owner.id, record.id, kind);

			await expect(notificationsService.list(owner.id)).resolves.toEqual({
				data: [],
				pagination: {},
				hasUnread: false,
			});
			expect(publish).not.toHaveBeenCalled();
		});

		it("notifies other participants when a budget record is created or edited", async () => {
			const { db, owner, member, other, pending, budget } =
				await sharedBudget();

			await recordsService.createByUserId(member.id, kind, payload, budget.id);
			const [record] = await db
				.select({ id: recordsTable.id })
				.from(recordsTable)
				.where(eq(recordsTable.budgetId, budget.id));

			if (!record) {
				throw new Error("Expected created record");
			}

			const created = {
				event: RECORD_EVENTS[kind].created,
				metadata: {
					budgetId: budget.id,
					budgetName: "House",
					recordId: record.id,
				},
				readAt: null,
			};
			await expect(notificationsService.list(owner.id)).resolves.toEqual({
				data: [expect.objectContaining(created)],
				pagination: {},
				hasUnread: true,
			});
			await expect(notificationsService.list(other.id)).resolves.toEqual({
				data: [expect.objectContaining(created)],
				pagination: {},
				hasUnread: true,
			});
			await expect(notificationsService.list(member.id)).resolves.toEqual({
				data: [],
				pagination: {},
				hasUnread: false,
			});
			await expect(notificationsService.list(pending.id)).resolves.toEqual({
				data: [],
				pagination: {},
				hasUnread: false,
			});

			publish.mockClear();
			await recordsService.updateByUserId(
				member.id,
				record.id,
				kind,
				changedPayload,
			);

			const edited = {
				event: RECORD_EVENTS[kind].updated,
				metadata: {
					budgetId: budget.id,
					budgetName: "House",
					recordId: record.id,
				},
				readAt: null,
			};
			await expect(notificationsService.list(owner.id)).resolves.toEqual({
				data: [
					expect.objectContaining(edited),
					expect.objectContaining(created),
				],
				pagination: {},
				hasUnread: true,
			});
			expect(publish).toHaveBeenCalledTimes(2);
		});

		it("does not notify when the record stays the same", async () => {
			const { db, owner, member, budget } = await sharedBudget();

			await recordsService.createByUserId(member.id, kind, payload, budget.id);
			const [record] = await db
				.select({ id: recordsTable.id })
				.from(recordsTable)
				.where(eq(recordsTable.budgetId, budget.id));

			if (!record) {
				throw new Error("Expected created record");
			}

			publish.mockClear();
			await recordsService.updateByUserId(member.id, record.id, kind, payload);

			const listed = await notificationsService.list(owner.id);
			expect(listed.data).toHaveLength(1);
			expect(listed.data[0]?.event).toBe(RECORD_EVENTS[kind].created);
			expect(publish).not.toHaveBeenCalled();
		});

		it("notifies other participants when a budget record is deleted", async () => {
			const { db, owner, member, other, budget } = await sharedBudget();

			await recordsService.createByUserId(member.id, kind, payload, budget.id);
			const [record] = await db
				.select({ id: recordsTable.id })
				.from(recordsTable)
				.where(eq(recordsTable.budgetId, budget.id));

			if (!record) {
				throw new Error("Expected created record");
			}

			publish.mockClear();
			await recordsService.deleteByUserId(member.id, record.id, kind);

			const deleted = {
				event: RECORD_EVENTS[kind].deleted,
				metadata: { budgetId: budget.id, budgetName: "House" },
				readAt: null,
			};
			const listed = await notificationsService.list(owner.id);
			expect(listed.data[0]).toMatchObject(deleted);
			expect(listed.data[0]).not.toHaveProperty("metadata.recordId");
			await expect(notificationsService.list(other.id)).resolves.toEqual({
				data: [
					expect.objectContaining(deleted),
					expect.objectContaining({
						event: RECORD_EVENTS[kind].created,
					}),
				],
				pagination: {},
				hasUnread: true,
			});
			await expect(notificationsService.list(member.id)).resolves.toEqual({
				data: [],
				pagination: {},
				hasUnread: false,
			});
			expect(publish).toHaveBeenCalledTimes(2);

			const stored = await db
				.select()
				.from(recordsTable)
				.where(eq(recordsTable.id, record.id));
			expect(stored).toHaveLength(0);
		});
	});
});
