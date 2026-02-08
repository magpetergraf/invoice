const contactsBody = document.querySelector("#contacts-body");
const careerLevelsBody = document.querySelector("#career-levels-body");
const draftsBody = document.querySelector("#drafts-body");
const draftsEmpty = document.querySelector("#drafts-empty");
const csvUpload = document.querySelector("#csv-upload");
const addContactButton = document.querySelector("#add-contact");
const saveContactsButton = document.querySelector("#save-contacts");
const createInvoicesButton = document.querySelector("#create-invoices");
const addCareerLevelButton = document.querySelector("#add-career-level");
const openPdfFolderButton = document.querySelector("#open-pdf-folder");
const contactSearchInput = document.querySelector("#contact-search");
const careerFilterSelect = document.querySelector("#career-filter");
const sortLastNameButton = document.querySelector("#sort-lastname");
const sortCareerButton = document.querySelector("#sort-career");
const contactsPrevButton = document.querySelector("#contacts-prev");
const contactsNextButton = document.querySelector("#contacts-next");
const contactsPageInfo = document.querySelector("#contacts-page-info");
const draftStatusFilter = document.querySelector("#draft-status-filter");
const draftsPrevButton = document.querySelector("#drafts-prev");
const draftsNextButton = document.querySelector("#drafts-next");
const draftsPageInfo = document.querySelector("#drafts-page-info");
const issuerNameInput = document.querySelector("#issuer-name");
const issuerAddressInput = document.querySelector("#issuer-address");
const issuerUidInput = document.querySelector("#issuer-uid");
const invoiceStartNumberInput = document.querySelector("#invoice-start-number");
const invoiceTextInput = document.querySelector("#invoice-text");
const emailTextInput = document.querySelector("#email-text");
const invoiceVatInput = document.querySelector("#invoice-vat");
const invoiceHalfYearSelect = document.querySelector("#invoice-half-year");
const invoiceYearInput = document.querySelector("#invoice-year");
const invoiceDueDaysInput = document.querySelector("#invoice-due-days");
const invoke = window.__TAURI__?.core?.invoke;
const openExternal = window.__TAURI__?.opener?.open;

const contacts = [];
const drafts = [];
const careerLevels = [
  { name: "Akquisiteur", premium: "100", vat: "0", active: true },
  { name: "Finanzberater", premium: "200", vat: "0", active: true },
  { name: "Verkaufsleiter", premium: "300", vat: "0", active: true },
  { name: "Vertriebsdirektor", premium: "400", vat: "0", active: true },
  { name: "Direktor", premium: "500", vat: "0", active: true },
];

let nextContactId = 1;
let sortField = null;
let sortDirection = "asc";
let filterCareer = "all";
let searchQuery = "";
let currentPage = 1;
const pageSize = 10;
let autoSaveTimer = null;
let draftPeriod = null;
let draftPage = 1;
const draftPageSize = 10;
let draftStatus = "all";

const defaultRow = (assignId = true) => ({
  id: assignId ? nextContactId++ : undefined,
  firstName: "",
  lastName: "",
  address: "",
  uid: "",
  email: "",
  phone: "",
  careerLevel: "",
});

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const buildCareerOptions = (currentValue) => {
  const normalized = String(currentValue ?? "").trim();
  const options = careerLevels
    .filter((level) => level.active)
    .map((level) => level.name)
    .filter((name) => name && name.length > 0);

  if (
    normalized &&
    !options.some((level) => level.toLowerCase() === normalized.toLowerCase())
  ) {
    options.unshift(normalized);
  }

  return ['<option value="">Bitte wählen…</option>']
    .concat(
      options.map(
        (level) =>
          `<option value="${escapeHtml(level)}"${
            level.toLowerCase() === normalized.toLowerCase() ? " selected" : ""
          }>${escapeHtml(level)}</option>`
      )
    )
    .join("");
};

