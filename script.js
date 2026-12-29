// Configure PDF.js worker using valid cdnjs URL
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

const STORAGE_KEY = "school_proxy_manager_v1";

// Application State
let periods = [
  { num: 1, time: "09:00 - 09:45" },
  { num: 2, time: "09:45 - 10:30" },
  { num: 3, time: "10:45 - 11:30" },
  { num: 4, time: "11:30 - 12:15" },
  { num: 5, time: "12:55 - 01:40" },
  { num: 6, time: "01:40 - 02:25" }
];

const ALL_GRADES = [
  "Class 3", "Class 4", "Class 5", "Class 6",
  "Class 7", "Class 8", "Class 9", "Class 10"
];
let grades = [...ALL_GRADES];

let subjects = [
  "Mathematics",
  "Science",
  "English",
  "Social Studies",
  "Hindi",
  "Computer",
  "EVS",
  "General Knowledge"
];

const SUBJECT_ALIASES = {
  "math": "Mathematics",
  "maths": "Mathematics",
  "mathematics": "Mathematics",
  "sci": "Science",
  "science": "Science",
  "eng": "English",
  "english": "English",
  "sst": "Social Studies",
  "social": "Social Studies",
  "social science": "Social Studies",
  "social studies": "Social Studies",
  "comp": "Computer",
  "computer": "Computer",
  "gk": "General Knowledge",
  "g.k": "General Knowledge",
  "g.k.": "General Knowledge",
  "general knowledge": "General Knowledge"
};

function normalizeSubjectName(raw) {
  if (!raw) return "Free";
  const cleaned = String(raw).replace(/\(.*?\)/g, "").trim();
  if (!cleaned) return "Free";
  const key = cleaned.toLowerCase();
  if (SUBJECT_ALIASES[key]) return SUBJECT_ALIASES[key];
  return cleaned.replace(/\w\S*/g, w => w.charAt(0).toUpperCase() + w.slice(1));
}

// masterRoutine[day][grade][periodNum] = { subject: string, teacherId: string | null }
let masterRoutine = {};
let teachers = []; // { id, name, initials, subject, grades: [] }
let absentTeacherIds = new Set();
let proxyAssignments = {};

function initEmptyRoutine() {
  const days = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  days.forEach(d => {
    masterRoutine[d] = {};
    grades.forEach(g => {
      masterRoutine[d][g] = {};
      periods.forEach(p => {
        masterRoutine[d][g][p.num] = { subject: "Free", teacherId: null };
      });
    });
  });
}

// Save & Load State from localStorage
function saveStateToStorage() {
  try {
    const payload = {
      periods,
      grades,
      subjects,
      masterRoutine,
      teachers,
      absentTeacherIds: Array.from(absentTeacherIds),
      proxyAssignments
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch (e) {
    console.warn("Could not save to localStorage:", e);
  }
}

function loadStateFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data.periods) periods = data.periods;
    if (data.grades) grades = data.grades;
    if (data.subjects) subjects = data.subjects;
    if (data.masterRoutine) masterRoutine = data.masterRoutine;
    if (data.teachers) teachers = data.teachers;
    if (data.absentTeacherIds) absentTeacherIds = new Set(data.absentTeacherIds);
    if (data.proxyAssignments) proxyAssignments = data.proxyAssignments;
    return true;
  } catch (e) {
    console.warn("Could not load from localStorage:", e);
    return false;
  }
}

