// Configure PDF.js worker using valid cdnjs URL
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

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
  const cleaned = raw.replace(/\(.*?\)/g, "").trim();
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
initEmptyRoutine();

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
  renderAll();
}

// =========================================================================
// ROBUST PDF PARSER (PDF.js Coordinate Clustering + Flexible Grid Matching)
// =========================================================================
async function handlePdfUpload() {
  const fileInput = document.getElementById("pdfInput");
  const statusEl = document.getElementById("pdfStatus");
  if (!fileInput.files.length) {
    alert("Please select a .pdf file first.");
    return;
  }

  statusEl.textContent = "Reading PDF table structure...";
  try {
    const arrayBuffer = await fileInput.files[0].arrayBuffer();
    if (!window.pdfjsLib) {
      throw new Error("PDF.js library did not load (check internet connection).");
    }

    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    let extractedLines = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const textContent = await page.getTextContent();

      // Group text items by Y-coordinate with an 8px vertical tolerance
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

      // Sort top-to-bottom (higher Y first in PDF coordinates)
      rowBuckets.sort((a, b) => b.y - a.y);

      rowBuckets.forEach(bucket => {
        bucket.items.sort((a, b) => a.x - b.x);
        const mergedCells = [];
        bucket.items.forEach(it => {
          const last = mergedCells[mergedCells.length - 1];
          // Merge text fragments in the same cell (within 10px gap)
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

    const rawBox = document.getElementById("rawExtractedText");
    if (rawBox) {
      rawBox.value = extractedLines.map(r => r.join(" | ")).join("\n");
    }

    if (extractedLines.length === 0) {
      document.getElementById("debugBox").open = true;
      statusEl.innerHTML = `<span class="status-error">This PDF contains scanned images with no selectable text. Paste your routine rows into the box below to load them.</span>`;
      return;
    }

    const result = parseExtractedGrid(extractedLines);
    if (result.matchedRows === 0) {
      document.getElementById("debugBox").open = true;
      statusEl.innerHTML = `<span class="status-error">No Class 3–10 rows matched automatically. Inspect or edit the extracted rows below and click "Apply Text Above to Routine".</span>`;
    } else {
      statusEl.innerHTML = `<span class="status-success">&#10003; PDF parsed successfully! Loaded ${result.matchedRows} class rows across ${periods.length} periods.</span>`;
    }
    renderAll();
  } catch (err) {
    console.error("PDF Parse Error:", err);
    document.getElementById("debugBox").open = true;
    statusEl.innerHTML = `<span class="status-error">PDF parse issue: ${err.message}. You can paste your routine rows below or click "Load Sample Routine &amp; Staff".</span>`;
  }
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
  let hasExplicitDayHeaders = false;

  lines.forEach(row => {
    if (!row || row.length === 0) return;

    const foundDay = dayNames.find(d => row[0].toLowerCase().startsWith(d.toLowerCase()));
    if (foundDay && row.length <= 2) {
      currentTargetDay = foundDay;
      hasExplicitDayHeaders = true;
      return;
    }

    let firstCell = row[0];
    let cells = row.slice(1);
    let classToken = null;

    const exactMatch = firstCell.match(classPrefixRegex);
    if (exactMatch) {
      classToken = exactMatch[1].toUpperCase();
    } else if (cells.length === 0) {
      // Handle case where whole line was merged into a single string: "Class 7 Maths English Science..."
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

        const targetDays = hasExplicitDayHeaders ? [currentTargetDay] : dayNames;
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
  document.getElementById("pdfStatus").innerHTML =
    `<span class="status-success">&#10003; Sample routine loaded for Classes 3–10. Try marking <b>Rahul Sharma (RS)</b> Absent!</span>`;
  renderAll();
}

renderAll();