const renderContacts = () => {
  contactsBody.innerHTML = "";
  const { items, totalPages, totalItems } = getVisibleContacts();
  items.forEach((contact) => {
    if (!contact.id) {
      contact.id = nextContactId++;
    }
    const row = document.createElement("tr");
    const careerOptions = buildCareerOptions(contact.careerLevel);
    row.innerHTML = `
      <td><input class="input" data-id="${contact.id}" data-field="firstName" value="${escapeHtml(contact.firstName)}" /></td>
      <td><input class="input" data-id="${contact.id}" data-field="lastName" value="${escapeHtml(contact.lastName)}" /></td>
      <td><input class="input" data-id="${contact.id}" data-field="address" value="${escapeHtml(contact.address)}" /></td>
      <td><input class="input" data-id="${contact.id}" data-field="uid" value="${escapeHtml(contact.uid)}" /></td>
      <td><input class="input" data-id="${contact.id}" data-field="email" value="${escapeHtml(contact.email)}" /></td>
      <td><input class="input" data-id="${contact.id}" data-field="phone" value="${escapeHtml(contact.phone)}" /></td>
      <td>
        <select class="input" data-id="${contact.id}" data-field="careerLevel">
          ${careerOptions}
        </select>
      </td>
      <td>
        <button class="icon-button" type="button" title="Löschen" aria-label="Kontakt löschen" data-action="remove" data-id="${contact.id}">
          🗑
        </button>
      </td>
    `;
    row.querySelectorAll("input, select").forEach((input) => {
      input.addEventListener("input", (event) => {
        const field = event.target.getAttribute("data-field");
        const id = Number(event.target.getAttribute("data-id"));
        updateContactById(id, field, event.target.value);
      });
    });
    row.querySelector("[data-action='remove']").addEventListener("click", () => {
      removeContactById(contact.id);
    });
    contactsBody.appendChild(row);
  });
  renderPagination(totalPages, totalItems);
};


const updateContactById = (id, field, value) => {
  const contact = contacts.find((item) => item.id === id);
  if (!contact) return;
  contact[field] = value;
  scheduleAutoSave();
};

const removeContactById = (id) => {
  const index = contacts.findIndex((item) => item.id === id);
  if (index === -1) return;
  contacts.splice(index, 1);
  renderContacts();
  scheduleAutoSave();
};

const getFilteredSortedContacts = () => {
  let items = contacts.slice();
  if (filterCareer !== "all") {
    items = items.filter((contact) => contact.careerLevel === filterCareer);
  }
  if (searchQuery) {
    const query = searchQuery.toLowerCase();
    items = items.filter((contact) =>
      [
        contact.firstName,
        contact.lastName,
        contact.address,
        contact.uid,
        contact.email,
        contact.phone,
        contact.careerLevel,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query))
    );
  }
  if (sortField) {
    const direction = sortDirection === "asc" ? 1 : -1;
    items.sort((a, b) => {
      const left = String(a[sortField] ?? "");
      const right = String(b[sortField] ?? "");
      return left.localeCompare(right, "de", { sensitivity: "base" }) * direction;
    });
  }
  return items;
};