function clearSavedData() {
  if (!confirm("Reset all uploaded routines, custom subjects, teachers, and proxy assignments?")) return;
  localStorage.removeItem(STORAGE_KEY);
  periods = [
    { num: 1, time: "09:00 - 09:45" },
    { num: 2, time: "09:45 - 10:30" },
    { num: 3, time: "10:45 - 11:30" },
    { num: 4, time: "11:30 - 12:15" },
    { num: 5, time: "12:55 - 01:40" },
    { num: 6, time: "01:40 - 02:25" }
  ];
  grades = [...ALL_GRADES];
  subjects = [
    "Mathematics", "Science", "English", "Social Studies",
    "Hindi", "Computer", "EVS", "General Knowledge"
  ];
  teachers = [];
  absentTeacherIds.clear();
  proxyAssignments = {};
  initEmptyRoutine();
  document.getElementById("pdfStatus").textContent = "All saved data cleared.";
  document.getElementById("conflictAlert").style.display = "none";
  renderAll();
}

initEmptyRoutine();
if (loadStateFromStorage()) {
  window.addEventListener("DOMContentLoaded", () => {
    const statusEl = document.getElementById("pdfStatus");
    if (statusEl) {
      statusEl.innerHTML = `<span class="status-success">&#10003; Restored saved routine &amp; ${teachers.length} teacher(s) from browser storage.</span>`;
    }
  });
}

function renderFormOptions() {
  const subjSelect = document.getElementById("tSubject");
  const currentVal = subjSelect.value;
  subjSelect.innerHTML = subjects
    .map(s => `<option value="${s}" ${s === currentVal ? "selected" : ""}>${s}</option>`)
    .join("");

  const gradeBox = document.getElementById("gradeCheckboxes");
  if (!gradeBox.innerHTML.trim()) {
    gradeBox.innerHTML = ALL_GRADES.map(g => `
      <label class="checkbox-pill">
        <input type="checkbox" value="${g}"> ${g}
      </label>
    `).join("");
  }
}

function toggleAllGrades(checked) {
  document.querySelectorAll("#gradeCheckboxes input[type='checkbox']").forEach(cb => {
    cb.checked = checked;
  });
}

function addNewSubject() {
  const input = document.getElementById("newSubjectInput");
  const raw = input.value.trim();
  if (!raw) return;

  const formatted = normalizeSubjectName(raw);
  const existing = subjects.find(s => s.toLowerCase() === formatted.toLowerCase());

  if (existing) {
    document.getElementById("tSubject").value = existing;
    input.value = "";
    return;
  }

  subjects.push(formatted);
  renderFormOptions();
  document.getElementById("tSubject").value = formatted;
  input.value = "";
  saveStateToStorage();
}

function autoFillInitials() {
  const name = document.getElementById("tName").value.trim();
  if (!name) {
    document.getElementById("tInit").value = "";
    return;
  }
  const parts = name.split(/\s+/);
  let init = parts.map(p => p[0].toUpperCase()).join("").slice(0, 3);
  let suffix = 1;
  let base = init;
  while (teachers.some(t => t.initials === init)) {
    init = base + suffix++;
  }
  document.getElementById("tInit").value = init;
}

function addAndMapTeacher() {
  const name = document.getElementById("tName").value.trim();
  const initials = document.getElementById("tInit").value.trim().toUpperCase();
  const subject = document.getElementById("tSubject").value;
  const checkedGrades = Array.from(document.querySelectorAll("#gradeCheckboxes input:checked"))
    .map(cb => cb.value);

  if (!name || !initials) {
    alert("Please enter the teacher's name and initials.");
    return;
  }
  if (checkedGrades.length === 0) {
    alert("Please select at least one grade.");
    return;
  }

  const teacher = {
    id: "T_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
    name,
    initials,
    subject,
    grades: checkedGrades
  };
  teachers.push(teacher);

  const conflicts = autoMapTeacherToRoutine(teacher);
  const alertBox = document.getElementById("conflictAlert");
  if (conflicts.length > 0) {
    alertBox.style.display = "block";
    alertBox.innerHTML = `<strong>Schedule Clash Detected:</strong> ${name} (${initials}) has overlapping ${subject} periods in the routine at: <br>• ${conflicts.join("<br>• ")}`;
  } else {
    alertBox.style.display = "none";
  }

  document.getElementById("tName").value = "";
  document.getElementById("tInit").value = "";
  saveStateToStorage();
  renderAll();
}

