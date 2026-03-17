const STORAGE_KEY = "personal_finance_v1";

function uuid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `id_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function monthISO(date = new Date()) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}`;
}

function yearNumber(date = new Date()) {
  return date.getFullYear();
}

function formatMoney(value) {
  const n = Number(value) || 0;
  try {
    return new Intl.NumberFormat("sr-RS", { style: "currency", currency: "RSD" }).format(n);
  } catch {
    return `${n.toFixed(2)} RSD`;
  }
}

function escapeHTML(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { transactions: [] };
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.transactions)) return { transactions: [] };
    return { transactions: parsed.transactions };
  } catch {
    return { transactions: [] };
  }
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function normalizeTx(input) {
  const amount = Number(input.amount);
  const type = input.type === "income" ? "income" : "expense";
  const date = String(input.date || "").slice(0, 10);
  const category = String(input.category || "").trim().slice(0, 40);
  const note = String(input.note || "").trim().slice(0, 80);
  if (!date) throw new Error("Datum je obavezan.");
  if (!category) throw new Error("Kategorija je obavezna.");
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Iznos mora biti broj veći od 0.");
  return {
    id: input.id || uuid(),
    date,
    type,
    category,
    amount: Math.round(amount * 100) / 100,
    note,
    createdAt: input.createdAt || new Date().toISOString(),
  };
}

function inPeriod(tx, tab, filters) {
  if (tab === "day") return tx.date === filters.day;
  if (tab === "month") return tx.date.slice(0, 7) === filters.month;
  if (tab === "year") return tx.date.slice(0, 4) === String(filters.year);
  return true;
}

function matchesSearch(tx, search) {
  const q = String(search || "").trim().toLowerCase();
  if (!q) return true;
  return `${tx.category} ${tx.note}`.toLowerCase().includes(q);
}

function sumByType(txs) {
  let income = 0;
  let expense = 0;
  for (const t of txs) {
    if (t.type === "income") income += t.amount;
    else expense += t.amount;
  }
  income = Math.round(income * 100) / 100;
  expense = Math.round(expense * 100) / 100;
  return { income, expense, net: Math.round((income - expense) * 100) / 100 };
}

function groupByCategory(txs) {
  /** @type {Map<string, {income:number, expense:number}>} */
  const map = new Map();
  for (const t of txs) {
    const key = t.category || "Ostalo";
    const cur = map.get(key) || { income: 0, expense: 0 };
    if (t.type === "income") cur.income += t.amount;
    else cur.expense += t.amount;
    map.set(key, cur);
  }
  const rows = [...map.entries()].map(([category, v]) => ({
    category,
    income: Math.round(v.income * 100) / 100,
    expense: Math.round(v.expense * 100) / 100,
    net: Math.round((v.income - v.expense) * 100) / 100,
  }));
  rows.sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
  return rows;
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Greška pri čitanju fajla."));
    reader.readAsText(file);
  });
}

const els = {
  txForm: document.getElementById("txForm"),
  txDate: document.getElementById("txDate"),
  txType: document.getElementById("txType"),
  txCategory: document.getElementById("txCategory"),
  txAmount: document.getElementById("txAmount"),
  txNote: document.getElementById("txNote"),
  btnClearForm: document.getElementById("btnClearForm"),
  btnExport: document.getElementById("btnExport"),
  fileImport: document.getElementById("fileImport"),
  btnReset: document.getElementById("btnReset"),
  tabs: Array.from(document.querySelectorAll(".tab")),
  filterDay: document.getElementById("filterDay"),
  filterMonth: document.getElementById("filterMonth"),
  filterYear: document.getElementById("filterYear"),
  filterSearch: document.getElementById("filterSearch"),
  filters: Array.from(document.querySelectorAll(".filter")),
  kpiIncome: document.getElementById("kpiIncome"),
  kpiExpense: document.getElementById("kpiExpense"),
  kpiNet: document.getElementById("kpiNet"),
  byCategory: document.getElementById("byCategory"),
  txTableBody: document.getElementById("txTableBody"),
};

const state = loadState();

const ui = {
  tab: "day",
  filters: {
    day: todayISO(),
    month: monthISO(),
    year: yearNumber(),
    search: "",
  },
};

