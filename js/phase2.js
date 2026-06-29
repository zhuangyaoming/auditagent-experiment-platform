// 审计实验 — Stage 1 (独立审查) + Stage 2 (人机协作 Accept/Reject/Merge/Extend)

var CASE_LIST = [];
(function () {
  var src = window.PHASE2_CASES || {};
  // CN first, then US
  (src.cn || []).forEach(function (c) { c._market = 'cn'; CASE_LIST.push(c); });
  (src.us || []).forEach(function (c) { c._market = 'us'; CASE_LIST.push(c); });
})();

var currentIdx = 0;
var stage = 1; // 1 or 2
var timer = null;
var findings = [];       // Stage 1: [{riskName, account, evidence}]
var aiEvaluations = [];  // Stage 2 Step A: [{riskIndex, verdict:"accept"|"reject", reason:""}]
var extendFindings = []; // Stage 2 Step C: [{riskName, account, evidence}]
var stage1Elapsed = 0;

// ---- Init ----
(function init() {
  if (CASE_LIST.length === 0) {
    document.body.innerHTML = '<div class="landing"><h1>数据未加载</h1><p>请检查 user_data/experiment2/。</p></div>';
    return;
  }
  var si = Storage.load(CONFIG.storageKeys.currentCase, 0);
  currentIdx = Math.min(si, CASE_LIST.length - 1);
  document.getElementById('casebg-content').innerHTML = CASE_LIST[0].caseBackground || '<p>无背景信息</p>';
  // First visit: show intro → casebg → loadCase. Repeat: start directly.
  if (!Storage.load('exp_casebg_shown', false)) {
    document.getElementById('intro-modal').style.display = 'flex';
  } else {
    loadCase(currentIdx);
  }
})();

function showNotice() { document.getElementById('intro-modal').style.display = 'flex'; }
function closeIntro() {
  document.getElementById('intro-modal').style.display = 'none';
  if (!Storage.load('exp_casebg_shown', false)) {
    document.getElementById('casebg-modal').style.display = 'flex';
  }
  // NEVER call loadCase here — only closeCaseBg starts the experiment
}
function showCaseBg() { document.getElementById('casebg-modal').style.display = 'flex'; }
function closeCaseBg() {
  document.getElementById('casebg-modal').style.display = 'none';
  // Only auto-start experiment on first visit, not on re-open
  if (!Storage.load('exp_casebg_shown', false)) {
    Storage.save('exp_casebg_shown', true);
    loadCase(currentIdx);
  }
}

function closeConfirm(id) { document.getElementById(id).style.display = 'none'; }

// ---- Load Case ----
function loadCase(idx) {
  var c = CASE_LIST[idx];
  stage = 1;
  findings = [];
  aiEvaluations = [];
  extendFindings = [];
  stage1Elapsed = 0;

  document.getElementById('case-progress').textContent = 'Case ' + (idx + 1) + ' / ' + CASE_LIST.length;
  document.getElementById('phase-indicator').textContent = '审计实验 — 独立分析 · ' + c.id;

  // Update casebg modal content for current case
  document.getElementById('casebg-content').innerHTML = c.caseBackground || '<p>无背景信息</p>';

  // Left: reports
  document.getElementById('report-display').innerHTML = c.reportDisplayHtml || '<p>No reports</p>';

  // Agent output (blurred)
  document.getElementById('p2-agent-content').innerHTML = c.agentOutputHtml || '<p class="empty">No output</p>';
  document.getElementById('p2-agent-blur').classList.add('active');

  // Stages
  document.getElementById('stage1').style.display = 'block';
  document.getElementById('stage2').style.display = 'none';

  // Clear
  document.getElementById('findings-container').innerHTML = '';
  document.getElementById('ai-review-list').innerHTML = '';
  document.getElementById('extend-container').innerHTML = '';
  document.getElementById('finding-count').textContent = '0';
  addFinding();

  if (timer) timer.destroy();
  timer = new ExperimentTimer(CONFIG.phase2.independentTime, null, onTimerExpire);
  timer.start();
  // Auto-show case background for each new case
  document.getElementById('casebg-modal').style.display = 'flex';
  Storage.save(CONFIG.storageKeys.currentCase, idx);
}

function onTimerExpire() { if (stage === 1) doStage2(); }

// ============ STAGE 1 ============