function autoMapTeacherToRoutine(teacher) {
  let conflicts = [];
  Object.keys(masterRoutine).forEach(day => {
    periods.forEach(p => {
      let matchedGradesInSamePeriod = [];
      teacher.grades.forEach(grade => {
        if (masterRoutine[day][grade] && masterRoutine[day][grade][p.num]) {
          const cell = masterRoutine[day][grade][p.num];
          if (normalizeSubjectName(cell.subject).toLowerCase() === teacher.subject.toLowerCase()) {
            cell.teacherId = teacher.id;
            matchedGradesInSamePeriod.push(grade);
          }
        }
      });
      if (matchedGradesInSamePeriod.length > 1) {
        conflicts.push(`${day} Period ${p.num} (${p.time}): ${matchedGradesInSamePeriod.join(" & ")}`);
      }
    });
  });
  return conflicts;
}

function toggleAbsent(teacherId) {
  if (absentTeacherIds.has(teacherId)) {
    absentTeacherIds.delete(teacherId);
    Object.keys(proxyAssignments).forEach(key => {
      const [day, grade, pNum] = key.split("|");
      const cell = masterRoutine[day]?.[grade]?.[Number(pNum)];
      if (cell && cell.teacherId === teacherId) {
        delete proxyAssignments[key];
      }
    });
  } else {
    absentTeacherIds.add(teacherId);
  }
  saveStateToStorage();
  renderAll();
}

function isTeacherBusyAtPeriod(teacherId, day, periodNum) {
  for (const grade of grades) {
    const cell = masterRoutine[day]?.[grade]?.[periodNum];
    if (cell && cell.teacherId === teacherId) {
      return true;
    }
  }
  for (const [key, assignedProxyId] of Object.entries(proxyAssignments)) {
    const [pDay, , pPeriod] = key.split("|");
    if (pDay === day && Number(pPeriod) === periodNum && assignedProxyId === teacherId) {
      return true;
    }
  }
  return false;
}

function getDailyLoad(teacherId, day) {
  let count = 0;
  periods.forEach(p => {
    if (isTeacherBusyAtPeriod(teacherId, day, p.num)) count++;
  });
  return count;
}

function getEligibleProxies(day, periodNum, currentAssignedProxyId) {
  return teachers
    .filter(t => {
      if (absentTeacherIds.has(t.id)) return false;
      if (t.id === currentAssignedProxyId) return true;

      const busyBefore = isTeacherBusyAtPeriod(t.id, day, periodNum - 1);
      const busyDuring = isTeacherBusyAtPeriod(t.id, day, periodNum);
      const busyAfter  = isTeacherBusyAtPeriod(t.id, day, periodNum + 1);

      return !busyBefore && !busyDuring && !busyAfter;
    })
    .sort((a, b) => getDailyLoad(a.id, day) - getDailyLoad(b.id, day));
}

function assignProxy(day, grade, periodNum, proxyTeacherId) {
  const key = `${day}|${grade}|${periodNum}`;
  if (!proxyTeacherId) {
    delete proxyAssignments[key];
  } else {
    proxyAssignments[key] = proxyTeacherId;
  }
  saveStateToStorage();
  renderAll();
}

// =========================================================================
// UNIFIED UPLOAD HANDLER: EXCEL (.xlsx, .xls, .csv) + PDF (.pdf)
// =========================================================================
async function handleRoutineUpload() {
  const fileInput = document.getElementById("routineFileInput");
  const statusEl = document.getElementById("pdfStatus");
  if (!fileInput.files.length) {
    alert("Please select an Excel (.xlsx, .xls, .csv) or PDF (.pdf) file first.");
    return;
  }

  const file = fileInput.files[0];
  const fileName = file.name.toLowerCase();
  const startTime = performance.now();

  try {
    if (fileName.endsWith(".xlsx") || fileName.endsWith(".xls") || fileName.endsWith(".csv")) {
      statusEl.textContent = "Reading Excel spreadsheet...";
      await handleExcelUpload(file, startTime);
    } else if (fileName.endsWith(".pdf")) {
      statusEl.textContent = "Reading PDF table structure...";
      await handlePdfUpload(file, startTime);
    } else {
      throw new Error("Unsupported file type. Please upload .xlsx, .xls, .csv, or .pdf.");
    }
  } catch (err) {
    console.error("Upload Error:", err);
    document.getElementById("debugBox").open = true;
    statusEl.innerHTML = `<span class="status-error">Upload issue: ${err.message}</span>`;
  }
}

