/**
 * PolTrackingChart — Polarization tracking scatter chart component.
 *
 * Replaces the global `initializePolTrackingChart()`, `updatePolChart()`,
 * and `openPolChartModal()` from qndata.js.
 *
 * @example
 *   const polChart = new PolTrackingChart('pol-chart', 'polChartModal');
 *   polChart.update(msg);
 *   polChart.openModal();
 */
export class PolTrackingChart {
    /**
     * @param {string} canvasId - Canvas element ID for the chart
     * @param {string} modalId  - Modal element ID for the enlarged view
     * @param {Object} [options] - Optional configuration ({ apiClient })
     */
    constructor(canvasId, modalId, options = {}) {
        this._canvasId = canvasId;
        this._modalId = modalId;
        this._apiClient = options.apiClient || null;
        this._chart = null;
        this._data = {
            datasets: [
                { label: 'Bob_H1', data: [], borderColor: 'blue', backgroundColor: 'blue', showLine: false },
                { label: 'Bob_D2', data: [], borderColor: 'red', backgroundColor: 'red', showLine: false },
                { label: 'Bob_H2', data: [], borderColor: 'green', backgroundColor: 'green', showLine: false },
                { label: 'Alice_H1', data: [], borderColor: 'black', backgroundColor: 'black', showLine: false },
                { label: 'Alice_D2', data: [], borderColor: 'navy', backgroundColor: 'navy', showLine: false },
                { label: 'Alice_H2', data: [], borderColor: 'orange', backgroundColor: 'orange', showLine: false }
            ]
        };
    }

    /**
     * Extract a polarization tracking sample series from a calibration record or list of records.
     * @param {Object|Object[]} calibData - Calibration record(s) from DB / API
     * @returns {Array<{ts: number, pol_tracking: Object}>}
     */
    static extractSeriesFromCalibration(calibData) {
        if (!calibData) return [];
        const list = Array.isArray(calibData) ? calibData : [calibData];

        for (const calib of list) {
            if (!calib || typeof calib !== 'object') continue;

            if (Array.isArray(calib.pol_tracking_series) && calib.pol_tracking_series.length > 0) {
                return calib.pol_tracking_series;
            }

            const resultObj = calib.result;
            if (resultObj && typeof resultObj === 'object') {
                if (Array.isArray(resultObj.pol_tracking_series) && resultObj.pol_tracking_series.length > 0) {
                    return resultObj.pol_tracking_series;
                }
                for (const agentEntry of Object.values(resultObj)) {
                    if (!agentEntry || typeof agentEntry !== 'object') continue;
                    const inner = agentEntry.result && typeof agentEntry.result === 'object'
                        ? agentEntry.result
                        : agentEntry;
                    if (Array.isArray(inner.pol_tracking_series) && inner.pol_tracking_series.length > 0) {
                        return inner.pol_tracking_series;
                    }
                    if (inner.final_pol_tracking && typeof inner.final_pol_tracking === 'object' &&
                        Object.keys(inner.final_pol_tracking).length > 0) {
                        const fallbackTs = Number(calib.updated_at || calib.created_at || Date.now() / 1000);
                        return [{ ts: fallbackTs, pol_tracking: inner.final_pol_tracking }];
                    }
                }
            }
        }

        return [];
    }

    /** Clear all dataset points on the chart. */
    clear() {
        const datasets = this._chart ? this._chart.data.datasets : this._data.datasets;
        datasets.forEach(ds => {
            ds.data = [];
        });
        if (this._chart) {
            this._chart.update();
        }
    }

