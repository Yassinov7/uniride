// Resolve Next's source alias for server-handler unit tests only.
export async function resolve(specifier, context, nextResolve) {
    if (specifier === 'server-only') return { url: 'data:text/javascript,export {}', shortCircuit: true };
    if (specifier.startsWith('@/')) {
        const path = specifier.slice(2);
        return { url: new URL(`../src/${path}${/\.[mc]?js$/.test(path) ? '' : '.js'}`, import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
}
export async function load(url, context, nextLoad) {
    if (url.includes('/src/') && url.endsWith('.js')) return nextLoad(url, { ...context, format: 'module' });
    return nextLoad(url, context);
}