// Instant Client-Side Excel Parser via SheetJS (Supports single-sheet with Day col, multi-tab by Day, or single table)
async function handleExcelUpload(file, startTime) {
  const statusEl = document.getElementById("pdfStatus");
  const arrayBuffer = await file.arrayBuffer();

  if (typeof XLSX === "undefined") {
    throw new Error("Excel parser library (SheetJS) is still loading or blocked.");
  }

  const workbook = XLSX.read(arrayBuffer, { type: "array" });
  let allExtractedLines = [];

  const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  workbook.SheetNames.forEach(sheetName => {
    const matchedDay = dayNames.find(d => sheetName.toLowerCase().includes(d.toLowerCase()));
    if (matchedDay) {
      allExtractedLines.push([matchedDay]);
    }
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" });
    rows.forEach(row => {
      const cleanedRow = row.map(cell => String(cell).trim()).filter((val, idx, arr) => {
        return arr.slice(idx).some(v => v !== "");
      });
      if (cleanedRow.length > 0) {
        allExtractedLines.push(cleanedRow);
      }
    });
  });

  const rawBox = document.getElementById("rawExtractedText");
  if (rawBox) {
    rawBox.value = allExtractedLines.map(r => r.join(" | ")).join("\n");
  }

  const result = parseExtractedGrid(allExtractedLines);
  const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));

  if (result.matchedRows === 0) {
    document.getElementById("debugBox").open = true;
    statusEl.innerHTML = `<span class="status-error">No Class 3–10 rows matched in Excel sheet. Check "View Extracted Raw Rows" below to verify column headers.</span>`;
  } else {
    statusEl.innerHTML = `<span class="status-success">&#10003; Excel parsed in ${elapsedMs}ms! Loaded ${result.matchedRows} class rows across ${periods.length} periods.</span>`;
    saveStateToStorage();
  }
  renderAll();
}

