// Phase 1: Two-Step Expert Evaluation — v5 (drawer ratings)

var currentCaseIndex = 0;
var currentStep = 1;
var step1Data = {};

(function init() {
  // Build case list from filtered selection (saved at login)
  var selected = Storage.load('exp_case_list', window.PHASE1_CASES || []);
  window.PHASE1_CASES = selected;
  window.PHASE1_ORDER = selected.map(function(c) { return c.id; });
  window.CASE_MAP = {};
  selected.forEach(function(c) { window.CASE_MAP[c.id] = c; });

  var savedCase = Storage.load(CONFIG.storageKeys.currentCase, 0);
  currentCaseIndex = Math.min(savedCase, window.PHASE1_ORDER.length - 1);
  buildLikertScales();
  loadCase(currentCaseIndex);
})();

function showNotice() {
  document.getElementById('intro-modal').style.display = 'flex';
}

function closeIntro() {
  document.getElementById('intro-modal').style.display = 'none';
  // Show metrics guide after intro (first time only)
  if (!Storage.load('exp_metrics_shown', false)) {
    document.getElementById('metrics-modal').style.display = 'flex';
  }
}

function showMetrics() {
  document.getElementById('metrics-modal').style.display = 'flex';
}

function closeMetrics() {
  document.getElementById('metrics-modal').style.display = 'none';
  Storage.save('exp_metrics_shown', true);
}

function buildLikertScales() {
  ['accuracy', 'completeness', 'actionability'].forEach(function (dim) {
    var container = document.getElementById('likert-' + dim);
    if (!container) return;
    for (var v = 1; v <= 5; v++) {
      var input = document.createElement('input');
      input.type = 'radio'; input.name = dim; input.value = v; input.id = dim + '-' + v;
      var label = document.createElement('label');
      label.htmlFor = dim + '-' + v; label.textContent = v;
      container.appendChild(input); container.appendChild(label);
    }
  });
}

function loadCase(index) {
  var caseId = window.PHASE1_ORDER[index];
  var caseData = window.CASE_MAP[caseId];
  if (!caseData) { alert('Case data not found: ' + caseId); return; }

  currentStep = 1;
  step1Data = {};

  document.getElementById('case-progress').textContent = 'Case ' + (index + 1) + ' / ' + window.PHASE1_ORDER.length;
  document.getElementById('phase-indicator').textContent =
    'Phase 1 · Step 1/2 盲审 · ' + caseData.id + ' (' + caseData.market + ')';

  // Step 1 visible
  document.getElementById('step1').style.display = 'block';
  document.getElementById('step2').style.display = 'none';

  // Show step 1 drawer content, hide step 2
  document.getElementById('drawer-step1').style.display = 'block';
  document.getElementById('drawer-step2').style.display = 'none';
  document.getElementById('drawer-title').textContent = 'Step 1/2 — Actionability';

  // Load content
  document.getElementById('case-background').innerHTML = caseData.caseBackground || '';
  document.getElementById('agent-output-step1').innerHTML = caseData.agentOutputHtml || '<p class="empty">No agent output</p>';
  document.getElementById('agent-output-step2').innerHTML = caseData.agentOutputHtml || '';

  // Reset ratings
  document.querySelectorAll('.likert input').forEach(function (r) { r.checked = false; });
  document.getElementById('notes-step1').value = '';
  document.getElementById('notes-step2').value = '';

  // Close drawer
  closeDrawer();

  Storage.save(CONFIG.storageKeys.currentCase, index);
}

// ---- Drawer ----

function toggleDrawer() {
  var drawer = document.getElementById('rating-drawer');
  var overlay = document.getElementById('drawer-overlay');
  if (drawer.classList.contains('open')) closeDrawer();
  else { drawer.classList.add('open'); overlay.classList.add('open'); }
}

function closeDrawer() {
  document.getElementById('rating-drawer').classList.remove('open');
  document.getElementById('drawer-overlay').classList.remove('open');
}

