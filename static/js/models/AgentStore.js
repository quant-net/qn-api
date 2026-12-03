import { stateToIconColor } from '../utils/formatters.js';

/**
 * AgentStore — centralised state for network agents.
 *
 * Encapsulates the old global `nodes` object and all heartbeat /
 * last-seen / state-tracking logic that was previously scattered
 * across main.html inline script and qn.js.
 *
 * Usage:
 *   const agentStore = new AgentStore(eventBus);
 *   agentStore.loadFromServer(obj.nodes);   // initial hydration
 *   agentStore.get('LBNL-Q');               // → { value, lastSeen, iconColor, state, … }
 */
export class AgentStore {
    /**
     * @param {EventBus} eventBus
     */
    constructor(eventBus) {
        /** @type {EventBus} */
        this.eventBus = eventBus;

        /**
         * Keyed by agent ID (systemSettings.ID).
         * Each value: { value: <raw agent obj>, lastSeen: number|'never',
         *               iconColor: string, state: string, lastState: string }
         * @type {Object<string, Object>}
         */
        this._agents = {};
    }

    /* ------------------------------------------------------------------ */
    /*  Hydration                                                         */
    /* ------------------------------------------------------------------ */

    /**
     * Populate the store from the initial server payload (obj.nodes).
     * Replaces the old `obj.nodes.forEach(…)` block in main.html.
     *
     * @param {Array} nodeList — array of raw agent objects from the API
     */
    loadFromServer(nodeList) {
        const nowSec = Date.now() / 1000;
        nodeList.forEach(n => {
            if (!n.state) n.state = {};
            const rawState = n.state.value;
            let state = (
                rawState === 'IN_SPEC' ||
                rawState === 'OUT_OF_SPEC' ||
                rawState === 'PARTIAL_OUT_OF_SPEC'
            ) ? rawState : 'UNKNOWN';

            let lastSeen = 'never';
            if (typeof n.last_seen === 'number' && n.last_seen > 0) {
                lastSeen = Math.max(0, Math.round(nowSec - n.last_seen));
                if (lastSeen > 20) {
                    state = 'UNKNOWN';
                }
            } else if (n.last_seen === 0) {
                state = 'UNKNOWN';
            }

            n.state.value = state;
            this._agents[n.systemSettings.ID] = {
                value: n,
                lastSeen: lastSeen,
                _unseenTicks: 0,
                iconColor: stateToIconColor({ value: state }),
                state: state,
                lastState: (state === 'IN_SPEC' || state === 'OUT_OF_SPEC' || state === 'PARTIAL_OUT_OF_SPEC')
                    ? state
                    : 'IN_SPEC'
            };
        });
    }

    /* ------------------------------------------------------------------ */
    /*  Accessors                                                         */
    /* ------------------------------------------------------------------ */

    /**
     * Get a single agent entry by ID.
     * @param {string} id
     * @returns {Object|undefined}
     */
    get(id) {
        return this._agents[id];
    }

    /**
     * Return the full agents dictionary (for iteration / legacy compat).
     * @returns {Object<string, Object>}
     */
    getAll() {
        return this._agents;
    }

    /**
     * Check whether an agent exists.
     * @param {string} id
     * @returns {boolean}
     */
    has(id) {
        return id in this._agents;
    }

    /**
     * Return sorted array of agent IDs.
     * @returns {string[]}
     */
    sortedIds() {
        return Object.keys(this._agents).sort((a, b) => a.localeCompare(b));
    }

    /**
     * Return the raw node list (array of agent.value objects).
     * Useful for populating dropdowns that expect the original array format.
     * @returns {Array}
     */
    nodeList() {
        return Object.values(this._agents).map(a => a.value);
    }

    /* ------------------------------------------------------------------ */
    /*  Mutations                                                         */
    /* ------------------------------------------------------------------ */

    /**
     * Handle an agent heartbeat — reset lastSeen to 0.
     * @param {string} id
     */
    heartbeat(id) {
        const agent = this._agents[id];
        if (!agent) return;
        agent.lastSeen = 0;
        agent._unseenTicks = 0;
        this.eventBus.emit('agent:heartbeat', { id });
    }

    /**
     * Handle an agent state change event.
     * @param {string} id
     * @param {Object} stateData — the raw MQTT data (has .value property)
     */
    updateState(id, stateData) {
        const agent = this._agents[id];
        if (!agent) return;
        const rawVal = stateData && stateData.value;
        const normState = (
            rawVal === 'IN_SPEC' ||
            rawVal === 'OUT_OF_SPEC' ||
            rawVal === 'PARTIAL_OUT_OF_SPEC'
        ) ? rawVal : 'UNKNOWN';
        agent.iconColor = stateToIconColor({ value: normState });
        if (normState !== 'UNKNOWN') {
            agent.lastSeen = 0;
            agent._unseenTicks = 0;
            agent.lastState = normState;
        }
        agent.state = normState;
        this.eventBus.emit('agent:stateChanged', { id, state: { ...stateData, value: normState } });
    }

    /**
     * Increment "Last Seen" counter for every agent (called on 1s interval).
     * Also handles dead-agent detection and state transitions.
     */
    incrementLastSeen() {
        Object.keys(this._agents).forEach(id => {
            const agent = this._agents[id];
            if (agent.lastSeen === 'never') {
                return; // skip agents that have never been seen
            }
            if (typeof agent.lastSeen === 'number') {
                agent.lastSeen += 1;
            }
        });
        this.eventBus.emit('agent:lastSeenTick', { agents: this._agents });
    }
}