const getVisibleContacts = () => {
  const items = getFilteredSortedContacts();
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  const start = (currentPage - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  return { items: pageItems, totalPages, totalItems: items.length };
};

const renderPagination = (totalPages, totalItems) => {
  contactsPageInfo.textContent = `Seite ${currentPage} von ${totalPages} (${totalItems})`;
  contactsPrevButton.disabled = currentPage <= 1;
  contactsNextButton.disabled = currentPage >= totalPages;
};

const renderCareerFilterOptions = () => {
  const activeLevels = careerLevels
    .filter((level) => level.active && level.name)
    .map((level) => level.name);
  const uniqueLevels = Array.from(new Set(activeLevels));
  const current = filterCareer;
  careerFilterSelect.innerHTML = `<option value="all">Alle</option>${uniqueLevels
    .map((level) => `<option value="${escapeHtml(level)}">${escapeHtml(level)}</option>`)
    .join("")}`;
  if (current !== "all" && !uniqueLevels.includes(current)) {
    filterCareer = "all";
  } else {
    careerFilterSelect.value = current;
  }
};

const updateSortButtons = () => {
  if (sortField === "lastName") {
    sortLastNameButton.textContent = `Nachname ${sortDirection === "asc" ? "A–Z" : "Z–A"}`;
  } else {
    sortLastNameButton.textContent = "Nachname";
  }
  if (sortField === "careerLevel") {
    sortCareerButton.textContent = `Karrierestufe ${
      sortDirection === "asc" ? "A–Z" : "Z–A"
    }`;
  } else {
    sortCareerButton.textContent = "Karrierestufe";
  }
};

const renderCareerLevels = () => {
  careerLevelsBody.innerHTML = "";
  careerLevels.forEach((level, index) => {
    const row = document.createElement("div");
    row.className = "item-row";
    row.innerHTML = `
      <div>${index + 1}</div>
      <div><input class="input" data-field="name" value="${escapeHtml(level.name)}" /></div>
      <div><input class="input" data-field="premium" value="${escapeHtml(level.premium)}" placeholder="z. B. 120,00" /></div>
      <div><input class="input input-small" data-field="vat" value="${escapeHtml(level.vat)}" placeholder="0" /></div>
      <div>
        <input type="checkbox" data-field="active" ${level.active ? "checked" : ""} />
        <button class="table-action" data-action="remove" data-index="${index}">Entfernen</button>
      </div>
    `;
    row.querySelectorAll("input").forEach((input) => {
      input.addEventListener("input", (event) => {
        const field = event.target.getAttribute("data-field");
        if (field === "active") {
          careerLevels[index][field] = event.target.checked;
        } else {
          careerLevels[index][field] = event.target.value;
        }
        renderCareerFilterOptions();
        renderContacts();
      });
    });
    row.querySelector("[data-action='remove']").addEventListener("click", () => {
      careerLevels.splice(index, 1);
      renderCareerLevels();
      renderCareerFilterOptions();
      renderContacts();
    });
    careerLevelsBody.appendChild(row);
  });
};

const renderDrafts = () => {
  draftsBody.innerHTML = "";
  const { items, totalPages, totalItems } = getVisibleDrafts();
  draftsEmpty.classList.toggle("hidden", totalItems > 0);
  items.forEach((draft) => {
    const index = drafts.indexOf(draft);
    const row = document.createElement("tr");
    const mailto = buildMailto(draft);
    row.innerHTML = `
      <td>${escapeHtml(draft.contact)}</td>
      <td>${escapeHtml(draft.careerLevel)}</td>
      <td>${escapeHtml(draft.premium)}</td>
      <td>
        ${
          draft.email
            ? `<a class="email-link" href="${mailto}" data-action="mailto" data-index="${index}">${escapeHtml(
                draft.email
              )}</a>`
            : "–"
        }
        <button class="pdf-icon" type="button" data-action="pdf" data-index="${index}">PDF</button>
      </td>
      <td>
        <input type="checkbox" data-action="status" data-index="${index}" ${
          draft.completed ? "checked" : ""
        } />
      </td>
    `;
    draftsBody.appendChild(row);
  });
  renderDraftPagination(totalPages, totalItems);
};

const getVisibleDrafts = () => {
  let items = drafts.slice();
  if (draftStatus === "done") {
    items = items.filter((draft) => draft.completed);
  }
  if (draftStatus === "open") {
    items = items.filter((draft) => !draft.completed);
  }
  const totalPages = Math.max(1, Math.ceil(items.length / draftPageSize));
  if (draftPage > totalPages) draftPage = totalPages;
  const start = (draftPage - 1) * draftPageSize;
  const pageItems = items.slice(start, start + draftPageSize);
  return { items: pageItems, totalPages, totalItems: items.length };
};

const renderDraftPagination = (totalPages, totalItems) => {
  draftsPageInfo.textContent = `Seite ${draftPage} von ${totalPages} (${totalItems})`;
  draftsPrevButton.disabled = draftPage <= 1;
  draftsNextButton.disabled = draftPage >= totalPages;
};

draftsBody.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.getAttribute("data-action");
  const index = Number(target.getAttribute("data-index"));
  if (Number.isNaN(index)) return;

  if (action === "pdf") {
    markDraftCompleted(index, true);
    createPdfForDraft(index);
    return;
  }
  if (action === "mailto") {
    event.preventDefault();
    const url = target.getAttribute("href");
    if (!url) return;
    markDraftCompleted(index, true);
    if (invoke) {
      invoke("open_mailto", { url }).catch(() => {
        if (openExternal) {
          openExternal(url).catch(() => {
            window.location.href = url;
          });
        } else {
          window.location.href = url;
        }
      });
    } else if (openExternal) {
      openExternal(url).catch(() => {
        window.location.href = url;
      });
    } else {
      window.location.href = url;
    }
  }
});

