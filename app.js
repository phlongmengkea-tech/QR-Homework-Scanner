/* =====================================
   1. GOOGLE APPS SCRIPT API
===================================== */

// បន្ទាប់ពី Deploy Google Apps Script
// សូមដាក់ URL ដែលបញ្ចប់ដោយ /exec នៅទីនេះ

const API_URL = 'https://script.google.com/macros/s/AKfycbzdHllBiLiV5sMX8BaB-wY0-gLSv-asYr90E3itdXK2cCChd76H3melSdggyi4CNqV8/exec';


/* =====================================
   2. GLOBAL VARIABLES
===================================== */

let html5QrCode = null;
let isScanning = false;
let isProcessing = false;

// Prevent the same student QR from being submitted repeatedly in this session.
const processedStudentIds = new Set();


/* =====================================
   3. JSONP API REQUEST
===================================== */

function callAPI(params) {
  return new Promise((resolve, reject) => {

    if (!API_URL || API_URL.includes('PASTE_YOUR')) {
      reject(new Error('សូមដាក់ Google Apps Script URL ជាមុនសិន'));
      return;
    }

    const callbackName =
      'qrCallback_' + Date.now() + '_' + Math.floor(Math.random() * 10000);

    const script = document.createElement('script');

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('ការភ្ជាប់ទៅ Server ចំណាយពេលយូរ។ សូមសាកល្បងម្ដងទៀត។'));
    }, 15000);

    function cleanup() {
      clearTimeout(timeout);
      delete window[callbackName];
      script.remove();
    }

    window[callbackName] = function(data) {
      cleanup();
      resolve(data);
    };

    const query = new URLSearchParams({
      ...params,
      callback: callbackName
    });

    script.src = API_URL + '?' + query.toString();

    script.onerror = function() {
      cleanup();
      reject(new Error('មិនអាចភ្ជាប់ទៅ Google Apps Script បានទេ'));
    };

    document.body.appendChild(script);
  });
}


/* =====================================
   4. DISPLAY MESSAGE
===================================== */

function showMessage(message, success = true) {

  const box = document.getElementById('resultBox');

  box.style.display = 'block';

  box.className = success
    ? 'result-box mt-3 alert alert-success'
    : 'result-box mt-3 alert alert-danger';

  box.textContent = message;
}


/* =====================================
   5. NORMALIZE QR VALUE
===================================== */

function normalizeQR(value) {
  return String(value || '')
    .trim()
    .replace(/^HW:/i, '')
    .trim()
    .toUpperCase();
}


/* =====================================
   6. SCAN STUDENT
===================================== */

async function scanStudent(rawValue) {

  if (isProcessing) return;

  const studentId = normalizeQR(rawValue);
  const topic = document.getElementById('topic').value.trim();

  if (!studentId) {
    showMessage('មិនមានលេខសម្គាល់សិស្សទេ', false);
    return;
  }

  if (!topic) {
    showMessage('សូមបញ្ចូលមុខវិជ្ជា ឬប្រធានបទជាមុនសិន', false);
    return;
  }

  isProcessing = true;

  try {

    showMessage('កំពុងកត់ត្រា...', true);

    const result = await callAPI({
      action: 'scan',
      studentId: studentId,
      topic: topic
    });

    if (result && result.ok) {

      showMessage(
  (result.full_name || result.studentName || studentId) + ' បានកត់ត្រាជោគជ័យ',
  true
);
      document.getElementById('manualId').value = '';

      // Do not submit this student's QR again during the current session.
      processedStudentIds.add(studentId);

      await loadSummary();

    } else {

      showMessage(
        result && result.message
          ? result.message
          : 'មិនអាចកត់ត្រាបានទេ',
        false
      );
    }

  } catch (error) {

    showMessage(error.message, false);

  } finally {

    isProcessing = false;
  }
}


/* =====================================
   7. MANUAL INPUT
===================================== */

function submitManual() {

  const value = document.getElementById('manualId').value.trim();

  if (!value) {
    showMessage('សូមបញ្ចូលលេខសម្គាល់សិស្ស', false);
    return;
  }

  scanStudent(value);
}


/* =====================================
   8. START CAMERA
===================================== */

async function startScanner() {

  if (isScanning) return;

  try {

    if (!html5QrCode) {
      html5QrCode = new Html5Qrcode('reader');
    }

    await html5QrCode.start(
      { facingMode: 'environment' },
      {
        fps: 10,
        qrbox: { width: 230, height: 230 }
      },

      async (decodedText) => {

        if (isProcessing) return;

        const studentId = normalizeQR(decodedText);

        // Skip QR codes already recorded in this browser session.
        if (processedStudentIds.has(studentId)) return;

        // Keep the camera running while recording so the next student can scan.
        await scanStudent(decodedText);
      },

      () => {}

    );

    isScanning = true;

    document.getElementById('startBtn').disabled = true;
    document.getElementById('stopBtn').disabled = false;

    showMessage('កាមេរ៉ាបានបើករួចរាល់។ សូមស្គែន QR Code ជាបន្តបន្ទាប់។', true);

  } catch (error) {

    showMessage(
      'មិនអាចបើកកាមេរ៉ាបានទេ។ សូមពិនិត្យការអនុញ្ញាតប្រើកាមេរ៉ា។',
      false
    );
  }
}


/* =====================================
   9. STOP CAMERA
===================================== */

async function stopScanner() {

  if (!html5QrCode || !isScanning) return;

  try {

    await html5QrCode.stop();
    isScanning = false;

    document.getElementById('startBtn').disabled = false;
    document.getElementById('stopBtn').disabled = true;

  } catch (error) {

    console.error(error);
  }
}


/* =====================================
   10. LOAD TODAY SUMMARY
===================================== */

async function loadSummary() {

  try {

    const result = await callAPI({
      action: 'summary'
    });

    if (!result || !result.ok) {
      throw new Error('មិនអាចផ្ទុកទិន្នន័យបានទេ');
    }

    document.getElementById('totalToday').textContent =
      result.total || 0;

    document.getElementById('todayDate').textContent =
      result.date || '';

    const tbody = document.getElementById('recordsBody');

    tbody.innerHTML = '';

    const records = result.records || [];

    if (records.length === 0) {

      tbody.innerHTML = `
        <tr>
          <td colspan="5" class="text-center text-muted">
            មិនទាន់មានកំណត់ត្រាថ្ងៃនេះទេ
          </td>
        </tr>
      `;

      return;
    }

    records.forEach((record, index) => {

      const tr = document.createElement('tr');

      const values = [
        index + 1,
        record.student_id || '',
        record.full_name || '',
        record.subject_or_topic || '',
        record.status || 'បានប្រគល់'
      ];

      values.forEach(value => {

        const td = document.createElement('td');
        td.textContent = value;
        tr.appendChild(td);

      });

      tbody.appendChild(tr);
    });

  } catch (error) {

    document.getElementById('recordsBody').innerHTML = `
      <tr>
        <td colspan="5" class="text-center text-danger">
          ${escapeHTML(error.message)}
        </td>
      </tr>
    `;
  }
}


/* =====================================
   11. ESCAPE HTML
===================================== */

function escapeHTML(value) {

  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[char]);
}


/* =====================================
   12. INITIALIZE
===================================== */

document.addEventListener('DOMContentLoaded', () => {

  loadSummary();

});
