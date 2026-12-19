import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TFunction } from "i18next";
import { delay, HttpResponse, http } from "msw";
import { toast } from "sonner";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { init18nWeb } from "@/shared/lib/i18n/i18n";
import {
	getNotificationsNextPageErrorHandler,
	getNotificationsNextPageHandler,
} from "@/test/handlers";
import { MOCK_NOTIFICATIONS } from "@/test/mocks/notifications";
import { renderWithProviders } from "@/test/render-with-providers";
import { server } from "@/test/servers";
import { Notifications } from "./notifications";

vi.mock("sonner", () => ({
	toast: {
		error: vi.fn(),
		success: vi.fn(),
	},
}));

class ImmediateIntersectionObserver {
	private readonly callback: IntersectionObserverCallback;

	constructor(callback: IntersectionObserverCallback) {
		this.callback = callback;
	}

	observe = () => {
		this.callback(
			[{ isIntersecting: true } as IntersectionObserverEntry],
			this as unknown as IntersectionObserver,
		);
	};

	unobserve = () => {};

	disconnect = () => {};

	takeRecords = () => [];
}

const openPanel = async () => {
	const user = userEvent.setup();
	renderWithProviders(<Notifications />);

	await user.click(
		screen.getByRole("button", { name: t("title", { ns: "notifications" }) }),
	);
};

let t: TFunction;

describe("Notifications", () => {
	beforeAll(async () => {
		t = (await init18nWeb({ lng: "en" })) as TFunction;
	});

	beforeEach(() => {
		vi.mocked(toast.error).mockClear();
	});

	it("shows the list and mark all when a notification is unread", async () => {
		await openPanel();

		expect(
			await screen.findByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				t("budget.member.invited.body", {
					ns: "notifications",
					budget: "Household",
				}),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("new", { ns: "notifications" })),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).toBeInTheDocument();
	});

	it("shows the empty state and hides mark all", async () => {
		server.use(
			http.get("*/notifications", () =>
				HttpResponse.json({ data: [], pagination: {}, hasUnread: false }),
			),
		);

		await openPanel();

		expect(
			await screen.findByText(t("empty.title", { ns: "notifications" })),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("empty.description", { ns: "notifications" })),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).not.toBeInTheDocument();
	});

	it("shows the error state and hides mark all", async () => {
		server.use(
			http.get("*/notifications", () =>
				HttpResponse.json({ message: "Server error" }, { status: 500 }),
			),
		);

		await openPanel();

		expect(
			await screen.findByText(
				t("error.title", { ns: "notifications" }),
				undefined,
				{
					timeout: 3000,
				},
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("error.description", { ns: "notifications" })),
		).toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).not.toBeInTheDocument();
	});

	it("shows a skeleton and keeps the header while the list is loading", async () => {
		server.use(
			http.get("*/notifications", async () => {
				await delay("infinite");
				return HttpResponse.json({
					data: [],
					pagination: {},
					hasUnread: false,
				});
			}),
		);

		await openPanel();

		expect(
			screen.getByText(t("title", { ns: "notifications" })),
		).toBeInTheDocument();
		expect(document.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(3);
		expect(
			screen.queryByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).not.toBeInTheDocument();
	});

	it("shows mark all when an unread notification is outside the loaded page", async () => {
		server.use(
			http.get("*/notifications", () =>
				HttpResponse.json({
					data: [
						{
							...MOCK_NOTIFICATIONS[0],
							readAt: "2026-10-29T08:00:00.000Z",
						},
					],
					pagination: {},
					hasUnread: true,
				}),
			),
		);

		await openPanel();

		expect(
			await screen.findByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(
			screen.queryByText(t("new", { ns: "notifications" })),
		).not.toBeInTheDocument();
		expect(
			screen.getByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).toBeInTheDocument();
	});

	it("loads the next page when the first page has no visible notifications", async () => {
		vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
		const nextNotification = MOCK_NOTIFICATIONS[0];

		if (!nextNotification) {
			throw new Error("Expected a notification fixture");
		}

		server.use(
			http.get("*/notifications", ({ request }) => {
				const cursor = new URL(request.url).searchParams.get("cursor");

				if (cursor) {
					return HttpResponse.json({
						data: [nextNotification],
						pagination: {},
						hasUnread: false,
					});
				}

				return HttpResponse.json({
					data: [],
					pagination: { next: nextNotification.id },
					hasUnread: false,
				});
			}),
		);

		await openPanel();

		expect(
			await screen.findByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(
			screen.queryByText(t("empty.title", { ns: "notifications" })),
		).not.toBeInTheDocument();

		vi.unstubAllGlobals();
	});

	it("hides mark all when every notification is read", async () => {
		server.use(
			http.get("*/notifications", () =>
				HttpResponse.json({
					data: [
						{
							...MOCK_NOTIFICATIONS[0],
							readAt: "2026-10-29T08:00:00.000Z",
						},
					],
					pagination: {},
					hasUnread: false,
				}),
			),
		);

		await openPanel();

		expect(
			await screen.findByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(
			screen.queryByText(t("new", { ns: "notifications" })),
		).not.toBeInTheDocument();
		expect(
			screen.queryByRole("button", {
				name: t("mark-all", { ns: "notifications" }),
			}),
		).not.toBeInTheDocument();
	});

	it("appends the next page when the sentinel enters the scrollport", async () => {
		vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
		server.use(getNotificationsNextPageHandler);

		await openPanel();

		expect(
			await screen.findByText(
				t("expense.created.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(
			screen.getByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		expect(toast.error).not.toHaveBeenCalled();

		vi.unstubAllGlobals();
	});

	it("keeps loaded notifications and toasts when the next page fails", async () => {
		vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
		server.use(getNotificationsNextPageErrorHandler);

		await openPanel();

		expect(
			await screen.findByText(
				t("budget.member.invited.title", { ns: "notifications" }),
			),
		).toBeInTheDocument();
		await vi.waitFor(
			() => {
				expect(toast.error).toHaveBeenCalledWith(
					t("error.title", { ns: "notifications" }),
				);
			},
			{ timeout: 3000 },
		);
		expect(
			screen.queryByText(t("error.description", { ns: "notifications" })),
		).not.toBeInTheDocument();

		vi.unstubAllGlobals();
	});
});