draftsBody.addEventListener("change", (event) => {
  const target = event.target.closest("[data-action='status']");
  if (!target) return;
  const index = Number(target.getAttribute("data-index"));
  if (Number.isNaN(index)) return;
  const checked = target.checked;
  markDraftCompleted(index, checked);
});

const markDraftCompleted = (index, value) => {
  const draft = drafts[index];
  if (!draft) return;
  draft.completed = value;
  draftPage = 1;
  renderDrafts();
  persistDraftStatus(draft);
};

const persistDraftStatus = (draft) => {
  if (!invoke) return;
  if (!draftPeriod) {
    draftPeriod = getInvoiceMeta().period;
  }
  invoke("set_draft_status", {
    period: draftPeriod,
    contactId: draft.contactId,
    completed: draft.completed,
  }).catch((error) => {
    console.error(error);
  });
};


const getHalfYearPeriod = (year, halfYear) => {
  if (halfYear === "H2") {
    return { periodStart: `01.07.${year}`, periodEnd: `31.12.${year}` };
  }
  return { periodStart: `01.01.${year}`, periodEnd: `30.06.${year}` };
};

const getInvoiceMeta = () => {
  const now = new Date();
  const date = now.toLocaleDateString("de-AT");
  const dueDays = Number.parseInt(invoiceDueDaysInput.value || "14", 10);
  const due = new Date(now.getTime() + (Number.isNaN(dueDays) ? 14 : dueDays) * 86400000);
  const year = Number(invoiceYearInput.value) || now.getFullYear();
  const halfYear = invoiceHalfYearSelect.value || "H1";
  const { periodStart, periodEnd } = getHalfYearPeriod(year, halfYear);
  return {
    invoiceDate: date,
    dueDate: due.toLocaleDateString("de-AT"),
    period: `${periodStart} – ${periodEnd}`,
  };
};

const padNumber = (value, width) => {
  const text = String(value);
  if (text.length >= width) return text;
  return text.padStart(width, "0");
};

const parseStartNumber = () => {
  const raw = invoiceStartNumberInput.value.trim();
  if (!raw) return { prefix: String(new Date().getFullYear()), number: 1, width: 4 };
  const match = raw.match(/^(.*?)(\d+)$/);
  if (!match) {
    return { prefix: raw, number: 1, width: 4 };
  }
  return {
    prefix: match[1],
    number: Number(match[2]),
    width: match[2].length,
  };
};

