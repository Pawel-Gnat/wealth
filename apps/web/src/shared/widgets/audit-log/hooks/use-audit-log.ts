import { AUDIT_PAGE_SIZE } from "@repo/api/constants";
import type { AuditsParams } from "@repo/api/types";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { controlledAsync } from "@/shared/helpers/controlled-fetch";
import { useLoader } from "@/shared/hooks/use-loader";
import { orpcClient } from "@/shared/lib/orpc/orpc-client";
import { queryKeys } from "@/shared/lib/tanstack/query-key-factory";

export const useAuditLog = (params: AuditsParams) => {
	const { t } = useTranslation();
	const query = useInfiniteQuery({
		queryKey: queryKeys.audits.list(params),
		initialPageParam: undefined as string | undefined,
		queryFn: ({ pageParam }) =>
			controlledAsync(() =>
				orpcClient.audits.list({
					...params,
					limit: AUDIT_PAGE_SIZE,
					...(pageParam ? { cursor: pageParam } : {}),
				}),
			),
		getNextPageParam: (lastPage) => lastPage.pagination.next,
	});

	const fetchNextPage = query.fetchNextPage;
	const onLoadMore = useCallback(() => {
		void fetchNextPage()
			.then((result) => {
				if (result.isFetchNextPageError) {
					toast.error(t("error.title", { ns: "audits" }));
				}
			})
			.catch(() => {
				toast.error(t("error.title", { ns: "audits" }));
			});
	}, [fetchNextPage, t]);

	return {
		data: query.data?.pages.flatMap((page) => page.data) ?? [],
		isLoading: useLoader({ isLoading: query.isPending }),
		isError: query.isError && query.data === undefined,
		hasNextPage: query.hasNextPage,
		isFetchingNextPage: query.isFetchingNextPage,
		onLoadMore,
	};
};