function addFinding() {
  if (stage !== 1) return;
  var i = findings.length;
  findings.push({ riskName: '', account: '', evidence: '' });
  var div = document.createElement('div');
  div.className = 'struct-finding';
  div.id = 'finding-' + i;
  div.innerHTML =
    '<div class="sf-header">' +
    '<span class="sf-number">风险 ' + (i + 1) + '</span>' +
    '<button class="btn" style="padding:2px 8px;font-size:12px;color:#dc2626;" onclick="removeFinding(' + i + ')">删除</button>' +
    '</div>' +
    '<input type="text" placeholder="风险名称（如：收入虚增、在建工程未转固）" onchange="updateF(' + i + ',\'riskName\',this.value)">' +
    '<div class="sf-row">' +
    '<input type="text" placeholder="涉及的会计科目" onchange="updateF(' + i + ',\'account\',this.value)">' +
    '</div>' +
    '<textarea placeholder="简要证据（引用报告中的具体数据或趋势）" onchange="updateF(' + i + ',\'evidence\',this.value)"></textarea>';
  document.getElementById('findings-container').appendChild(div);
  updateFindingCount();
}

function updateF(i, field, val) { if (findings[i]) findings[i][field] = val; }

function removeFinding(i) {
  findings.splice(i, 1);
  rebuildS1(); updateFindingCount();
}

function updateFindingCount() { document.getElementById('finding-count').textContent = findings.length; }

function rebuildS1() {
  var container = document.getElementById('findings-container');
  container.innerHTML = '';
  findings.forEach(function (f, i) {
    var div = document.createElement('div');
    div.className = 'struct-finding';
    div.innerHTML =
      '<div class="sf-header"><span class="sf-number">风险 ' + (i + 1) + '</span></div>' +
      '<input type="text" value="' + (f.riskName || '') + '" readonly>' +
      '<input type="text" value="' + (f.account || '') + '" readonly>' +
      '<textarea readonly>' + (f.evidence || '') + '</textarea>';
    container.appendChild(div);
  });
}

function confirmStage1Done() { document.getElementById('confirm-stage1').style.display = 'flex'; }

// ============ STAGE 2 ============

function doStage2() {
  document.getElementById('confirm-stage1').style.display = 'none';
  if (timer) { stage1Elapsed = timer.getElapsed(); timer.destroy(); }
  stage = 2;

  var c = CASE_LIST[currentIdx];
  document.getElementById('phase-indicator').textContent = '审计实验 — 人机协作 · ' + c.id;

  // Unblur
  var blur = document.getElementById('p2-agent-blur');
  blur.classList.add('fading');
  setTimeout(function () { blur.classList.remove('active'); blur.classList.remove('fading'); }, 400);

  // Lock Stage 1 findings
  rebuildS1();

  // Switch UI
  document.getElementById('stage1').style.display = 'none';
  document.getElementById('stage2').style.display = 'block';
  document.getElementById('timer-display').textContent = '∞';

  // Start at Step A
  goStep('a');
  buildAIReview();
}

function goStep(step) {
  // Validate before leaving Step A
  if (step !== 'a') {
    var allDone = aiEvaluations.length === 0 || aiEvaluations.every(function (e) { return e.verdict; });
    if (!allDone) { alert('请先完成 Step A：对所有 AI 风险做出 Accept 或 Reject 判断。'); return; }
  }
  // Validate before leaving Step B
  if (step === 'c') {
    var accepted = aiEvaluations.filter(function (e) { return e.verdict === 'accept'; });
    var allMerged = accepted.length === 0 || accepted.every(function (e) { return e._mergeAI || (typeof e._mergeHuman === 'number' && e._mergeHuman >= 0); });
    if (!allMerged) { alert('请先完成 Step B：对所有被接受的 AI 风险标记为「AI 增量覆盖」或选择重合的发现（需选定具体编号）。'); return; }
  }
  document.getElementById('s2-eval').style.display = (step === 'a') ? 'block' : 'none';
  document.getElementById('s2-merge').style.display = (step === 'b') ? 'block' : 'none';
  document.getElementById('s2-extend').style.display = (step === 'c') ? 'block' : 'none';
  if (step === 'b') buildMergeTable();
}