const parseEuro = (value) => {
  if (!value) return 0;
  const normalized = String(value).replace(/\./g, "").replace(",", ".").replace(/[^0-9.]/g, "");
  const parsed = Number.parseFloat(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
};

const formatEuro = (value) =>
  value.toLocaleString("de-AT", { style: "currency", currency: "EUR" });

const collectSettings = () => ({
  issuerName: issuerNameInput.value || "",
  issuerAddress: issuerAddressInput.value || "",
  issuerUid: issuerUidInput.value || "",
  invoiceStartNumber: invoiceStartNumberInput.value || "",
  invoiceText: invoiceTextInput.value || "",
  emailText: emailTextInput.value || "",
  invoiceVat: invoiceVatInput.value || "",
  invoiceHalfYear: invoiceHalfYearSelect.value || "",
  invoiceYear: invoiceYearInput.value || "",
  invoiceDueDays: invoiceDueDaysInput.value || "",
});

const applySettings = (settings) => {
  if (!settings) return;
  if (typeof settings.issuerName === "string" && settings.issuerName.length > 0)
    issuerNameInput.value = settings.issuerName;
  if (typeof settings.issuerAddress === "string" && settings.issuerAddress.length > 0)
    issuerAddressInput.value = settings.issuerAddress;
  if (typeof settings.issuerUid === "string" && settings.issuerUid.length > 0)
    issuerUidInput.value = settings.issuerUid;
  if (typeof settings.invoiceStartNumber === "string" && settings.invoiceStartNumber.length > 0)
    invoiceStartNumberInput.value = settings.invoiceStartNumber;
  if (typeof settings.invoiceText === "string" && settings.invoiceText.length > 0)
    invoiceTextInput.value = settings.invoiceText;
  if (typeof settings.emailText === "string" && settings.emailText.length > 0)
    emailTextInput.value = settings.emailText;
  if (typeof settings.invoiceVat === "string" && settings.invoiceVat.length > 0)
    invoiceVatInput.value = settings.invoiceVat;
  if (typeof settings.invoiceHalfYear === "string" && settings.invoiceHalfYear.length > 0)
    invoiceHalfYearSelect.value = settings.invoiceHalfYear;
  if (typeof settings.invoiceYear === "string" && settings.invoiceYear.length > 0)
    invoiceYearInput.value = settings.invoiceYear;
  if (
    typeof settings.invoiceStartNumber === "string" &&
    settings.invoiceStartNumber.length > 0
  )
    invoiceStartNumberInput.value = settings.invoiceStartNumber;
  if (typeof settings.invoiceDueDays === "string" && settings.invoiceDueDays.length > 0)
    invoiceDueDaysInput.value = settings.invoiceDueDays;
};

const scheduleAutoSave = () => {
  if (!invoke) return;
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
  }
  autoSaveTimer = setTimeout(() => {
    saveAppStateSilent();
  }, 600);
};

const loadAppState = async () => {
  if (!invoke) return;
  try {
    const state = await invoke("load_app_state");
    if (state?.contacts) {
      contacts.splice(0, contacts.length, ...state.contacts);
    }
    if (state?.careerLevels && state.careerLevels.length > 0) {
      careerLevels.splice(0, careerLevels.length, ...state.careerLevels);
    }
    applySettings(state?.settings);
    const maxId = contacts.reduce((max, contact) => Math.max(max, Number(contact.id) || 0), 0);
    nextContactId = maxId + 1;
    currentPage = 1;
    renderCareerFilterOptions();
    renderContacts();
    renderCareerLevels();
  } catch (error) {
    console.error(error);
  }
};

const saveAppState = async () => {
  if (!invoke) {
    alert("Tauri invoke ist nicht verfügbar. Bitte die App über Tauri starten.");
    return;
  }
  try {
    await invoke("save_app_state", {
      state: {
        contacts,
        careerLevels,
        settings: collectSettings(),
      },
    });
    alert("Gespeichert.");
  } catch (error) {
    console.error(error);
    alert(`Speichern fehlgeschlagen.\n${String(error)}`);
  }
};

const saveAppStateSilent = async () => {
  if (!invoke) return;
  try {
    await invoke("save_app_state", {
      state: {
        contacts,
        careerLevels,
        settings: collectSettings(),
      },
    });
  } catch (error) {
    console.error(error);
  }
};

const normalizeKeyPart = (value) => String(value ?? "").trim().toLowerCase();

const buildContactKey = (contact) => {
  const email = normalizeKeyPart(contact.email);
  if (email) return `email:${email}`;
  const uid = String(contact.uid ?? "").replace(/\s+/g, "").toUpperCase();
  if (uid) return `uid:${uid}`;
  const name = [normalizeKeyPart(contact.firstName), normalizeKeyPart(contact.lastName)]
    .filter(Boolean)
    .join("|");
  const address = normalizeKeyPart(contact.address);
  const phone = normalizeKeyPart(contact.phone);
  const fallback = [name, address, phone].filter(Boolean).join("|");
  return fallback ? `data:${fallback}` : "";
};

