/**
 * Set only inside a game agent (src/agent.js), which must not hold the panel's data or keys.
 * emit(message) reports something to the panel; ask(kind, value) has the panel do something on our behalf.
 */
export const link = { emit: null, ask: null, curseforge: false };
