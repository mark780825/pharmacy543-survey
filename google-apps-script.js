/**
 * Google Apps Script - 藥師決策卡問卷 → Google Sheets＋寄試閱包
 *
 * 使用方式：
 * 1. 開啟 Google Sheets（新建或使用既有的「藥師決策卡問卷」試算表）
 * 2. 點選「擴充功能」→「Apps Script」
 * 3. 將此程式碼貼入 Code.gs
 * 4. 點選「部署」→「新增部署作業」
 *    - 類型選擇「網頁應用程式」
 *    - 執行身分：「我」
 *    - 存取權限：「所有人」
 * 5. 複製部署後的 Web App URL
 * 6. 將 URL 貼到 index.html 中的 GOOGLE_SHEET_URL 變數
 *
 * 試閱包寄信（2026-12-04 起）：
 * - 寄件人是擁有這份試算表的 Google 帳號（執行身分「我」），顯示名稱「社區藥局的五四三」。
 * - 第一次貼上後，先在編輯器上方選 setupTrialPack 按「執行」一次：把試閱包 PDF 存進雲端硬碟，並寄一封測試信給自己。
 * - 之後改版：「部署」→「管理部署作業」→ 編輯（鉛筆）→ 版本選「新版本」→ 部署。網址不變。
 * - 一般 Gmail 帳號每天最多寄給 100 人；用完的記「未寄出」，隔天跑 sendBackfill 補寄。
 */

var TRIAL_PACK_SOURCE_URL = 'https://mark780825.github.io/pharmacy543-survey/omega3-tg-trial-pack.pdf';
var TRIAL_PACK_FILE_KEY = 'TRIAL_PACK_FILE_ID';
var TRIAL_PACK_NAME = '藥師決策卡試閱包-Omega-3降三酸甘油脂.pdf';
var SENDER_NAME = '社區藥局的五四三';
var STATUS_COL = 19;  // S 欄：試閱包寄出
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

var MAIL_SUBJECT = '你的藥師決策卡試閱包（Omega-3 降三酸甘油脂）';
var MAIL_BODY = [
  '你好：',
  '',
  '謝謝你填寫「藥師決策卡 需求問卷」。',
  '',
  '試閱包在附件：Omega-3 降三酸甘油脂的主題共用頁＋五張臨櫃情境卡（PDF，7 頁）。',
  '手機上點附件就能開，也可以存到雲端硬碟，或在電腦上打開這封信下載。',
  '',
  '追蹤「社區藥局的五四三」（FB、IG、Threads），可以看到決策卡的最新進度。',
  '這封信是因為你在問卷留了 email 才寄出；有任何問題，直接回覆這封信就好。',
  '',
  '鄭任翔藥師',
  '社區藥局的五四三'
].join('\n');