const isEmptyContact = (contact) =>
  ![
    contact.firstName,
    contact.lastName,
    contact.address,
    contact.uid,
    contact.email,
    contact.phone,
    contact.careerLevel,
  ].some((value) => String(value ?? "").trim().length > 0);

const buildMailto = (draft) => {
  if (!draft.email) return "#";
  const subject = "Rechnung";
  const body =
    emailTextInput?.value ||
    `Guten Tag,\n\nanbei erhalten Sie Ihre Rechnung.\n\nMit freundlichen Grüßen`;
  return `mailto:${encodeURIComponent(draft.email)}?subject=${encodeURIComponent(
    subject
  )}&body=${encodeURIComponent(body)}`;
};

const buildInvoicePayload = (draft) => {
  const meta = getInvoiceMeta();
  return {
    issuerName: issuerNameInput.value || "Firma Muster GmbH",
    issuerAddress: issuerAddressInput.value || "Musterstraße 12, 1010 Wien",
    issuerUid: issuerUidInput.value || "",
    invoiceNumber: draft.invoiceNumber || "",
    contactName: draft.contact || "",
    contactAddress: draft.address || "",
    contactUid: draft.uid || "",
    contactEmail: draft.email || "",
    contactPhone: draft.phone || "",
    careerLevel: draft.careerLevel || "",
    description: draft.description || "",
    premium: draft.premium || "",
    vat: draft.vat || "",
    total: draft.total || "",
    invoiceDate: meta.invoiceDate,
    period: meta.period,
    dueDate: meta.dueDate,
    text: invoiceTextInput.value || "",
  };
};

const createPdfForDraft = (index) => {
  const draft = drafts[index];
  if (!draft) return;
  if (!invoke) {
    alert("Tauri invoke ist nicht verfügbar. Bitte die App über Tauri starten.");
    return;
  }
  alert("PDF wird erzeugt…");
  const payload = buildInvoicePayload(draft);
  invoke("generate_invoice_pdf", { data: payload })
    .then((pdfPath) => {
      drafts[index] = { ...draft, pdfPath };
      renderDrafts();
      return invoke("reveal_file", { path: pdfPath });
    })
    .catch((error) => {
      console.error(error);
      alert(`PDF konnte nicht erstellt werden.\n${String(error)}`);
    });
};

const openPdfFolder = () => {
  if (!invoke) {
    alert("Tauri invoke ist nicht verfügbar. Bitte die App über Tauri starten.");
    return;
  }
  invoke("open_pdf_folder").catch((error) => {
    console.error(error);
    alert(`PDF-Ordner konnte nicht geöffnet werden.\n${String(error)}`);
  });
};

const sendDraftEmail = (index) => {
  const draft = drafts[index];
  if (!draft) return;
  if (!draft.email) {
    alert("Keine E-Mail-Adresse für diesen Kontakt hinterlegt.");
    return;
  }
  if (!invoke) {
    alert("Tauri invoke ist nicht verfügbar. Bitte die App über Tauri starten.");
    return;
  }
  alert("Senden gestartet. Mail-Entwurf wird erzeugt...");
  const subject = `Rechnung – ${draft.contact}`;
  const body = `Guten Tag ${draft.contact},\n\nanbei erhalten Sie Ihre Rechnung über ${draft.total}.\n\nMit freundlichen Grüßen\n`;
  const payload = buildInvoicePayload(draft);

  invoke("generate_invoice_pdf", { data: payload })
    .then((pdfPath) =>
      invoke("send_email_draft", {
        to: draft.email,
        subject,
        body,
        attachmentPath: pdfPath,
      })
    )
    .then(() => {
      drafts[index] = { ...draft, status: "Gesendet" };
      renderDrafts();
    })
    .catch((error) => {
      console.error(error);
      alert(`E-Mail konnte nicht erstellt werden.\n${String(error)}`);
    });
};

const parseCsv = (text) => {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) return [];

  const delimiter = detectDelimiter(lines[0]);
  const headers = parseCsvLine(lines[0], delimiter).map((h) => h.trim().toLowerCase());

  return lines.slice(1).map((line) => mapCsvRow(parseCsvLine(line, delimiter), headers));
};