// Fast PDF Parser with 8-second timeout protection
async function handlePdfUpload(file, startTime) {
  const statusEl = document.getElementById("pdfStatus");
  const arrayBuffer = await file.arrayBuffer();

  if (!window.pdfjsLib) {
    throw new Error("PDF.js library did not load. Try uploading an Excel (.xlsx / .csv) file instead.");
  }

  const parseTask = (async () => {
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let extractedLines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      const rowBuckets = [];
      textContent.items.forEach(item => {
        const str = item.str.trim();
        if (!str) return;
        const x = item.transform[4];
        const y = item.transform[5];

        let bucket = rowBuckets.find(b => Math.abs(b.y - y) <= 8);
        if (!bucket) {
          bucket = { y, items: [] };
          rowBuckets.push(bucket);
        }
        bucket.items.push({ x, width: item.width || str.length * 5, str });
      });

      rowBuckets.sort((a, b) => b.y - a.y);

      rowBuckets.forEach(bucket => {
        bucket.items.sort((a, b) => a.x - b.x);
        const mergedCells = [];
        bucket.items.forEach(it => {
          const last = mergedCells[mergedCells.length - 1];
          if (last && (it.x - last.endX) < 10) {
            last.str += " " + it.str;
            last.endX = it.x + it.width;
          } else {
            mergedCells.push({ str: it.str, endX: it.x + it.width });
          }
        });
        extractedLines.push(mergedCells.map(c => c.str.trim()));
      });
    }
    return extractedLines;
  })();

  const timeoutTask = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("PDF parsing timed out (>8s). Please save the routine as an Excel (.xlsx) file for instant upload.")), 8000)
  );

  const extractedLines = await Promise.race([parseTask, timeoutTask]);

  const rawBox = document.getElementById("rawExtractedText");
  if (rawBox) {
    rawBox.value = extractedLines.map(r => r.join(" | ")).join("\n");
  }

  if (extractedLines.length === 0) {
    document.getElementById("debugBox").open = true;
    statusEl.innerHTML = `<span class="status-error">This PDF contains scanned images with no selectable text. Upload an Excel (.xlsx) sheet or paste rows below.</span>`;
    return;
  }

  const result = parseExtractedGrid(extractedLines);
  const elapsedMs = Math.max(1, Math.round(performance.now() - startTime));

  if (result.matchedRows === 0) {
    document.getElementById("debugBox").open = true;
    statusEl.innerHTML = `<span class="status-error">No Class 3–10 rows matched automatically. Check "View Extracted Raw Rows" below.</span>`;
  } else {
    statusEl.innerHTML = `<span class="status-success">&#10003; PDF parsed in ${elapsedMs}ms! Loaded ${result.matchedRows} class rows across ${periods.length} periods.</span>`;
    saveStateToStorage();
  }
  renderAll();
}

function parseFromTextarea() {
  const text = document.getElementById("rawExtractedText").value.trim();
  if (!text) return;
  const lines = text.split(/\r?\n/).map(line =>
    line.split(/\||\t|,/).map(cell => cell.trim()).filter(Boolean)
  );
  const res = parseExtractedGrid(lines);
  const statusEl = document.getElementById("pdfStatus");
  if (res.matchedRows > 0) {
    statusEl.innerHTML = `<span class="status-success">&#10003; Applied ${res.matchedRows} class rows from text!</span>`;
    saveStateToStorage();
    renderAll();
  } else {
    statusEl.innerHTML = `<span class="status-error">Make sure each line starts with Class 3..Class 10 (e.g., "Class 7 | Maths | English | Science...").</span>`;
  }
}

