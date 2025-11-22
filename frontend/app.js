/* ==============
   CONFIG
   ==============
   Put your backend POST URL here (so Upload to Backend works)
*/
const UPLOAD_API =  "http://127.0.0.1:5000/receive-preprocessed"; // e.g. "http://localhost:8000/upload_audio"

/* Developer-provided local uploaded path (kept as constant per instruction) */
const UPLOADED_LOCAL_PATH = "/mnt/data/Screenshot 2025-11-20 234356.png";

/* ==============
   DOM elements
   ============== */
const fileInput = document.getElementById('fileInput');
const uploadFileName = document.getElementById('uploadFileName');

const startLiveBtn = document.getElementById('startLiveBtn');
const stopLiveBtn = document.getElementById('stopLiveBtn');
const waveCanvas = document.getElementById('waveCanvas');
const recordingName = document.getElementById('recordingName');

const permissionOverlay = document.getElementById('permissionOverlay');
const permAllow = document.getElementById('permAllow');
const permDeny = document.getElementById('permDeny');

const audioPreview = document.getElementById('audioPreview');
const centerFileName = document.getElementById('centerFileName');
const centerFileSize = document.getElementById('centerFileSize');
const uploadBackendBtn = document.getElementById('uploadBackendBtn');
const uploadStatus = document.getElementById('uploadStatus');

const whichRadios = document.getElementsByName('whichFile');

const timelineEntries = document.getElementById('timelineEntries');
const timelineBar = document.getElementById('timelineBar');

/* ==============
   State
   ============== */
let micStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let lastRecordingBlob = null;
let lastRecordingName = '';
let audioContext = null;
let analyser = null;
let dataArray = null;
let rafId = null;
let recordingStartTime = null;
let timelineInterval = null;

/* ============================
   Helpers: timeline & UI
   ============================ */
function appendTimeline(text, type='info'){
  const el = document.createElement('div');
  el.className = 'timeline-entry';
  el.textContent = `${new Date().toLocaleTimeString()} — ${text}`;
  timelineEntries.prepend(el);
}

function setCenterPreview(blob, filename){
  if(!blob) return;
  const url = URL.createObjectURL(blob);
  audioPreview.src = url;
  audioPreview.classList.remove('hidden');
  centerFileName.textContent = filename || 'recording.webm';
  centerFileSize.textContent = `${Math.round(blob.size/1024)} KB`;
}

/* ============================
   Upload input handling (preview BEFORE upload)
   ============================ */
fileInput.addEventListener('change', (e) => {
  const f = e.target.files[0];
  if(!f) return;
  uploadFileName.textContent = `${f.name} (${Math.round(f.size/1024)} KB)`;
  appendTimeline(`Upload file selected: ${f.name}`);
  // preview in center
  whichRadios.forEach(r => { if(r.value==='upload') r.checked = true; });
  setCenterPreview(f, f.name);
});

/* ============================
   Start Live Detection -> show permission popup
   ============================ */
startLiveBtn.addEventListener('click', () => {
  // show popup in front
  permissionOverlay.style.display = 'flex';

  // attach listeners (one-time handlers)
  const allowHandler = async () => {
    permAllow.removeEventListener('click', allowHandler);
    permDeny.removeEventListener('click', denyHandler);
    permissionOverlay.style.display = 'none';

    try {
      micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      appendTimeline('Microphone access denied by browser', 'error');
      alert('Microphone permission denied. Live recording cannot start.');
      return;
    }
    startRecording();
  };

  const denyHandler = () => {
    permAllow.removeEventListener('click', allowHandler);
    permDeny.removeEventListener('click', denyHandler);
    permissionOverlay.style.display = 'none';
    appendTimeline('User denied microphone permission');
  };

  permAllow.addEventListener('click', allowHandler);
  permDeny.addEventListener('click', denyHandler);

  // close popup with Esc (also remove handlers)
  const escHandler = (e) => { if (e.key === 'Escape') { permissionOverlay.style.display = 'none'; permAllow.removeEventListener('click', allowHandler); permDeny.removeEventListener('click', denyHandler); window.removeEventListener('keydown', escHandler); } };
  window.addEventListener('keydown', escHandler);
});

/* ============================
   Recording lifecycle
   ============================ */
function startRecording(){
  recordedChunks = [];
  try {
    mediaRecorder = new MediaRecorder(micStream, { mimeType: 'audio/webm' });
  } catch (e) {
    mediaRecorder = new MediaRecorder(micStream);
  }

  mediaRecorder.ondataavailable = (ev) => { if(ev.data && ev.data.size>0) recordedChunks.push(ev.data); };

  mediaRecorder.onstop = () => {
    lastRecordingBlob = new Blob(recordedChunks, { type: 'audio/webm' });
    const ts = new Date().toISOString().replace(/[:.]/g,'-');
    lastRecordingName = `live_recording_${ts}.webm`;
    recordingName.textContent = `${lastRecordingName} (${Math.round(lastRecordingBlob.size/1024)} KB)`;
    appendTimeline(`Recording saved: ${lastRecordingName}`);
    setCenterPreview(lastRecordingBlob, lastRecordingName);
    stopVisualizer();
    stopTimelineProgress();
  };

  mediaRecorder.start();
  startVisualizer();
  startTimelineProgress();

  startLiveBtn.disabled = true;
  stopLiveBtn.disabled = false;
  appendTimeline('Recording started');
}

