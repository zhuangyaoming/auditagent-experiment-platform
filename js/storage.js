// localStorage persistence and data export

const Storage = {
  save(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (e) {
      console.warn('localStorage write failed:', e);
    }
  },

  load(key, fallback = null) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  },

  remove(key) {
    localStorage.removeItem(key);
  },

  /** Record a tab switch event for Phase 1 analytics */
  logTabSwitch(caseId, fromTab, toTab, elapsedSec) {
    const switches = this.load(CONFIG.storageKeys.tabSwitches, []);
    switches.push({ caseId, from: fromTab, to: toTab, elapsedSec, timestamp: Date.now() });
    this.save(CONFIG.storageKeys.tabSwitches, switches);
  },

  /** Record a search term for Phase 2 analytics */
  logSearch(caseId, term, elapsedSec) {
    const terms = this.load(CONFIG.storageKeys.searchTerms, []);
    terms.push({ caseId, term, elapsedSec, timestamp: Date.now() });
    this.save(CONFIG.storageKeys.searchTerms, terms);
  },

  /** Export all experiment data as downloadable JSON */
  exportAll() {
    const participant = this.load(CONFIG.storageKeys.participant, {});
    const phase1 = this.load(CONFIG.storageKeys.phase1Data, []);
    const phase2 = this.load(CONFIG.storageKeys.phase2Data, []);
    const phase1Timings = this.load(CONFIG.storageKeys.phase1Timings, []);
    const phase2Timings = this.load(CONFIG.storageKeys.phase2Timings, []);
    const tabSwitches = this.load(CONFIG.storageKeys.tabSwitches, []);
    const searchTerms = this.load(CONFIG.storageKeys.searchTerms, []);

    const exportData = {
      participant,
      exportedAt: new Date().toISOString(),
      phase1: { ratings: phase1, timings: phase1Timings, tabSwitches },
      phase2: { findings: phase2, timings: phase2Timings, searchTerms },
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `experiment_${participant.id || 'unknown'}_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return exportData;
  },

  /** Clear all experiment data */
  clearAll() {
    Object.values(CONFIG.storageKeys).forEach(k => this.remove(k));
  },
};