function parseExtractedGrid(lines) {
  const timeRegex = /\d{1,2}[:.]\d{2}\s*[-–to]+\s*\d{1,2}[:.]\d{2}/gi;
  let detectedTimes = [];
  lines.slice(0, 6).forEach(row => {
    const joined = row.join(" ");
    const matches = joined.match(timeRegex);
    if (matches && matches.length >= 2) detectedTimes = matches;
  });

  if (detectedTimes.length > 0) {
    periods = detectedTimes.map((t, idx) => ({ num: idx + 1, time: t }));
  }

  const romanMap = { "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10 };
  const classPrefixRegex = /^(?:class|grade|std|cl)?[\s\-.:]*([3-9]|10|III|IV|V|VI|VII|VIII|IX|X)(?:[\s\-]*[A-D])?$/i;
  const inlineClassRegex = /^(?:class|grade|std|cl)?[\s\-.:]*([3-9]|10|III|IV|V|VI|VII|VIII|IX|X)(?:[\s\-]*[A-D])?\s+(.+)$/i;

  let parsedGrades = [];
  let currentTargetDay = document.getElementById("daySelect").value;
  let matchedRows = 0;

  const dayNames = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  let hasExplicitDays = false;

  lines.forEach(row => {
    if (!row || row.length === 0) return;

    // Case A: Standalone Day header row (e.g., "Monday")
    const foundStandaloneDay = dayNames.find(d => row[0].toLowerCase() === d.toLowerCase() || row[0].toLowerCase().startsWith(d.toLowerCase()));
    if (foundStandaloneDay && row.length <= 2) {
      currentTargetDay = foundStandaloneDay;
      hasExplicitDays = true;
      return;
    }

    // Case B: Day column at index 0 followed by Class at index 1 (e.g., ["Monday", "Class 7", "Maths", ...])
    let workingRow = [...row];
    let rowSpecificDay = null;
    const foundLeadingDay = dayNames.find(d => workingRow[0].toLowerCase() === d.toLowerCase() || workingRow[0].toLowerCase().startsWith(d.toLowerCase()));
    if (foundLeadingDay && workingRow.length >= 3) {
      rowSpecificDay = foundLeadingDay;
      hasExplicitDays = true;
      workingRow = workingRow.slice(1);
    }

    let firstCell = workingRow[0];
    let cells = workingRow.slice(1);
    let classToken = null;

    const exactMatch = firstCell.match(classPrefixRegex);
    if (exactMatch) {
      classToken = exactMatch[1].toUpperCase();
    } else if (cells.length === 0) {
      const inlineMatch = firstCell.match(inlineClassRegex);
      if (inlineMatch) {
        classToken = inlineMatch[1].toUpperCase();
        cells = inlineMatch[2].split(/\s{2,}|\s+/);
      }
    }

    if (classToken) {
      const num = romanMap[classToken] || Number(classToken);
      if (num >= 3 && num <= 10) {
        const gradeLabel = `Class ${num}`;
        if (!parsedGrades.includes(gradeLabel)) parsedGrades.push(gradeLabel);

        if (cells.length > periods.length && detectedTimes.length === 0) {
          while (periods.length < cells.length) {
            periods.push({ num: periods.length + 1, time: `Period ${periods.length + 1}` });
          }
        }

        const targetDays = rowSpecificDay
          ? [rowSpecificDay]
          : (hasExplicitDays ? [currentTargetDay] : dayNames);

        targetDays.forEach(d => {
          if (!masterRoutine[d][gradeLabel]) masterRoutine[d][gradeLabel] = {};
          for (let pIdx = 0; pIdx < periods.length; pIdx++) {
            const rawSubj = cells[pIdx] || "Free";
            const normSubj = normalizeSubjectName(rawSubj);
            if (normSubj !== "Free" && !subjects.some(s => s.toLowerCase() === normSubj.toLowerCase())) {
              subjects.push(normSubj);
            }
            masterRoutine[d][gradeLabel][pIdx + 1] = { subject: normSubj, teacherId: null };
          }
        });
        matchedRows++;
      }
    }
  });

  if (parsedGrades.length > 0) {
    grades = parsedGrades.sort((a, b) => Number(a.replace(/\D/g, "")) - Number(b.replace(/\D/g, "")));
  }

  renderFormOptions();
  teachers.forEach(t => autoMapTeacherToRoutine(t));
  return { matchedRows };
}

// Download a ready-to-use Excel template for Classes 3–10
function downloadSampleExcel() {
  if (typeof XLSX === "undefined") {
    alert("Excel library is still loading. Please try again in a moment.");
    return;
  }

  const wsData = [
    ["Class / Grade", "09:00 - 09:45", "09:45 - 10:30", "10:45 - 11:30", "11:30 - 12:15", "12:55 - 01:40", "01:40 - 02:25"],
    ["Class 3",  "English", "Mathematics", "EVS", "Hindi", "General Knowledge", "Computer"],
    ["Class 4",  "Mathematics", "EVS", "English", "Computer", "Hindi", "General Knowledge"],
    ["Class 5",  "EVS", "English", "Mathematics", "General Knowledge", "Computer", "Hindi"],
    ["Class 6",  "Hindi", "General Knowledge", "Computer", "Mathematics", "English", "Science"],
    ["Class 7",  "Mathematics", "English", "Science", "Social Studies", "Hindi", "Computer"],
    ["Class 8",  "English", "Mathematics", "Hindi", "Science", "Computer", "Social Studies"],
    ["Class 9",  "Science", "Social Studies", "Mathematics", "Hindi", "English", "Science"],
    ["Class 10", "Social Studies", "Hindi", "English", "Mathematics", "Science", "English"]
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(wsData);
  XLSX.utils.book_append_sheet(wb, ws, "Master_Routine");
  XLSX.writeFile(wb, "Master_Routine_Template_Class_3_to_10.xlsx");
}

function renderAll() {
  renderFormOptions();
  const day = document.getElementById("daySelect").value;
  document.getElementById("routineTitle").textContent = `Daily Class Routine — ${day}`;

  const dirEl = document.getElementById("teacherDirectory");
  if (teachers.length === 0) {
    dirEl.innerHTML = `<span class="empty-msg">No teachers added yet. Add a teacher above or click "Load Sample Routine &amp; Staff".</span>`;
  } else {
    dirEl.innerHTML = teachers.map(t => {
      const isAbs = absentTeacherIds.has(t.id);
      return `
        <div class="teacher-card ${isAbs ? "is-absent" : ""}">
          <div>
            <div><span class="badge-init">${t.initials}</span> <strong>${t.name}</strong></div>
            <div class="teacher-meta">
              ${t.subject} (${t.grades.join(", ")})
            </div>
          </div>
          <button type="button" class="btn-sm ${isAbs ? "btn-outline" : "btn-danger"}" onclick="toggleAbsent('${t.id}')">
            ${isAbs ? "Mark Present" : "Mark Absent"}
          </button>
        </div>
      `;
    }).join("");
  }

  const headEl = document.getElementById("routineHead");
  headEl.innerHTML = `
    <tr>
      <th style="text-align:left;">Class / Grade</th>
      ${periods.map(p => `<th>Period ${p.num}<span class="time-sub">${p.time}</span></th>`).join("")}
    </tr>
  `;

  const bodyEl = document.getElementById("routineBody");
  let absentSlotsCount = 0;
  let coveredSlotsCount = 0;

  bodyEl.innerHTML = grades.map(grade => {
    const cellsHtml = periods.map(p => {
      const cell = masterRoutine[day]?.[grade]?.[p.num] || { subject: "Free", teacherId: null };
      const teacher = teachers.find(t => t.id === cell.teacherId);
      const isAbsent = teacher && absentTeacherIds.has(teacher.id);
      const proxyKey = `${day}|${grade}|${p.num}`;
      const assignedProxyId = proxyAssignments[proxyKey];
      const assignedProxy = teachers.find(t => t.id === assignedProxyId);

      if (!isAbsent) {
        return `
          <td>
            <span class="cell-subject">${cell.subject}</span>
            <span class="cell-teacher ${teacher ? "assigned" : ""}">
              ${teacher ? teacher.initials : "Unassigned"}
            </span>
          </td>
        `;
      }

      absentSlotsCount++;
      if (assignedProxy) coveredSlotsCount++;

      const eligibleList = getEligibleProxies(day, p.num, assignedProxyId);
      const optionsHtml = eligibleList.map(cand => {
        const load = getDailyLoad(cand.id, day);
        const selected = cand.id === assignedProxyId ? "selected" : "";
        return `<option value="${cand.id}" ${selected}>${cand.initials} - ${cand.name} (${load} cls)</option>`;
      }).join("");

      return `
        <td class="${assignedProxy ? "cell-proxy-done" : "cell-absent"}">
          <span class="cell-subject">${cell.subject}</span>
          <span class="absent-tag">${teacher.initials} — ABSENT</span>
          ${assignedProxy ? `<span class="proxy-tag">Proxy: ${assignedProxy.initials} (${assignedProxy.name})</span>` : ""}
          <select class="proxy-select no-print" onchange="assignProxy('${day}', '${grade}', ${p.num}, this.value)">
            <option value="">-- Select Free Proxy (${eligibleList.length}) --</option>
            ${optionsHtml}
          </select>
        </td>
      `;
    }).join("");

    return `<tr><td class="class-col">${grade}</td>${cellsHtml}</tr>`;
  }).join("");

  const summaryEl = document.getElementById("proxySummary");
  if (absentSlotsCount === 0) {
    summaryEl.textContent = "All scheduled teachers present";
  } else {
    summaryEl.innerHTML = `Absent Periods: <b>${absentSlotsCount}</b> | Proxies Assigned: <b>${coveredSlotsCount}/${absentSlotsCount}</b>`;
  }
}

function loadSampleData() {
  periods = [
    { num: 1, time: "09:00 - 09:45" },
    { num: 2, time: "09:45 - 10:30" },
    { num: 3, time: "10:45 - 11:30" },
    { num: 4, time: "11:30 - 12:15" },
    { num: 5, time: "12:55 - 01:40" },
    { num: 6, time: "01:40 - 02:25" }
  ];
  grades = [...ALL_GRADES];
  initEmptyRoutine();
  absentTeacherIds.clear();
  proxyAssignments = {};

  const sampleGrid = {
    "Class 3":  ["English", "Mathematics", "EVS", "Hindi", "General Knowledge", "Computer"],
    "Class 4":  ["Mathematics", "EVS", "English", "Computer", "Hindi", "General Knowledge"],
    "Class 5":  ["EVS", "English", "Mathematics", "General Knowledge", "Computer", "Hindi"],
    "Class 6":  ["Hindi", "General Knowledge", "Computer", "Mathematics", "English", "Science"],
    "Class 7":  ["Mathematics", "English", "Science", "Social Studies", "Hindi", "Computer"],
    "Class 8":  ["English", "Mathematics", "Hindi", "Science", "Computer", "Social Studies"],
    "Class 9":  ["Science", "Social Studies", "Mathematics", "Hindi", "English", "Science"],
    "Class 10": ["Social Studies", "Hindi", "English", "Mathematics", "Science", "English"]
  };

  Object.keys(masterRoutine).forEach(day => {
    grades.forEach(grade => {
      sampleGrid[grade].forEach((subj, idx) => {
        masterRoutine[day][grade][idx + 1] = { subject: subj, teacherId: null };
      });
    });
  });

  teachers = [
    { id: "T1", name: "Rahul Sharma", initials: "RS", subject: "Mathematics", grades: ["Class 7", "Class 8", "Class 9", "Class 10"] },
    { id: "T2", name: "Anjali Gogoi", initials: "AG", subject: "Mathematics", grades: ["Class 3", "Class 4", "Class 5", "Class 6"] },
    { id: "T3", name: "Priya Menon", initials: "PM", subject: "English", grades: ["Class 3", "Class 4", "Class 5", "Class 7", "Class 8", "Class 9", "Class 10"] },
    { id: "T4", name: "Amit Kumar", initials: "AK", subject: "Science", grades: ["Class 6", "Class 7", "Class 8", "Class 9", "Class 10"] },
    { id: "T5", name: "Neha Das", initials: "ND", subject: "Social Studies", grades: ["Class 7", "Class 8", "Class 9", "Class 10"] },
    { id: "T6", name: "Vikram Tiwari", initials: "VT", subject: "Computer", grades: ["Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8"] },
    { id: "T7", name: "Sunita Verma", initials: "SV", subject: "Hindi", grades: ["Class 3", "Class 4", "Class 5", "Class 6", "Class 7", "Class 8", "Class 9", "Class 10"] },
    { id: "T8", name: "Rohan Baruah", initials: "RB", subject: "EVS", grades: ["Class 3", "Class 4", "Class 5"] }
  ];

  teachers.forEach(t => autoMapTeacherToRoutine(t));
  saveStateToStorage();
  document.getElementById("pdfStatus").innerHTML =
    `<span class="status-success">&#10003; Sample routine loaded for Classes 3–10. Try marking <b>Rahul Sharma (RS)</b> Absent!</span>`;
  renderAll();
}

renderAll();
