import { AUTH_EVENTS } from "@repo/api/events";
import { delay, HttpResponse, http } from "msw";
import { MOCK_USER } from "../mocks/user";

const ROUTE = "*/audits";

const signedInAudit = {
	id: "01JTZKQX2GT6PHGQER0M8FS6KA",
	actorId: MOCK_USER.id,
	entityId: MOCK_USER.id,
	event: AUTH_EVENTS.signedIn,
	metadata: {},
	createdAt: "2026-10-29T07:14:00.000Z",
};

const passwordUpdatedAudit = {
	id: "01JTZKQX2GT6PHGQER0M8FS6KB",
	actorId: MOCK_USER.id,
	entityId: MOCK_USER.id,
	event: AUTH_EVENTS.passwordUpdated,
	metadata: {},
	createdAt: "2026-10-28T07:14:00.000Z",
};

const getAuditsHandler = () => {
	return HttpResponse.json({
		data: [signedInAudit],
		pagination: {},
	});
};

const getEmptyAuditsHandler = () => {
	return HttpResponse.json({ data: [], pagination: {} });
};

const getErrorAuditsHandler = () => {
	return HttpResponse.json({ message: "Server error" }, { status: 500 });
};

const getLoadingAuditsHandler = async () => {
	await delay("infinite");
	return HttpResponse.json({ data: [], pagination: {} });
};

const getNextAuditsPage = ({ request }: { request: Request }) => {
	const cursor = new URL(request.url).searchParams.get("cursor");

	if (cursor) {
		return HttpResponse.json({
			data: [passwordUpdatedAudit],
			pagination: {},
		});
	}

	return HttpResponse.json({
		data: [signedInAudit],
		pagination: { next: signedInAudit.id },
	});
};

const getNextAuditsPageError = ({ request }: { request: Request }) => {
	const cursor = new URL(request.url).searchParams.get("cursor");

	if (cursor) {
		return HttpResponse.json({ message: "Server error" }, { status: 500 });
	}

	return HttpResponse.json({
		data: [signedInAudit],
		pagination: { next: signedInAudit.id },
	});
};

export const auditHandlers = [http.get(ROUTE, getAuditsHandler)];

export const getAuditsEmptyHandler = http.get(ROUTE, getEmptyAuditsHandler);

export const getAuditsErrorHandler = http.get(ROUTE, getErrorAuditsHandler);

export const getAuditsLoadingHandler = http.get(ROUTE, getLoadingAuditsHandler);

export const getAuditsNextPageHandler = http.get(ROUTE, getNextAuditsPage);

export const getAuditsNextPageErrorHandler = http.get(
	ROUTE,
	getNextAuditsPageError,
);
