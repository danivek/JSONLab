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
            return this._objectSchema(
                required.map(key => [key, this.generateSchema(data[key])]),
                required
            );
        }

        return {};
    },

    _objectSchema(entries, required) {
        return {
            type: "object",
            properties: Object.fromEntries(entries),
            ...(required.length > 0 && { required })
        };
    },

    _addToGroup(groups, key, value) {
        const group = groups.get(key);
        if (group) group.push(value);
        else groups.set(key, [value]);
    },

    /**
     * Unifies an array of schemas into one schema that accepts everything they accept.
     * Schemas of the same type are merged, different types go in an `anyOf`.
     */
    _unifySchemas(schemas) {
        const byType = new Map();
        for (const schema of schemas.flatMap(s => s.anyOf ?? [s])) {
            this._addToGroup(byType, schema.type, schema);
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
            const requiredCount = new Map();
            for (const { properties, required = [] } of schemas) {
                for (const [key, value] of Object.entries(properties)) {
                    this._addToGroup(byKey, key, value);
                }
                for (const key of required) {
                    requiredCount.set(key, (requiredCount.get(key) ?? 0) + 1);
                }
            }
            return this._objectSchema(
                [...byKey].map(([key, values]) => [key, this._unifySchemas(values)]),
                [...byKey.keys()].filter(key => requiredCount.get(key) === schemas.length)
            );
        }

        return schemas[0];
    }
};

window.SchemaUtils = SchemaUtils;
