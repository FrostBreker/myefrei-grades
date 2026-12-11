/**
 * True if a parsed JSON value contains an object key starting with `$`
 * (MongoDB operator injection such as `{"$ne": null}`).
 */
export function containsMongoOperator(value: unknown, depth = 0): boolean {
    if (depth > 64 || value === null || typeof value !== "object") return false;
    if (Array.isArray(value)) {
        return value.some((v) => containsMongoOperator(v, depth + 1));
    }
    for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
        if (key.startsWith("$")) return true;
        if (containsMongoOperator(v, depth + 1)) return true;
    }
    return false;
}
