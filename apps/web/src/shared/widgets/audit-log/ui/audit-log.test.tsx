import { AUTH_AUDIT_EVENTS } from "@repo/api/events";
import { screen, within } from "@testing-library/react";
import type { TFunction } from "i18next";
import { toast } from "sonner";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { init18nWeb } from "@/shared/lib/i18n/i18n";
import {
	getAuditsEmptyHandler,
	getAuditsErrorHandler,
	getAuditsNextPageErrorHandler,
	getAuditsNextPageHandler,
} from "@/test/handlers";
import { MOCK_USER } from "@/test/mocks/user";
import { renderWithProviders } from "@/test/render-with-providers";
import { server } from "@/test/servers";
import { AuditLog } from "./audit-log";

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

const params = { actions: [...AUTH_AUDIT_EVENTS] };

describe("AuditLog", () => {
	let t: TFunction;

	beforeAll(async () => {
		t = (await init18nWeb({ lng: "en" })) as TFunction;
	});

	it("shows the signed-in sentence, the actor avatar", async () => {
		renderWithProviders(<AuditLog params={params} users={[MOCK_USER]} />);

		expect(
			await screen.findByText(t("auth.signed-in", { ns: "events" })),
		).toBeInTheDocument();
		expect(screen.getByText("JD")).toBeInTheDocument();
		expect(screen.queryByText("auth.signed-in")).not.toBeInTheDocument();
		expect(screen.queryByText("John Doe")).not.toBeInTheDocument();

		const dataRow = screen.getAllByRole("row")[1];
		if (!dataRow) {
			throw new Error("Missing audit row");
		}
		const cells = within(dataRow).getAllByRole("cell");

		expect(cells[2]).toHaveTextContent(t("auth.signed-in", { ns: "events" }));
		expect(
			screen.queryByText(t("pagination.rows-per-page", { ns: "common" })),
		).not.toBeInTheDocument();
	});

	it("shows an unknown user when the actor is not in the list", async () => {
		renderWithProviders(<AuditLog params={params} users={[]} />);

		expect(
			await screen.findByText(t("unknown-user", { ns: "audits" })),
		).toBeInTheDocument();
		expect(screen.queryByText("JD")).not.toBeInTheDocument();
	});

	it("keeps the header and hides pagination when the list is empty", async () => {
		server.use(getAuditsEmptyHandler);

		renderWithProviders(<AuditLog params={params} users={[MOCK_USER]} />);

		expect(
			await screen.findByText(t("empty.title", { ns: "audits" })),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("empty.description", { ns: "audits" })),
		).toBeInTheDocument();
		expect(screen.getByText(t("actor", { ns: "audits" }))).toBeInTheDocument();
		expect(
			screen.queryByText(t("pagination.rows-per-page", { ns: "common" })),
		).not.toBeInTheDocument();
	});

	it("replaces the table with an error state", async () => {
		server.use(getAuditsErrorHandler);

		renderWithProviders(<AuditLog params={params} users={[MOCK_USER]} />);

		expect(
			await screen.findByText(t("error.title", { ns: "audits" })),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("error.description", { ns: "audits" })),
		).toBeInTheDocument();
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		expect(screen.queryByRole("table")).not.toBeInTheDocument();
		expect(toast.error).not.toHaveBeenCalled();
	});

	it("appends the next page when the sentinel enters the scrollport", async () => {
		vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
		server.use(getAuditsNextPageHandler);

		renderWithProviders(<AuditLog params={params} users={[MOCK_USER]} />);

		expect(
			await screen.findByText(t("auth.password.updated", { ns: "events" })),
		).toBeInTheDocument();
		expect(
			screen.getByText(t("auth.signed-in", { ns: "events" })),
		).toBeInTheDocument();
		expect(toast.error).not.toHaveBeenCalled();

		vi.unstubAllGlobals();
	});

	it("keeps loaded rows and toasts when the next page fails", async () => {
		vi.stubGlobal("IntersectionObserver", ImmediateIntersectionObserver);
		server.use(getAuditsNextPageErrorHandler);

		renderWithProviders(<AuditLog params={params} users={[MOCK_USER]} />);

		expect(
			await screen.findByText(t("auth.signed-in", { ns: "events" })),
		).toBeInTheDocument();
		await vi.waitFor(() => {
			expect(toast.error).toHaveBeenCalledWith(
				t("error.title", { ns: "audits" }),
			);
		});
		expect(
			screen.queryByText(t("error.description", { ns: "audits" })),
		).not.toBeInTheDocument();
		expect(screen.getByRole("table")).toBeInTheDocument();

		vi.unstubAllGlobals();
	});
});