    /**
     * Replace chart datasets with a full polarization tracking time series.
     * @param {Array<{ts: number, pol_tracking?: Object, data?: Object}>} series
     * @returns {number} Number of samples loaded
     */
    loadSeries(series) {
        if (!this._chart) this.initialize();
        if (!Array.isArray(series) || series.length === 0) return 0;

        const datasets = this._chart ? this._chart.data.datasets : this._data.datasets;
        datasets.forEach(ds => {
            ds.data = [];
        });

        let loaded = 0;
        for (const item of series) {
            const ts = Number(item?.ts);
            const tracking = item?.pol_tracking || item?.data?.pol_tracking;
            if (!Number.isFinite(ts) || !tracking || typeof tracking !== 'object') continue;

            for (const [label, value] of Object.entries(tracking)) {
                const dataset = datasets.find(d => d.label === label);
                if (dataset && typeof value === 'number') {
                    dataset.data.push({ x: ts, y: value });
                }
            }
            loaded += 1;
        }

        if (this._chart) {
            this._chart.update();
        }
        return loaded;
    }

    /**
     * Load polarization tracking series from a calibration record (or array of records).
     * @param {Object|Object[]} calibData
     * @returns {boolean} True if series data was found and loaded
     */
    loadFromCalibration(calibData) {
        const series = PolTrackingChart.extractSeriesFromCalibration(calibData);
        if (series.length === 0) return false;
        return this.loadSeries(series) > 0;
    }

    /**
     * Query the backend DB for the calibration result (specific ID if provided, falling back
     * to the latest calibration result) and render its series on the chart.
     * @param {Object|null} [calib]
     * @returns {Promise<boolean>}
     */
    async queryAndLoad(calib = null) {
        if (!this._apiClient || typeof this._apiClient.getCalibrations !== 'function') {
            return calib ? this.loadFromCalibration(calib) : false;
        }

        const calId = calib && typeof calib === 'object' ? calib.id : (typeof calib === 'string' ? calib : null);
        try {
            if (calId) {
                const calData = await this._apiClient.getCalibrations({ calId });
                if (this.loadFromCalibration(calData)) {
                    return true;
                }
            }
            const lastData = await this._apiClient.getCalibrations({ last: true });
            return this.loadFromCalibration(lastData);
        } catch (err) {
            console.error('Error querying calibration result for polarization chart:', err?.message || err);
            return calib ? this.loadFromCalibration(calib) : false;
        }
    }

    /** Lazily initialize the Chart.js instance. */
    initialize() {
        if (this._chart) return;
        const ctx = document.getElementById(this._canvasId)?.getContext('2d');
        if (!ctx) return;
        this._chart = new Chart(ctx, {
            type: 'scatter',
            data: this._data,
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { position: 'top' },
                    annotation: {
                        annotations: {
                            errorThreshold: {
                                type: 'line',
                                yMin: 0.1,
                                yMax: 0.1,
                                borderColor: 'red',
                                borderWidth: 1,
                                borderDash: [6, 6]
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        type: 'linear',
                        title: { display: true, text: 'Time (s)' },
                        ticks: {
                            callback: function (value) {
                                const date = new Date(value * 1000);
                                return date.toLocaleTimeString([], { hour12: false });
                            }
                        }
                    },
                    y: {
                        title: { display: true, text: 'Error' },
                        min: 0,
                        suggestedMax: 0.25
                    }
                }
            }
        });
    }

    /**
     * Update the chart with new WebSocket data.
     * @param {Object} msg - Message payload with data.pol_tracking object
     */
    update(msg) {
        if (!this._chart) this.initialize();
        if (!msg?.ts || !msg.data?.pol_tracking) return;

        const timestamp = msg.ts;
        const entries = Object.entries(msg.data.pol_tracking);

        for (const [label, value] of entries) {
            const dataset = this._chart.data.datasets.find(d => d.label === label);
            if (dataset) {
                dataset.data.push({ x: timestamp, y: value });
                if (dataset.data.length > 200) {
                    dataset.data.shift();
                }
            }
        }

        this._chart.update();
    }

    /**
     * Open the polarization chart in a Bootstrap modal and query the DB for the stored result.
     * @param {Object|null} [calib] - Optional calibration record to query/display
     */
    openModal(calib = null) {
        if (!this._chart) this.initialize();
        if (calib) {
            this.loadFromCalibration(calib);
        }
        const modalEl = document.getElementById(this._modalId);
        if (modalEl) {
            new bootstrap.Modal(modalEl).show();
        }
        return this.queryAndLoad(calib);
    }
}
