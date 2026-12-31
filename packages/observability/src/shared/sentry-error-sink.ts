import type { ErrorSink, ObservabilityInitConfig } from "./types";

type SentryScope = {
	setTag: (key: string, value: string) => void;
	setUser: (user: { id: string }) => void;
};

type SentryClient = {
	init: (options: {
		dsn: string;
		environment: string;
		dataCollection: {
			userInfo: boolean;
			cookies: boolean;
			httpHeaders: {
				request: { deny: string[] };
				response: { deny: string[] };
			};
			httpBodies: [];
			urlQueryParams: { deny: string[] };
			genAI: { inputs: boolean; outputs: boolean };
			databaseQueryData: boolean;
			graphQL: { document: boolean; variables: boolean };
		};
		tracesSampleRate: number;
	}) => void;
	withScope: (callback: (scope: SentryScope) => void) => void;
	captureException: (error: unknown) => void;
};

export const createSentryErrorSink = (
	Sentry: SentryClient,
	config: Pick<ObservabilityInitConfig, "environment"> & {
		errorsDsn: string;
	},
): ErrorSink => {
	Sentry.init({
		dsn: config.errorsDsn,
		environment: config.environment,
		dataCollection: {
			userInfo: false,
			cookies: false,
			httpHeaders: {
				request: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
				response: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
			},
			httpBodies: [],
			urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
			genAI: { inputs: false, outputs: false },
			databaseQueryData: false,
			graphQL: { document: false, variables: false },
		},
		tracesSampleRate: 0,
	});

	return {
		captureException: (error, context) => {
			Sentry.withScope((scope) => {
				scope.setTag("service", context.service);
				scope.setTag("environment", context.environment);
				if (context.requestId !== undefined) {
					scope.setTag("requestId", context.requestId);
				}
				if (context.userId !== undefined) {
					scope.setUser({ id: context.userId });
				}
				Sentry.captureException(error);
			});
		},
	};
};
