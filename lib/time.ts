/** Request-time clock for server components (keeps Date.now() out of render bodies for the purity lint). */
export const nowMs = () => Date.now();
