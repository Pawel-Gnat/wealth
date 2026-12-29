import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import "@/instrument";
import "./msw-setup";

global.ResizeObserver = vi.fn(function ResizeObserver() {
	return {
		observe: vi.fn(),
		unobserve: vi.fn(),
		disconnect: vi.fn(),
	};
});

class TestEventSource {
	url: string;
	init?: EventSourceInit;
	onopen: ((event: Event) => void) | null = null;
	onerror: ((event: Event) => void) | null = null;
	onmessage: ((event: MessageEvent) => void) | null = null;
	close = vi.fn();

	constructor(url: string, init?: EventSourceInit) {
		this.url = url;
		if (init) {
			this.init = init;
		}
	}
}

vi.stubGlobal("EventSource", TestEventSource);

afterEach(() => {
	cleanup();
});