const detectDelimiter = (headerLine) => {
  const semicolons = (headerLine.match(/;/g) || []).length;
  const commas = (headerLine.match(/,/g) || []).length;
  return semicolons >= commas ? ";" : ",";
};

const parseCsvLine = (line, delimiter) => {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  result.push(current.trim());
  return result;
};

const mapCsvRow = (values, headers) => {
  const row = defaultRow(false);
  const headerMap = headers.reduce((acc, header, index) => {
    acc[header] = index;
    return acc;
  }, {});

  const getByHeader = (matches) => {
    const header = Object.keys(headerMap).find((key) =>
      matches.some((match) => key.includes(match))
    );
    return header ? values[headerMap[header]] ?? "" : "";
  };

  const firstName = getByHeader(["vorname", "firstname", "first name"]);
  const lastName = getByHeader(["nachname", "lastname", "last name"]);
  const address = getByHeader(["adresse", "adress", "street", "straße", "strasse"]);
  const postal = getByHeader(["plz", "zip", "postal"]);
  const city = getByHeader(["ort", "city", "town"]);
  const uid = getByHeader(["uid", "ust", "ustid", "vat"]);
  const email = getByHeader(["e-mail", "email", "mail"]);
  const phone = getByHeader(["telefon", "tel", "phone", "mobile"]);
  const career = getByHeader(["karrierestufe", "karriere", "stufe", "level", "position"]);

  row.firstName = firstName;
  row.lastName = lastName;
  row.uid = uid;
  row.email = email;
  row.phone = phone;
  row.careerLevel = career;

  const addressParts = [address, postal, city].filter((part) => part && part.length > 0);
  row.address = addressParts.join(" ");

  const hasHeaders =
    headers.some((header) => header.includes("vorname")) ||
    headers.some((header) => header.includes("nachname"));

  if (!hasHeaders) {
    row.firstName = values[0] ?? "";
    row.lastName = values[1] ?? "";
    row.address = values[2] ?? "";
    row.uid = values[3] ?? "";
    row.email = values[4] ?? "";
    row.phone = values[5] ?? "";
    row.careerLevel = values[6] ?? "";
  }

  return row;
};

csvUpload.addEventListener("change", (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const rows = parseCsv(reader.result);
    const existingKeys = new Set(
      contacts.map((contact) => buildContactKey(contact)).filter(Boolean)
    );
    let added = 0;
    rows.forEach((row) => {
      if (isEmptyContact(row)) return;
      const key = buildContactKey(row);
      if (key && existingKeys.has(key)) return;
      if (!row.id) row.id = nextContactId++;
      contacts.push(row);
      if (key) existingKeys.add(key);
      added += 1;
    });
    currentPage = 1;
    renderCareerFilterOptions();
    renderContacts();
    if (added === 0) {
      console.info("Keine neuen Kontakte importiert.");
    } else {
      scheduleAutoSave();
    }
  };
  reader.readAsText(file);
  event.target.value = "";
});

addContactButton.addEventListener("click", () => {
  const newContact = defaultRow();
  contacts.push(newContact);
  if (searchQuery) {
    searchQuery = "";
    contactSearchInput.value = "";
  }
  if (filterCareer !== "all") {
    filterCareer = "all";
    careerFilterSelect.value = "all";
  }
  const totalPages = Math.max(1, Math.ceil(getFilteredSortedContacts().length / pageSize));
  currentPage = totalPages;
  renderContacts();
  scheduleAutoSave();
});

addCareerLevelButton.addEventListener("click", () => {
  careerLevels.push({ name: "", premium: "", vat: "0", active: true });
  renderCareerLevels();
  renderCareerFilterOptions();
  renderContacts();
});

saveContactsButton.addEventListener("click", () => {
  saveAppState();
});