function setActiveTab(tab) {
  ui.tab = tab;
  for (const b of els.tabs) {
    const active = b.dataset.tab === tab;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  }
  for (const f of els.filters) {
    const match = f.dataset.filter === tab;
    if (f.dataset.filter) f.classList.toggle("hidden", !match);
  }
  render();
}

function getFilteredTransactions() {
  const txs = state.transactions
    .slice()
    .map((t) => {
      const safe = normalizeTx(t);
      return safe;
    })
    .filter((t) => inPeriod(t, ui.tab, ui.filters))
    .filter((t) => matchesSearch(t, ui.filters.search));

  txs.sort((a, b) => (a.date === b.date ? String(b.createdAt).localeCompare(String(a.createdAt)) : b.date.localeCompare(a.date)));
  return txs;
}

function renderKPIs(txs) {
  const { income, expense, net } = sumByType(txs);
  els.kpiIncome.textContent = formatMoney(income);
  els.kpiExpense.textContent = formatMoney(expense);
  els.kpiNet.textContent = formatMoney(net);
  els.kpiNet.style.color = net >= 0 ? "var(--ok)" : "var(--danger)";
}

function renderByCategory(txs) {
  const rows = groupByCategory(txs);
  if (rows.length === 0) {
    els.byCategory.innerHTML = `<p class="muted small">Nema transakcija u ovom periodu.</p>`;
    return;
  }

  const html = rows
    .map((r) => {
      const sub = `Prih: ${formatMoney(r.income)} · Rash: ${formatMoney(r.expense)}`;
      const net = r.net;
      const netColor = net >= 0 ? "var(--ok)" : "var(--danger)";
      return `
        <div class="pill">
          <div>
            <div><strong>${escapeHTML(r.category)}</strong></div>
            <div class="sub">${escapeHTML(sub)}</div>
          </div>
          <div class="mono" style="color:${netColor}; font-weight:900">${escapeHTML(formatMoney(net))}</div>
        </div>
      `;
    })
    .join("");
  els.byCategory.innerHTML = html;
}

function renderTable(txs) {
  if (txs.length === 0) {
    els.txTableBody.innerHTML = `
      <tr>
        <td colspan="6" class="muted">Nema transakcija u izabranom periodu.</td>
      </tr>
    `;
    return;
  }

  els.txTableBody.innerHTML = txs
    .map((t) => {
      const tag = t.type === "income" ? "Prihod" : "Rashod";
      const tagClass = t.type === "income" ? "tag tag-income" : "tag tag-expense";
      const amountColor = t.type === "income" ? "var(--ok)" : "var(--danger)";
      const amountPrefix = t.type === "income" ? "+" : "-";
      return `
        <tr data-id="${escapeHTML(t.id)}">
          <td class="mono">${escapeHTML(t.date)}</td>
          <td><span class="${tagClass}">${escapeHTML(tag)}</span></td>
          <td>${escapeHTML(t.category)}</td>
          <td class="right mono" style="color:${amountColor}; font-weight:900">${escapeHTML(amountPrefix + " " + formatMoney(t.amount))}</td>
          <td>${escapeHTML(t.note || "")}</td>
          <td class="right">
            <button class="btn btn-mini" type="button" data-action="edit">Izmeni</button>
            <button class="btn btn-mini btn-danger" type="button" data-action="delete">Obriši</button>
          </td>
        </tr>
      `;
    })
    .join("");
}

function render() {
  const txs = getFilteredTransactions();
  renderKPIs(txs);
  renderByCategory(txs);
  renderTable(txs);
}

function resetForm() {
  els.txDate.value = ui.filters.day;
  els.txType.value = "expense";
  els.txCategory.value = "";
  els.txAmount.value = "";
  els.txNote.value = "";
  els.txCategory.focus();
}

function initDefaults() {
  els.txDate.value = todayISO();
  els.filterDay.value = ui.filters.day;
  els.filterMonth.value = ui.filters.month;
  els.filterYear.value = String(ui.filters.year);
}

function addTransaction(txInput) {
  const tx = normalizeTx(txInput);
  state.transactions.push(tx);
  saveState(state);
}

