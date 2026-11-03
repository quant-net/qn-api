/**
 * PageNavigator — Manages multi-page view switching within the Quant-Net Dashboard SPA.
 *
 * Pages:
 *   - 'topology'    : Dynamic Topology + Agent Status
 *   - 'links'       : Link & Quantum Probe Status + Recent Periodic Probes
 *   - 'experiments' : Experiments + Link Calibrations
 *   - 'debug'       : MQ Monitor / Debug Stream
 */
export class PageNavigator {
    static PAGES = ['topology', 'links', 'experiments', 'debug'];

    static ALIASES = {
        topology: 'topology',
        overview: 'topology',
        agents: 'topology',
        links: 'links',
        probes: 'links',
        experiments: 'experiments',
        calibrations: 'experiments',
        debug: 'debug',
        mq: 'debug'
    };

    /**
     * @param {Object} [options]
     * @param {string} [options.defaultPage='topology']
     * @param {Function} [options.onPageChange] - Callback invoked with (pageId) when active page changes
     */
    constructor(options = {}) {
        this._defaultPage = options.defaultPage || 'topology';
        this._onPageChange = options.onPageChange || null;
        this.activePage = this._defaultPage;
    }

    /**
     * Normalize any page identifier or alias to a canonical page name.
     * @param {string} raw
     * @returns {string}
     */
    normalizePage(raw) {
        if (!raw || typeof raw !== 'string') return this._defaultPage;
        const cleaned = raw.trim().replace(/^#\/?/, '').toLowerCase();
        return PageNavigator.ALIASES[cleaned] || this._defaultPage;
    }

    /**
     * Resolve initial page from URL hash or query string (`?page=...`).
     * @param {string} [hash]
     * @param {string} [search]
     * @returns {string}
     */
    resolveInitialPage(hash, search) {
        const locHash = hash !== undefined
            ? hash
            : (typeof window !== 'undefined' && window.location ? window.location.hash : '');
        if (locHash && locHash.replace(/^#\/?/, '').trim()) {
            return this.normalizePage(locHash);
        }
        const locSearch = search !== undefined
            ? search
            : (typeof window !== 'undefined' && window.location ? window.location.search : '');
        if (locSearch && typeof URLSearchParams !== 'undefined') {
            const params = new URLSearchParams(locSearch);
            const pageParam = params.get('page');
            if (pageParam) {
                return this.normalizePage(pageParam);
            }
        }
        return this._defaultPage;
    }

    /**
     * Switch the visible dashboard page and update navigation active states.
     * @param {string} pageId
     * @param {Object} [options]
     * @param {boolean} [options.updateHash=true]
     * @returns {string} The activated canonical page ID
     */
    switchPage(pageId, options = {}) {
        const updateHash = options.updateHash !== undefined ? options.updateHash : true;
        const target = this.normalizePage(pageId);
        this.activePage = target;

        if (typeof document !== 'undefined') {
            PageNavigator.PAGES.forEach(page => {
                const section = document.getElementById(`page-${page}`);
                if (!section) return;
                if (page === target) {
                    section.classList.remove('d-none');
                    section.classList.add('active');
                    section.setAttribute('aria-hidden', 'false');
                } else {
                    section.classList.add('d-none');
                    section.classList.remove('active');
                    section.setAttribute('aria-hidden', 'true');
                }
            });

            if (typeof document.querySelectorAll === 'function') {
                document.querySelectorAll('[data-page-nav], [data-page-target]').forEach(el => {
                    const navTarget = this.normalizePage(
                        el.getAttribute('data-page-nav') || el.getAttribute('data-page-target')
                    );
                    if (navTarget === target) {
                        el.classList.add('active');
                        el.setAttribute('aria-current', 'page');
                    } else {
                        el.classList.remove('active');
                        el.setAttribute('aria-current', 'false');
                    }
                });
            }
        }

        if (updateHash && typeof window !== 'undefined' && window.history?.replaceState) {
            window.history.replaceState(null, '', `#${target}`);
        }

        if (this._onPageChange) {
            this._onPageChange(target);
        }

        return target;
    }
}