// ---- Step 1 → 2 ----

function submitStep1() {
  var rating = getRating('actionability');
  if (rating === 0) { alert('请完成 Actionability 评分后再提交。'); return; }
  document.getElementById('confirm-step').style.display = 'flex';
}

function closeStepConfirm() {
  document.getElementById('confirm-step').style.display = 'none';
}

function doSubmitStep1() {
  document.getElementById('confirm-step').style.display = 'none';

  step1Data = {
    actionability: getRating('actionability'),
    notesStep1: document.getElementById('notes-step1').value.trim(),
  };

  currentStep = 2;
  var caseData = window.CASE_MAP[window.PHASE1_ORDER[currentCaseIndex]];

  document.getElementById('step1').style.display = 'none';
  document.getElementById('step2').style.display = 'flex';
  document.getElementById('phase-indicator').textContent =
    'Phase 1 · Step 2/2 验证 · ' + caseData.id;

  // Switch drawer to step 2
  document.getElementById('drawer-step1').style.display = 'none';
  document.getElementById('drawer-step2').style.display = 'block';
  document.getElementById('drawer-title').textContent = 'Step 2/2 — Accuracy & Completeness';

  // Load PDF
  var viewer = document.getElementById('pdf-viewer-step2');
  var fb = document.getElementById('pdf-fallback-step2');
  if (caseData.pdfPath) {
    viewer.src = caseData.pdfPath; viewer.style.display = 'block'; fb.style.display = 'none';
  } else {
    viewer.style.display = 'none'; fb.style.display = 'block';
    fb.innerHTML = caseData.enforcementHtml || '<p>No enforcement document</p>';
  }

  closeDrawer();
}

// ---- Step 2 Submit ----

function submitStep2() {
  var allFilled = ['accuracy', 'completeness'].every(function (d) {
    return document.querySelector('input[name="' + d + '"]:checked');
  });
  if (!allFilled) { alert('请完成 Accuracy 和 Completeness 评分后再提交。'); return; }
  document.getElementById('confirm-submit').style.display = 'flex';
}

function closeSubmitConfirm() {
  document.getElementById('confirm-submit').style.display = 'none';
}

function doSubmitStep2() {
  document.getElementById('confirm-submit').style.display = 'none';

  var caseId = window.PHASE1_ORDER[currentCaseIndex];
  var ratings = {
    caseId: caseId,
    actionability: step1Data.actionability,
    accuracy: getRating('accuracy'),
    completeness: getRating('completeness'),
    notesStep1: step1Data.notesStep1,
    notesStep2: document.getElementById('notes-step2').value.trim(),
    submittedAt: new Date().toISOString(),
  };

  var allRatings = Storage.load(CONFIG.storageKeys.phase1Data, []);
  allRatings.push(ratings);
  Storage.save(CONFIG.storageKeys.phase1Data, allRatings);

  document.getElementById('pdf-viewer-step2').src = '';

  if (currentCaseIndex + 1 >= window.PHASE1_ORDER.length) {
    finishPhase1();
  } else {
    currentCaseIndex++;
    loadCase(currentCaseIndex);
  }
}

function getRating(dim) {
  var checked = document.querySelector('input[name="' + dim + '"]:checked');
  return checked ? parseInt(checked.value) : 0;
}

function finishPhase1() {
  Storage.save(CONFIG.storageKeys.currentPhase, 'break');
  document.body.innerHTML =
    '<div class="stage-transition">' +
    '<h2>Phase 1 完成</h2>' +
    '<p>全部 ' + window.PHASE1_ORDER.length + ' 个 case 评估完成。</p>' +
    '<button class="btn btn-primary" onclick="startPhase2()">进入 Phase 2</button>' +
    '</div>';
}

function startPhase2() {
  Storage.save(CONFIG.storageKeys.currentPhase, 'phase2');
  Storage.save(CONFIG.storageKeys.currentCase, 0);
  window.location.href = 'phase2.html';
}
