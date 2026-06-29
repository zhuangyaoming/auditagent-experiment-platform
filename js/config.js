// Experiment configuration
const CONFIG = {
  phase1: {
    timePerCase: 12 * 60,
    caseCount: 10,
  },
  phase2: {
    independentTime: 40 * 60,
    aiAssistTime: 0,  // unlimited
    interviewTime: 10 * 60,
    caseCount: 2,
  },
  breakTime: 10 * 60,
  storageKeys: {
    participant: 'exp_participant',
    phase1Data: 'exp_phase1_data',
    phase2Data: 'exp_phase2_data',
    currentPhase: 'exp_current_phase',
    currentCase: 'exp_current_case',
    phase1Timings: 'exp_phase1_timings',
    phase2Timings: 'exp_phase2_timings',
    tabSwitches: 'exp_tab_switches',
    searchTerms: 'exp_search_terms',
  },
};

// Case display order — dynamically built from PHASE1_CASES data
window.PHASE1_ORDER = (typeof window.PHASE1_CASES !== 'undefined')
  ? window.PHASE1_CASES.map(function(c) { return c.id; })
  : [];

window.CASE_MAP = {};
if (typeof window.PHASE1_CASES !== 'undefined') {
  window.PHASE1_CASES.forEach(function(c) { window.CASE_MAP[c.id] = c; });
}
