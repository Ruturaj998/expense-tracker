"use strict";

const key = "expense-tracker.entries.v1";
const categories = {
  expense: ["Groceries", "Food & dining", "Transport", "Housing", "Utilities", "Health", "Shopping", "Other"],
  income: ["Salary", "Freelance", "Gift", "Other"]
};
const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 });
const categoryColors = ["#78518a", "#d1834a", "#397968", "#a36073", "#556e9b", "#97732f", "#687b45", "#786d79"];
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" });
const byId = id => document.getElementById(id);
const form = byId("entry-form");
const month = byId("month");
const today = new Date();
const localToday = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join("-");
month.value = localToday.slice(0, 7);
let edited = null;
let entries = [];

function load() {
  const data = JSON.parse(localStorage.getItem(key) ?? "[]");
  if (!Array.isArray(data) || !data.every(row => row && typeof row.id === "string" &&
    categories[row.type]?.includes(row.category) && Number.isSafeInteger(row.paise) && row.paise > 0 &&
    typeof row.note === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date) &&
    !Number.isNaN(Date.parse(row.date + "T12:00:00")))) {
    throw new Error("Invalid stored data");
  }
  return data;
}

function el(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function render() {
  const rows = entries.filter(row => row.date.slice(0, 7) === month.value)
    .reverse().sort((a, b) => b.date.localeCompare(a.date));
  const totals = { income: 0, expense: 0 };
  const spending = new Map();
  const list = byId("transactions");
  list.replaceChildren();
  for (const row of rows) {
    totals[row.type] += row.paise;
    if (row.type === "expense") spending.set(row.category, (spending.get(row.category) || 0) + row.paise);
    const item = el("div", undefined, "txn");
    const info = el("div", undefined, "txn-info");
    info.append(el("b", row.note || row.category), el("small", [shortDate.format(new Date(row.date + "T12:00:00")), row.category].join(" · ")));
    const gain = row.type === "income";
    const edit = el("button", "Edit");
    edit.setAttribute("aria-label", "Edit " + (row.note || row.category));
    edit.addEventListener("click", () => editRow(row));
    const direction = el("span", gain ? "↙" : "↗", gain ? "txn-icon gain" : "txn-icon");
    direction.setAttribute("aria-hidden", "true");
    item.append(direction, info, el("strong", (gain ? "+" : "−") + money.format(row.paise / 100), gain ? "gain" : ""), edit);
    list.append(item);
  }
  if (!rows.length) list.append(el("p", "No transactions this month. Add your first income or expense.", "empty"));
  byId("count").textContent = rows.length + (rows.length === 1 ? " entry" : " entries");
  byId("income").textContent = money.format(totals.income / 100);
  byId("expenses").textContent = money.format(totals.expense / 100);
  byId("balance").textContent = money.format((totals.income - totals.expense) / 100);
  const breakdown = byId("breakdown");
  breakdown.replaceChildren();
  const stops = [];
  let cumulative = 0;
  for (const [category, total] of [...spending].sort((a, b) => b[1] - a[1])) {
    const color = categoryColors[categories.expense.indexOf(category)];
    const from = 100 * cumulative / totals.expense;
    cumulative += total;
    stops.push(color + " " + from + "% " + (100 * cumulative / totals.expense) + "%");
    const head = el("div", undefined, "category-head");
    const dot = el("i");
    dot.style.backgroundColor = color;
    head.append(dot, el("span", category), el("strong", money.format(total / 100)));
    breakdown.append(head);
  }
  byId("donut").style.background = stops.length ? "conic-gradient(" + stops.join(", ") + ")" : "";
  byId("chart-total").textContent = money.format(totals.expense / 100);
  if (!spending.size) breakdown.append(el("b", "No expenses yet"), el("p", "Add an expense to see where your money goes.", "empty"));
}

function setType() {
  const type = form.elements.type.value;
  byId("category").replaceChildren(...categories[type].map(name => new Option(name, name)));
  byId("save").textContent = edited ? "Save changes" : "Add " + type;
}

function resetForm() {
  edited = null;
  form.reset();
  byId("date").value = localToday.startsWith(month.value) ? localToday : month.value + "-01";
  byId("form-title").textContent = "Add transaction";
  byId("cancel").hidden = true;
  setType();
}

function editRow(row) {
  edited = row;
  form.elements.type.value = row.type;
  setType();
  byId("amount").value = (row.paise / 100).toFixed(2);
  byId("note").value = row.note;
  byId("category").value = row.category;
  byId("date").value = row.date;
  byId("form-title").textContent = "Edit transaction";
  byId("cancel").hidden = false;
  byId("amount").focus();
}

function refresh() {
  try {
    entries = load();
    render();
  } catch {
    byId("status").textContent = "Your saved entries could not be read. Check browser storage access and reload.";
  }
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const editing = edited;
  const row = {
    id: editing?.id ?? crypto.randomUUID(),
    type: form.elements.type.value,
    paise: Math.round(byId("amount").valueAsNumber * 100),
    date: byId("date").value,
    category: byId("category").value,
    note: byId("note").value.trim()
  };
  function persist() {
    const current = load();
    if (editing) {
      const index = current.findIndex(item => item.id === editing.id);
      if (index < 0 || JSON.stringify(current[index]) !== JSON.stringify(editing)) return false;
      current[index] = row;
    } else {
      current.push(row);
    }
    localStorage.setItem(key, JSON.stringify(current));
    entries = current;
    return true;
  }
  byId("save").disabled = true;
  try {
    const saved = navigator.locks ? await navigator.locks.request(key, persist) : persist();
    if (!saved) {
      refresh();
      byId("status").textContent = "This entry changed in another tab. Select Edit again to use its latest values.";
      return;
    }
    month.value = row.date.slice(0, 7);
    resetForm();
    render();
    byId("status").textContent = editing ? "Changes saved." : "Transaction added.";
  } catch {
    byId("status").textContent = "Could not save this entry. Check browser storage access and try again.";
  } finally {
    byId("save").disabled = false;
  }
});

form.querySelectorAll("[name=type]").forEach(input => input.addEventListener("change", setType));
byId("cancel").addEventListener("click", resetForm);
function showMonth() {
  if (!month.value) month.value = localToday.slice(0, 7);
  resetForm();
  render();
  byId("status").textContent = "";
}
month.addEventListener("change", showMonth);
for (const [button, step] of [["previous-month", -1], ["next-month", 1]]) {
  byId(button).addEventListener("click", () => {
    const [year, number] = month.value.split("-").map(Number);
    const index = year * 12 + number - 1 + step;
    if (index < 12 || index >= 120000) return;
    month.value = String(Math.floor(index / 12)).padStart(4, "0") + "-" + String(index % 12 + 1).padStart(2, "0");
    showMonth();
  });
}
window.addEventListener("storage", event => { if (event.key === key || event.key === null) refresh(); });
resetForm();
refresh();