function buildAIReview() {
  var c = CASE_LIST[currentIdx];
  var raw = c.agentOutputHtml || '';
  // Parse risk titles from agent HTML
  var titles = [];
  var evStarts = [];
  var idx = raw.indexOf('risk-title');
  while (idx !== -1) {
    var end = raw.indexOf('</div>', idx);
    if (end === -1) break;
    var seg = raw.substring(idx, end);
    var m = seg.match(/Risk \d+: ([^<]+)/);
    if (m) titles.push(m[1].trim());
    idx = raw.indexOf('risk-title', end);
  }

  if (titles.length === 0) {
    document.getElementById('ai-review-list').innerHTML = '<p style="color:#9ca3af;">AI 未产出风险分析。</p>';
    return;
  }

  // Initialize evaluations if empty
  if (aiEvaluations.length === 0) {
    titles.forEach(function (t, i) {
      aiEvaluations.push({ riskIndex: i, title: t, verdict: '', reason: '' });
    });
  }

  var html = '';
  aiEvaluations.forEach(function (ev, i) {
    html += '<div class="risk-review-item">' +
      '<div class="rr-header"><span class="rr-title">AI 风险 ' + (i + 1) + ': ' + ev.title + '</span></div>' +
      '<div class="rr-actions">' +
      '<button class="rr-btn accept' + (ev.verdict === 'accept' ? ' selected' : '') + '" onclick="setVerdict(' + i + ',\'accept\')">✓ Accept</button>' +
      '<button class="rr-btn reject' + (ev.verdict === 'reject' ? ' selected' : '') + '" onclick="setVerdict(' + i + ',\'reject\')">✗ Reject</button>' +
      '<span class="rr-reason"><input type="text" placeholder="Accept/Reject 理由" value="' + (ev.reason || '') + '" onchange="aiEvaluations[' + i + '].reason=this.value"></span>' +
      '</div></div>';
  });
  document.getElementById('ai-review-list').innerHTML = html;
}

function setVerdict(i, v) {
  aiEvaluations[i].verdict = v;
  buildAIReview();
  buildMergeTable();
}

function buildMergeTable() {
  var humanItems = findings.filter(function (f) { return f.riskName; });
  var acceptedAI = aiEvaluations.filter(function (e) { return e.verdict === 'accept'; });

  // Human table (read-only)
  var hh = '<table class="mt"><thead><tr><th>#</th><th>风险名称</th><th>科目</th><th>证据</th></tr></thead><tbody>';
  if (humanItems.length === 0) {
    hh += '<tr><td colspan="4" style="color:#9ca3af;">未记录任何发现</td></tr>';
  } else {
    humanItems.forEach(function (f, i) {
      hh += '<tr><td>' + (i + 1) + '</td><td><strong>' + f.riskName + '</strong></td><td>' + (f.account || '') + '</td><td style="font-size:12px;">' + (f.evidence || '').substring(0, 80) + '</td></tr>';
    });
  }
  hh += '</tbody></table>';
  document.getElementById('merge-human-table').innerHTML = hh;

  // AI table (interactive)
  var ah = '<table class="mt"><thead><tr><th>AI 风险</th><th>操作</th></tr></thead><tbody>';
  if (acceptedAI.length === 0) {
    ah += '<tr><td colspan="2" style="color:#9ca3af;">无被接受的 AI 风险</td></tr>';
  } else {
    acceptedAI.forEach(function (ev) {
      var origIdx = aiEvaluations.indexOf(ev);
      var mAI = ev._mergeAI || false;       // boolean: marked as AI-new
      var mOv = (ev._mergeHuman !== undefined); // boolean: marked as overlap (even if humanIdx=0)

      ah += '<tr><td><strong>' + ev.title + '</strong></td><td style="white-space:nowrap;">';

      // AI 新增 button
      var nc = mAI ? 'rr-btn accept selected' : 'rr-btn accept';
      ah += '<button class="' + nc + '" onclick="setMergeAI(' + origIdx + ')">AI 增量覆盖</button> ';

      // 与我的发现重合 button
      var oc = mOv ? 'rr-btn reject selected' : 'rr-btn reject';
      ah += '<button class="' + oc + '" onclick="setMergeOv(' + origIdx + ')">与我的发现重合</button>';

      if (mOv) {
        ah += ' → 选择：';
        humanItems.forEach(function (h, hi) {
          var sc = (ev._mergeHuman === hi) ? 'rr-btn accept selected' : 'rr-btn accept';
          ah += '<button class="' + sc + '" style="padding:3px 10px;font-size:11px;margin-left:3px;" onclick="setMergePick(' + origIdx + ',' + hi + ')">#' + (hi + 1) + '</button>';
        });
      }

      ah += '</td></tr>';
    });
  }
  ah += '</tbody></table>';
  document.getElementById('merge-ai-table').innerHTML = ah;
}

