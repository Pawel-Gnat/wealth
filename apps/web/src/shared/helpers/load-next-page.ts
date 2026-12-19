type NextPageResult = {
	isFetchNextPageError: boolean;
	error: unknown;
};

export const loadNextPage = async (
	fetchNextPage: () => Promise<NextPageResult>,
	onError: () => void,
) => {
	try {
		const result = await fetchNextPage();

		if (result.isFetchNextPageError) {
			throw result.error;
		}
	} catch (error) {
		onError();
		throw error;
	}
};