// 處理 POST 請求
function doPost(e) {
  try {
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
    var data = JSON.parse(e.postData.contents);

    // 如果是第一次（沒有標題列），先加入標題
    if (sheet.getLastRow() === 0) {
      sheet.appendRow([
        'Q1. 你目前的身分最接近下列哪一項？（單選）',
        'Q2. 你的執業年資大約是？（單選）',
        'Q3. 以下哪些情境，最常讓你在第一線感到卡住？（選 3 項）',
        'Q4. 在這些情境中，你現在通常怎麼處理？（單選）',
        'Q5. 以下哪些健康主題，是你在第一線實際最常遇到、也最容易卡住的？（選 3 項）',
        'Q6. 當遇到需要查詢時，您主要會採用哪種方式？（單選）',
        'Q7. 如果有一套「決策卡」，你最希望它幫你做到什麼？（選 2 項）',
        'Q8. 你最不能接受的，是以下哪一種狀況？（單選）',
        'Q9. 你過去在查詢過程或使用任何決策工具時，您遇過哪些困擾或期望改進的地方？（歡迎自由填寫）',
        'Q10. 如果未來開放「限量早鳥測試訂閱」，以下哪一種「藥師決策卡方案」最接近你會考慮的選項？（單選）',
        'Q11. 是否願意留下email聯絡方式，以便收到後續通知？',
        'Q12. 是否願意收到藥師決策卡的測試／更新通知？',
        'Q13. 如果你願意，請用一句話告訴我：「你最希望『藥師決策卡』幫你解決的第一線困擾是什麼？」',
        'Submitted At',
        'Token',
        'utm_source',
        'utm_campaign',
        'utm_content',
        '試閱包寄出'
      ]);
    }
    ensureStatusHeader(sheet);

    // 先寄信再寫入，寄出狀態跟著同一列寫進 S 欄（寄信失敗也照樣寫入回覆）
    var email = String(data.q11 || '').trim();
    var status = email ? sendTrialPack(email) : '';

    // 寫入資料列
    sheet.appendRow([
      data.q1  || '',
      data.q2  || '',
      data.q3  || '',
      data.q4  || '',
      data.q5  || '',
      data.q6  || '',
      data.q7  || '',
      data.q8  || '',
      data.q9  || '',
      data.q10 || '',
      data.q11 || '',
      data.q12 || '',
      data.q13 || '',
      data.submittedAt || '',
      data.token || '',
      safeCell(data.utm_source),
      safeCell(data.utm_campaign),
      safeCell(data.utm_content),
      status
    ]);

    return ContentService
      .createTextOutput(JSON.stringify({ status: 'success' }))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    return ContentService
      .createTextOutput(JSON.stringify({ status: 'error', message: error.toString() }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
// UTM 開頭是 = + - @ 時加 '，避免被當成公式
function safeCell(value) {
  var text = String(value || '').slice(0, 100);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}
// 處理 GET 請求（可選，用於測試）
function doGet(e) {
  return ContentService
    .createTextOutput('藥師決策卡問卷 API 運作中！')
    .setMimeType(ContentService.MimeType.TEXT);
}

// ===== 試閱包寄信 =====

// 寄一封試閱包，回傳要寫進 S 欄的狀態；不丟例外
function sendTrialPack(email) {
  if (!EMAIL_RE.test(email)) return '未寄出：email 格式不對';
  try {
    if (MailApp.getRemainingDailyQuota() < 1) return '未寄出：今日寄信額度用完';
    MailApp.sendEmail({
      to: email,
      subject: MAIL_SUBJECT,
      body: MAIL_BODY,
      name: SENDER_NAME,
      attachments: [getTrialPackBlob()]
    });
    return '已寄出 ' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
  } catch (err) {
    return '寄送失敗：' + String(err).slice(0, 80);
  }
}

function getTrialPackBlob() {
  var id = PropertiesService.getScriptProperties().getProperty(TRIAL_PACK_FILE_KEY);
  if (!id) throw new Error('還沒執行 setupTrialPack');
  return DriveApp.getFileById(id).getBlob().setName(TRIAL_PACK_NAME);
}

function ensureStatusHeader(sheet) {
  if (sheet.getLastRow() >= 1 && !sheet.getRange(1, STATUS_COL).getValue()) {
    sheet.getRange(1, STATUS_COL).setValue('試閱包寄出');
  }
}

// 第一次手動執行一次：把試閱包 PDF 存進雲端硬碟，再寄一封測試信給自己
function setupTrialPack() {
  var res = UrlFetchApp.fetch(TRIAL_PACK_SOURCE_URL, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('下載試閱包失敗：HTTP ' + res.getResponseCode());
  var blob = res.getBlob().setName(TRIAL_PACK_NAME);
  if (blob.getContentType() !== 'application/pdf') throw new Error('下載到的不是 PDF：' + blob.getContentType());
  var file = DriveApp.createFile(blob);
  PropertiesService.getScriptProperties().setProperty(TRIAL_PACK_FILE_KEY, file.getId());
  Logger.log('試閱包已存進雲端硬碟：' + file.getName() + '（' + file.getSize() + ' bytes）');
  var me = Session.getEffectiveUser().getEmail();
  Logger.log('測試信：' + sendTrialPack(me));
  Logger.log('今天還能寄給 ' + MailApp.getRemainingDailyQuota() + ' 人');
}

// ===== 補寄（手動執行）=====
// 對象（同一個 email 只寄一次；額度用完就停，剩下的隔天再跑一次）：
// - Q11 有 email、Q12 同意通知、S 欄還空著的列（2026-10-12 定的「之前同意通知的人也寄試閱卡」）
// - S 欄是「未寄出：今日寄信額度用完」或「寄送失敗」的列

function previewBackfill() {
  Logger.log('會補寄 ' + backfillTargets_().length + ' 個 email（只算數量，沒有寄出）');
}

function sendBackfill() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  ensureStatusHeader(sheet);
  var sent = 0, left = 0;
  backfillTargets_().forEach(function (t) {
    if (MailApp.getRemainingDailyQuota() < 1) { left++; return; }
    var status = sendTrialPack(t.email) + '（補寄）';
    t.rows.forEach(function (r) { sheet.getRange(r, STATUS_COL).setValue(status); });
    if (status.indexOf('已寄出') === 0) sent++;
  });
  Logger.log('補寄完成：寄出 ' + sent + ' 個 email；額度不夠、明天再跑的還有 ' + left + ' 個');
}

function backfillTargets_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var values = sheet.getRange(2, 1, last - 1, STATUS_COL).getValues();
  var byEmail = {}, order = [];
  values.forEach(function (row, i) {
    var email = String(row[10] || '').trim();   // K 欄 Q11
    var agreed = String(row[11] || '').trim();  // L 欄 Q12
    var status = String(row[STATUS_COL - 1] || '').trim();
    var retry = status.indexOf('未寄出：今日') === 0 || status.indexOf('寄送失敗') === 0;
    if (!EMAIL_RE.test(email) || !(retry || (!status && agreed))) return;
    var key = email.toLowerCase();
    if (!byEmail[key]) { byEmail[key] = { email: email, rows: [] }; order.push(key); }
    byEmail[key].rows.push(i + 2);
  });
  return order.map(function (k) { return byEmail[k]; });
}