function setMergeAI(idx) { aiEvaluations[idx]._mergeAI = true; delete aiEvaluations[idx]._mergeHuman; buildMergeTable(); }
function setMergeOv(idx) { aiEvaluations[idx]._mergeHuman = -1; delete aiEvaluations[idx]._mergeAI; buildMergeTable(); }
function setMergePick(idx, hi) { aiEvaluations[idx]._mergeHuman = hi; delete aiEvaluations[idx]._mergeAI; buildMergeTable(); }

function addExtend() {
  var i = extendFindings.length;
  extendFindings.push({ riskName: '', account: '', evidence: '' });
  var div = document.createElement('div');
  div.className = 'struct-finding';
  div.id = 'ext-' + i;
  div.innerHTML =
    '<div class="sf-header"><span class="sf-number">⭐ 审计推演 ' + (i + 1) + '</span><button class="btn" style="padding:2px 8px;font-size:12px;color:#dc2626;" onclick="removeExtend(' + i + ')">删除</button></div>' +
    '<input type="text" placeholder="风险名称" onchange="extendFindings[' + i + '].riskName=this.value">' +
    '<input type="text" placeholder="涉及科目" onchange="extendFindings[' + i + '].account=this.value">' +
    '<textarea placeholder="证据" onchange="extendFindings[' + i + '].evidence=this.value"></textarea>';
  document.getElementById('extend-container').appendChild(div);
}

function removeExtend(i) { extendFindings.splice(i, 1); document.getElementById('ext-' + i).remove(); }

// ---- Submit ----

function confirmFinish() {
  // Step A: all must have verdict
  if (aiEvaluations.length > 0 && aiEvaluations.some(function (e) { return !e.verdict; })) {
    alert('Step A 未完成：请对所有 AI 风险做出 Accept 或 Reject 判断。'); return;
  }
  // Step B: all accepted must have merge
  var accepted = aiEvaluations.filter(function (e) { return e.verdict === 'accept'; });
  if (accepted.length > 0 && accepted.some(function (e) { return !e._mergeAI && !(typeof e._mergeHuman === 'number' && e._mergeHuman >= 0); })) {
    alert('Step B 未完成：请对所有被接受的 AI 风险标记为「AI 增量覆盖」或选择重合的发现（需选定具体编号）。'); return;
  }
  // Step C: optional, no validation
  document.getElementById('confirm-finish').style.display = 'flex';
}

function doFinish() {
  document.getElementById('confirm-finish').style.display = 'none';

  var c = CASE_LIST[currentIdx];
  var validHuman = findings.filter(function (f) { return f.riskName; });
  var validExt = extendFindings.filter(function (f) { return f.riskName; });
  var nAccepted = aiEvaluations.filter(function (e) { return e.verdict === 'accept'; }).length;
  var nRejected = aiEvaluations.filter(function (e) { return e.verdict === 'reject'; }).length;

  var result = {
    caseId: c.id,
    stage: { human: validHuman, aiEvaluations: aiEvaluations, extend: validExt },
    counts: { human: validHuman.length, aiAccepted: nAccepted, aiRejected: nRejected, extend: validExt.length },
    stage1Elapsed: stage1Elapsed,
    submittedAt: new Date().toISOString(),
  };

  var all = Storage.load(CONFIG.storageKeys.phase2Data, []);
  all.push(result);
  Storage.save(CONFIG.storageKeys.phase2Data, all);

  if (currentIdx + 1 >= CASE_LIST.length) {
    finishAll();
  } else {
    currentIdx++;
    loadCase(currentIdx);
  }
}

function finishAll() {
  Storage.save(CONFIG.storageKeys.currentPhase, 'done');
  document.body.innerHTML =
    '<div class="stage-transition"><h2>实验完成</h2><p>感谢你的参与！</p>' +
    '<button class="btn btn-primary" onclick="Storage.exportAll()" style="margin-top:20px;">📥 导出实验数据并发送给实验员</button></div>';
}