/* Stop recording */
stopLiveBtn.addEventListener('click', () => {
  if(mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
  startLiveBtn.disabled = false;
  stopLiveBtn.disabled = true;
  appendTimeline('Recording stopped');
});

/* ============================
   Visualizer (web audio)
   ============================ */
function startVisualizer(){
  if(!micStream) return;
  if(!audioContext) audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const src = audioContext.createMediaStreamSource(micStream);
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  dataArray = new Uint8Array(analyser.fftSize);
  src.connect(analyser);
  resizeCanvas();
  drawWave();
}

function stopVisualizer(){
  if(rafId) cancelAnimationFrame(rafId);
  if(analyser && analyser.disconnect) analyser.disconnect();
  if(audioContext){ try{ audioContext.close(); } catch(e){} audioContext = null; }
  const ctx = waveCanvas.getContext('2d'); ctx.clearRect(0,0,waveCanvas.width,waveCanvas.height);
}

function resizeCanvas(){
  waveCanvas.width = waveCanvas.clientWidth * devicePixelRatio;
  waveCanvas.height = waveCanvas.clientHeight * devicePixelRatio;
  const ctx = waveCanvas.getContext('2d'); ctx.setTransform(1,0,0,1,0,0); ctx.scale(devicePixelRatio, devicePixelRatio);
}
window.addEventListener('resize', resizeCanvas);

function drawWave(){
  if(!analyser) return;
  rafId = requestAnimationFrame(drawWave);
  analyser.getByteTimeDomainData(dataArray);
  const ctx = waveCanvas.getContext('2d');
  const w = waveCanvas.clientWidth;
  const h = waveCanvas.clientHeight;
  ctx.clearRect(0,0,w,h);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#2f3fff';
  ctx.beginPath();
  const step = Math.ceil(dataArray.length / w);
  for(let i=0;i<w;i++){
    const v = dataArray[i*step] / 128.0;
    const y = v * (h/2);
    if(i===0) ctx.moveTo(i,y); else ctx.lineTo(i,y);
  }
  ctx.stroke();
}

/* ============================
   Timeline progress bar (fills while recording)
   ============================ */
function startTimelineProgress(){
  recordingStartTime = Date.now();
  timelineBar.style.width = '0%';
  timelineInterval = setInterval(() => {
    const elapsed = Date.now() - recordingStartTime;
    // fill speed: every 10s increases to 100% then reset — this is purely visual
    const pct = Math.min(100, (elapsed / 10000) * 100); // 10s -> 100%
    timelineBar.style.width = pct + '%';
  }, 200);
}
function stopTimelineProgress(){
  clearInterval(timelineInterval);
  // keep at 100% briefly then reset
  timelineBar.style.width = '100%';
  setTimeout(()=> timelineBar.style.width = '0%', 600);
}

/* ============================
   Upload to backend (center button)
   ============================ */
uploadBackendBtn.addEventListener('click', async () => {
  // determine which file is selected
  const which = document.querySelector('input[name="whichFile"]:checked').value;
  let file = null;
  let filename = '';
  if(which === 'upload'){
    const f = fileInput.files[0];
    if(!f){ alert('No uploaded file chosen. Choose a file on the left or record one.'); return; }
    file = f;
    filename = f.name;
  } else {
    if(!lastRecordingBlob){ alert('No live recording found. Record first.'); return; }
    file = lastRecordingBlob;
    filename = lastRecordingName;
  }

  // preview is already shown in center
  appendTimeline(`Uploading ${filename} to backend...`);

  if(!UPLOAD_API){
    uploadStatus.textContent = 'UPLOAD_API not configured. Put your backend URL in app.js → UPLOAD_API';
    appendTimeline('Upload aborted: UPLOAD_API not configured', 'error');
    return;
  }

  uploadStatus.textContent = 'Uploading...';
  try {
    const form = new FormData();
    form.append('file', file, filename);
    const res = await fetch(UPLOAD_API, { method: 'POST', body: form });
    if(!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    uploadStatus.textContent = `Uploaded — server response: ${JSON.stringify(json)}`;
    appendTimeline(`Upload success: ${JSON.stringify(json)}`);
  } catch (err) {
    console.error(err);
    uploadStatus.textContent = 'Upload failed. Check UPLOAD_API and CORS.';
    appendTimeline('Upload failed (see console)', 'error');
  }
});

/* ============================
   Utility: set center preview from last recording when user chooses radio
   ============================ */
document.querySelectorAll('input[name="whichFile"]').forEach(radio => {
  radio.addEventListener('change', () => {
    if(radio.value === 'record' && lastRecordingBlob){
      setCenterPreview(lastRecordingBlob, lastRecordingName);
    }
    if(radio.value === 'upload' && fileInput.files[0]){
      const f = fileInput.files[0];
      setCenterPreview(f, f.name);
    }
  });
});

/* ============================
   Accessibility: dismiss popup with Esc
   ============================ */
window.addEventListener('keydown', (e) => {
  if(e.key === 'Escape') permissionOverlay.style.display = 'none';
});

/* initial timeline note */
appendTimeline('Ready — choose upload or press Start Live Detection to record.');

// === Update Probability UI ===
function updateProbabilityBars(aiPercent) {
    const humanPercent = 100 - aiPercent;

    document.getElementById("ai-bar").style.width = aiPercent + "%";
    document.getElementById("human-bar").style.width = humanPercent + "%";

    const alertBox = document.getElementById("alert-box");

    // Trigger alert if AI >= 50
    if (aiPercent >= 50) {
        alertBox.classList.remove("alert-hidden");
        playAlertBeep();
    } else {
        alertBox.classList.add("alert-hidden");
    }
}

// === Small Beep Sound ===
function playAlertBeep() {
    const beep = new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEA...");
    beep.play();
}

// === Call this after backend prediction ===
function handleBackendResult(probabilityFromBackend) {
    const aiPercent = probabilityFromBackend * 100;
    updateProbabilityBars(aiPercent);
}
