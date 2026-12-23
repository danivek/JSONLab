/**
 * SchemaUtils - Utility functions for JSON Schema generation and validation
 */

const SchemaUtils = {
    /**
     * Infer JSON Schema from a plain JSON object or value
     * @param {*} data 
     * @returns {Object} JSON Schema
     */
    generateSchema(data) {
        if (data === null) {
            return { type: "null" };
        }

        const type = typeof data;

        if (type === "string") {
            return { type: "string" };
        }

        if (type === "number") {
            return { type: Number.isInteger(data) ? "integer" : "number" };
        }

        if (type === "boolean") {
            return { type: "boolean" };
        }

        if (Array.isArray(data)) {
            if (data.length === 0) {
                return { type: "array" };
            }
            return {
                type: "array",
                items: this._unifySchemas(data.map(item => this.generateSchema(item)))
            };
        }

        if (type === "object") {
            // Mark all inferred properties as required by default, user can edit
            const required = Object.keys(data);
            const schema = {
                type: "object",
                properties: Object.fromEntries(
                    required.map(key => [key, this.generateSchema(data[key])])
                )
            };

            if (required.length > 0) {
                schema.required = required;
            }

            return schema;
        }

        return {};
    },

    /**
     * Unifies an array of schemas into one schema that accepts everything they accept.
     * Schemas of the same type are merged, different types go in an `anyOf`.
     */
    _unifySchemas(schemas) {
        const byType = new Map();
        for (const schema of schemas.flatMap(s => s.anyOf ?? [s])) {
            byType.set(schema.type, [...(byType.get(schema.type) ?? []), schema]);
        }
        const merged = [...byType].map(([type, group]) => this._mergeSameType(type, group));
        return merged.length > 1 ? { anyOf: merged } : merged[0];
    },

    _mergeSameType(type, schemas) {
        if (type === "array") {
            const items = schemas.flatMap(s => s.items ?? []);
            return items.length > 0 ? { type, items: this._unifySchemas(items) } : { type };
        }

        if (type === "object") {
            const byKey = new Map();
            for (const { properties } of schemas) {
                for (const [key, value] of Object.entries(properties)) {
                    byKey.set(key, [...(byKey.get(key) ?? []), value]);
                }
            }
            const required = [...byKey.keys()].filter(key => schemas.every(s => s.required?.includes(key)));
            const result = {
                type,
                properties: Object.fromEntries(
                    [...byKey].map(([key, values]) => [key, this._unifySchemas(values)])
                )
            };
            if (required.length > 0) {
                result.required = required;
            }
            return result;
        }

        return schemas[0];
    }
};

window.SchemaUtils = SchemaUtils;