createInvoicesButton.addEventListener("click", () => {
  drafts.splice(0, drafts.length);
  draftPeriod = getInvoiceMeta().period;
  const startNumber = parseStartNumber();
  let counter = 0;
  contacts.forEach((contact) => {
    const level = careerLevels.find(
      (item) => item.name.toLowerCase() === String(contact.careerLevel).toLowerCase()
    );
    if (!level || !level.active) return;
    const premiumValue = parseEuro(level.premium);
    const vatPercent = parseFloat(level.vat || invoiceVatInput.value || "0") || 0;
    const vatAmount = (premiumValue * vatPercent) / 100;
    const totalValue = premiumValue + vatAmount;
    const invoiceNumber = `${startNumber.prefix}${padNumber(
      startNumber.number + counter,
      startNumber.width
    )}`;
    counter += 1;
    drafts.push({
      contactId: contact.id,
      contact: `${contact.firstName} ${contact.lastName}`.trim(),
      address: contact.address,
      uid: contact.uid,
      email: contact.email,
      phone: contact.phone,
      careerLevel: level.name,
      description: "Halbjährliche Haftpflichtversicherungsprämie",
      premium: formatEuro(premiumValue),
      vat: `${vatPercent.toLocaleString("de-AT")} %`,
      total: formatEuro(totalValue),
      status: "Entwurf",
      completed: false,
      invoiceNumber,
    });
  });
  if (invoke) {
    invoke("load_draft_status", { period: draftPeriod })
      .then((statuses) => {
        const map = new Map(
          (statuses || []).map((item) => [Number(item.contactId), !!item.completed])
        );
        drafts.forEach((draft) => {
          draft.completed = map.get(Number(draft.contactId)) || false;
        });
      })
      .catch((error) => {
        console.error(error);
      })
      .finally(() => {
        draftPage = 1;
        renderDrafts();
        document.querySelector("#drafts-section").scrollIntoView({ behavior: "smooth" });
      });
  } else {
    draftPage = 1;
    renderDrafts();
    document.querySelector("#drafts-section").scrollIntoView({ behavior: "smooth" });
  }
});



openPdfFolderButton.addEventListener("click", openPdfFolder);

contactSearchInput.addEventListener("input", (event) => {
  searchQuery = event.target.value.trim();
  currentPage = 1;
  renderContacts();
});

draftStatusFilter.addEventListener("change", (event) => {
  draftStatus = event.target.value;
  draftPage = 1;
  renderDrafts();
});

draftsPrevButton.addEventListener("click", () => {
  if (draftPage > 1) {
    draftPage -= 1;
    renderDrafts();
  }
});

draftsNextButton.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(getVisibleDrafts().totalItems / draftPageSize));
  if (draftPage < totalPages) {
    draftPage += 1;
    renderDrafts();
  }
});

careerFilterSelect.addEventListener("change", (event) => {
  filterCareer = event.target.value;
  currentPage = 1;
  renderContacts();
});

sortLastNameButton.addEventListener("click", () => {
  if (sortField === "lastName") {
    sortDirection = sortDirection === "asc" ? "desc" : "asc";
  } else {
    sortField = "lastName";
    sortDirection = "asc";
  }
  currentPage = 1;
  updateSortButtons();
  renderContacts();
});

sortCareerButton.addEventListener("click", () => {
  if (sortField === "careerLevel") {
    sortDirection = sortDirection === "asc" ? "desc" : "asc";
  } else {
    sortField = "careerLevel";
    sortDirection = "asc";
  }
  currentPage = 1;
  updateSortButtons();
  renderContacts();
});

contactsPrevButton.addEventListener("click", () => {
  if (currentPage > 1) {
    currentPage -= 1;
    renderContacts();
  }
});

contactsNextButton.addEventListener("click", () => {
  const totalPages = Math.max(1, Math.ceil(getFilteredSortedContacts().length / pageSize));
  if (currentPage < totalPages) {
    currentPage += 1;
    renderContacts();
  }
});

renderContacts();
renderCareerLevels();
renderDrafts();
renderCareerFilterOptions();
updateSortButtons();
loadAppState();

const currentYear = new Date().getFullYear();
if (!invoiceYearInput.value) {
  invoiceYearInput.value = String(currentYear);
}
if (!invoiceHalfYearSelect.value) {
  invoiceHalfYearSelect.value = new Date().getMonth() < 6 ? "H1" : "H2";
}