function updateTransaction(id, patch) {
  const idx = state.transactions.findIndex((t) => t.id === id);
  if (idx === -1) return false;
  const merged = normalizeTx({ ...state.transactions[idx], ...patch, id });
  state.transactions[idx] = merged;
  saveState(state);
  return true;
}

function deleteTransaction(id) {
  const before = state.transactions.length;
  state.transactions.splice(
    0,
    state.transactions.length,
    ...state.transactions.filter((t) => t.id !== id),
  );
  if (state.transactions.length !== before) saveState(state);
}

function promptEdit(tx) {
  const newDate = prompt("Datum (YYYY-MM-DD):", tx.date);
  if (newDate === null) return;
  const newType = prompt('Tip ("income" ili "expense"):', tx.type);
  if (newType === null) return;
  const newCategory = prompt("Kategorija:", tx.category);
  if (newCategory === null) return;
  const newAmount = prompt("Iznos:", String(tx.amount));
  if (newAmount === null) return;
  const newNote = prompt("Opis (opciono):", tx.note || "");
  if (newNote === null) return;

  try {
    updateTransaction(tx.id, {
      date: String(newDate).slice(0, 10),
      type: String(newType),
      category: String(newCategory),
      amount: Number(newAmount),
      note: String(newNote),
    });
    render();
  } catch (e) {
    alert(e?.message || "Nevalidan unos.");
  }
}

els.txForm.addEventListener("submit", (e) => {
  e.preventDefault();
  try {
    addTransaction({
      date: els.txDate.value,
      type: els.txType.value,
      category: els.txCategory.value,
      amount: els.txAmount.value,
      note: els.txNote.value,
    });
    render();
    resetForm();
  } catch (err) {
    alert(err?.message || "Greška pri unosu.");
  }
});

els.btnClearForm.addEventListener("click", () => resetForm());

els.btnExport.addEventListener("click", () => {
  const payload = {
    schema: 1,
    exportedAt: new Date().toISOString(),
    transactions: state.transactions,
  };
  const stamp = new Date();
  const name = `finansije_${stamp.getFullYear()}-${pad2(stamp.getMonth() + 1)}-${pad2(stamp.getDate())}.json`;
  downloadText(name, JSON.stringify(payload, null, 2));
});

els.fileImport.addEventListener("change", async () => {
  const file = els.fileImport.files?.[0];
  els.fileImport.value = "";
  if (!file) return;
  try {
    const text = await readFileAsText(file);
    const parsed = JSON.parse(text);
    const txs = Array.isArray(parsed?.transactions) ? parsed.transactions : Array.isArray(parsed) ? parsed : null;
    if (!txs) throw new Error("Format nije prepoznat. Očekujem JSON sa { transactions: [...] }.");

    const normalized = txs.map((t) => normalizeTx(t));
    const byId = new Map(state.transactions.map((t) => [t.id, t]));
    for (const t of normalized) byId.set(t.id, t);
    state.transactions = [...byId.values()];
    saveState(state);
    render();
    alert(`Uvezeno: ${normalized.length} transakcija (spojeno po ID).`);
  } catch (e) {
    alert(e?.message || "Greška pri uvozu.");
  }
});

els.btnReset.addEventListener("click", () => {
  const ok = confirm("Da li si sigurna? Ovo briše sve transakcije iz ovog browsera.");
  if (!ok) return;
  state.transactions = [];
  saveState(state);
  render();
});

for (const b of els.tabs) {
  b.addEventListener("click", () => setActiveTab(b.dataset.tab));
}

els.filterDay.addEventListener("change", () => {
  ui.filters.day = els.filterDay.value || todayISO();
  render();
});
els.filterMonth.addEventListener("change", () => {
  ui.filters.month = els.filterMonth.value || monthISO();
  render();
});
els.filterYear.addEventListener("change", () => {
  const y = Number(els.filterYear.value);
  ui.filters.year = Number.isFinite(y) && y > 0 ? y : yearNumber();
  render();
});
els.filterSearch.addEventListener("input", () => {
  ui.filters.search = els.filterSearch.value || "";
  render();
});

function boot() {
  initDefaults();
  // Set default tab + show correct filter
  setActiveTab("day");
  resetForm();
  render();
}

boot();
