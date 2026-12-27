"use strict";

const byId = id => document.getElementById(id);
const storageKey = "vernada-flow-v1";
const WEEK_CATEGORIES = ["clients", "vernada", "forest", "personal", "other", "meetings", "unclassified"];
const priorities = ["Срочно", "Важно", "Обычный"];
const zones = { work: "Рабочие часы", outside: "Вне рабочих часов", morning: "До работы", evening: "После работы" };
const directions = { client: "Клиентская работа", business: "Свой бизнес", personal: "Личное" };
const kinds = { static: "Статичная", system: "Системная", project: "Проектная", one: "Разовая" };
const repeats = { daily: "Ежедневно", weekly: "Еженедельно", monthly: "Ежемесячно" };
const entityCaptions = { client: "Клиент", business: "Проект", personal: "Категория" };
const formatDate = new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long" });
const formatHeading = new Intl.DateTimeFormat("ru-RU", { weekday: "long", day: "numeric", month: "long" });
const dateLabel = date => formatDate.format(new Date(date + "T12:00:00"));
const dates = {
  shift(date, amount) {
    const value = new Date(date + "T12:00:00Z");
    value.setUTCDate(value.getUTCDate() + amount);
    const shifted = value.toISOString().slice(0, 10);
    return validDate(shifted) ? shifted : "";
  },
  monday(date) {
    const weekday = new Date(date + "T12:00:00Z").getUTCDay();
    return dates.shift(date, -((weekday + 6) % 7));
  }
};

// Преобразование локальной даты и схема сохранения взяты из «Пульса дня».
function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(part => String(part).padStart(2, "0")).join("-");
}

function emptyBook() {
  return {
    version: 1, tasks: [], days: {}, weekBaselines: {}, selectedDate: today(),
    entities: [
      { id: "vernada", direction: "business", name: "VERNADA", parent: "" },
      { id: "forest", direction: "business", name: "Живой лес", parent: "" },
      ...["Исследование идеи", "Планирование", "Разработка концепции", "Организационные задачи", "Запуск", "Развитие"]
        .map((name, index) => ({ id: "forest-" + index, direction: "business", name, parent: "forest" })),
      ...["Здоровье", "Дом", "Семья", "Обучение", "Личные финансы", "Отдых"]
        .map((name, index) => ({ id: "personal-" + index, direction: "personal", name, parent: "" }))
    ]
  };
}

let storedRaw = null;
let storedDataInvalid = false;
let selectedDateRecovered = false;

function loadBook() {
  try {
    storedRaw = localStorage.getItem(storageKey);
    const saved = JSON.parse(storedRaw);
    if (saved) {
      const data = normalizeBook(saved);
      const needsDateRecovery = !validDate(data.selectedDate);
      if (needsDateRecovery) data.selectedDate = today();
      if (!validBook(data)) throw new Error("Invalid stored plan");
      selectedDateRecovered = needsDateRecovery;
      byId("storage").textContent = "Данные хранятся в этом браузере";
      return data;
    }
  } catch {
    storedDataInvalid = storedRaw !== null;
    byId("storage").textContent = "Не удалось прочитать локальные данные";
    return emptyBook();
  }
  byId("storage").textContent = "Данные хранятся в этом браузере";
  return emptyBook();
}

function normalizeBook(data) {
  const tasks = data.tasks.map(task => ({
    direction: "", entity: "", subentity: "", kind: "", repeat: "", repeatFrom: "", overrides: [], ...task
  }));
  return { ...emptyBook(), ...data, tasks };
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (value.startsWith("0000")) return false;
  const date = new Date(value + "T12:00:00Z");
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function validBook(data) {
  const record = value => Boolean(value && typeof value === "object" && !Array.isArray(value));
  const text = (value, limit) => typeof value === "string" && value.trim().length > 0 && value.length <= limit;
  const optionalDate = value => value === "" || validDate(value);
  const bounded = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  if (!record(data) || data.version !== 1 || !validDate(data.selectedDate) || !record(data.days)
    || !Array.isArray(data.entities) || !Array.isArray(data.tasks)) return false;
  const index = new Map();
  for (const entity of data.entities) {
    if (!record(entity) || !text(entity.id, 100) || index.has(entity.id) || !text(entity.name, 100)
      || !Object.hasOwn(directions, entity.direction) || typeof entity.parent !== "string") return false;
    index.set(entity.id, entity);
  }
  for (const entity of data.entities) {
    const parent = index.get(entity.parent);
    if (entity.parent && (!parent || parent.parent || parent.direction !== entity.direction || entity.direction === "personal")) return false;
  }
  const taskIds = new Set();
  for (const task of data.tasks) {
    if (!record(task) || !text(task.id, 100) || taskIds.has(task.id) || !text(task.title, 200)
      || typeof task.description !== "string" || typeof task.done !== "boolean" || !bounded(task.duration, 1, 1440)
      || !bounded(task.priority, 0, 2) || !optionalDate(task.date) || !optionalDate(task.due)
      || !(task.direction === "" || Object.hasOwn(directions, task.direction))
      || !(task.kind === "" || (Object.hasOwn(kinds, task.kind) && ["client", "business"].includes(task.direction)))
      || typeof task.entity !== "string" || typeof task.subentity !== "string"
      || (task.zone !== undefined && !Object.hasOwn(zones, task.zone))
      || (task.startAt != null && (!validDate(task.date) || !bounded(task.startAt, 0, 1440 - task.duration)))) return false;
    const entity = index.get(task.entity);
    const child = index.get(task.subentity);
    if (task.entity && (!entity || entity.parent || entity.direction !== task.direction)) return false;
    if (task.subentity && (!child || !task.entity || child.parent !== task.entity)) return false;
    if (!(task.repeat === "" || Object.hasOwn(repeats, task.repeat)) || !Array.isArray(task.overrides)) return false;
    if (task.repeat ? !validDate(task.repeatFrom) || !validDate(task.date) : task.repeatFrom !== "" || task.overrides.length) return false;
    const origins = new Set();
    for (const occurrence of task.overrides) {
      if (!record(occurrence) || !validDate(occurrence.origin) || !validDate(occurrence.date)
        || origins.has(occurrence.origin) || !repeatsOn(task, occurrence.origin) || typeof occurrence.done !== "boolean") return false;
      origins.add(occurrence.origin);
    }
    taskIds.add(task.id);
  }
  if (data.weekBaselines !== undefined && (!record(data.weekBaselines) ||
    !Object.entries(data.weekBaselines).every(([date, totals]) => validDate(date) && record(totals)
      && Object.entries(totals).every(([name, value]) => name === "overload"
        ? record(value) && Object.entries(value).every(([day, minutes]) => validDate(day) && Number.isSafeInteger(minutes) && minutes >= 0)
        : WEEK_CATEGORIES.includes(name) && Number.isSafeInteger(value) && value >= 0)))) return false;
  return Object.entries(data.days).every(([date, day]) => {
    if (!validDate(date) || !record(day) || !bounded(day.start, 0, 1438) || !bounded(day.end, day.start + 1, 1439)
      || typeof day.unavailable !== "boolean" || !Array.isArray(day.fixed) || (day.unavailable && day.fixed.length)) return false;
    if (!day.fixed.every(meeting => record(meeting) && text(meeting.id, 100) && text(meeting.name, 200)
      && bounded(meeting.start, day.start, day.end - 1) && bounded(meeting.end, meeting.start + 1, day.end))) return false;
    const sorted = [...day.fixed].sort((a, b) => a.start - b.start);
    return new Set(sorted.map(meeting => meeting.id)).size === sorted.length
      && sorted.every((meeting, index) => !index || sorted[index - 1].end <= meeting.start);
  });
}

let book = loadBook();
let activeTask = null;
let activeSuggestion = "";
let view = "inbox";
let activeEntity;
let planDate = book.selectedDate;
let activeMeeting = null;
let movingTask = null;
const taskForm = byId("task-form");
const taskField = name => taskForm.elements.namedItem(name);
const filterField = name => byId("filters").elements.namedItem(name);

function save(replaceUnreadable = false) {
  const write = () => writeBook(replaceUnreadable);
  if (navigator.locks?.request) {
    navigator.locks.request(storageKey, write).catch(write);
  } else write();
}

function showStorageWarning(text) {
  message("storage-warning", text);
  byId("storage").textContent = "Есть несохранённые изменения";
}

function writeBook(replaceUnreadable) {
  try {
    if (localStorage.getItem(storageKey) !== storedRaw) {
      showStorageWarning("План изменён в другой вкладке. Эта вкладка ничего не перезаписала. Скачайте резервную копию изменений перед обновлением страницы.");
      return;
    }
    if (storedDataInvalid && !replaceUnreadable) {
      showStorageWarning("Сохранённые данные не удалось прочитать. Они защищены от перезаписи. Данные можно заменить через восстановление из резервной копии.");
      return;
    }
    const next = JSON.stringify(book);
    localStorage.setItem(storageKey, next);
    storedRaw = next;
    storedDataInvalid = false;
    byId("storage").textContent = "Данные хранятся в этом браузере";
    message("storage-warning");
  } catch {
    byId("storage").textContent = "Сохранение недоступно в этом браузере";
    message("storage-warning", "Изменения пока хранятся в этой вкладке. Скачайте резервную копию перед её закрытием.");
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function action(text, handler, label) {
  const button = element("button", text);
  button.type = "button";
  if (label) button.setAttribute("aria-label", label);
  button.addEventListener("click", handler);
  return button;
}

function durationLabel(value) {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return hours ? hours + " ч" + (minutes ? " " + minutes + " мин" : "") : minutes + " мин";
}

function message(id, text = "") {
  const line = byId(id);
  line.textContent = text;
  line.hidden = !text;
}

function options(select, choices, placeholder, value = select.value) {
  select.replaceChildren(new Option(placeholder, ""), ...choices.map(([id, name]) => new Option(name, id)));
  if ([...select.options].some(option => option.value === value)) select.value = value;
}

function entities(direction, parent = "") {
  return book.entities.filter(entry => entry.direction === direction && entry.parent === parent);
}

function entityOptions(entries) {
  return entries.map(entry => [entry.id, entry.name]);
}

function entityName(id) {
  return book.entities.find(entry => entry.id === id)?.name;
}

function taskSelectors(entity = taskField("entity").value, subentity = taskField("subentity").value) {
  const direction = taskField("direction").value;
  const caption = entityCaptions[direction];
  const entries = entities(direction);
  byId("entity-label").hidden = !caption;
  byId("entity-caption").textContent = caption;
  options(taskField("entity"), entityOptions(entries), entries.length ? "Не выбрано" : "Добавьте в справочнике", entity);
  const parent = taskField("entity").value;
  const children = entities(direction, parent);
  byId("subentity-label").hidden = !parent || direction === "personal" || !children.length;
  byId("subentity-caption").textContent = direction === "client" ? "Проект клиента" : "Этап";
  options(taskField("subentity"), parent && direction !== "personal" ? entityOptions(children) : [], "Не выбран", subentity);
  byId("kind-label").hidden = !direction || direction === "personal";
}

function filterOptions() {
  const direction = filterField("direction").value;
  const entries = book.entities.filter(entry => !direction || entry.direction === direction);
  options(filterField("entity"), entries.map(entry => [entry.id, entry.parent
    ? entityName(entry.parent) + " / " + entry.name : entry.name]), "Все");
}

function matchesFilters(task) {
  const direction = filterField("direction").value;
  const entity = filterField("entity").value;
  const kind = filterField("kind").value;
  const status = filterField("status").value;
  return (!direction || task.direction === direction)
    && (!entity || task.entity === entity || task.subentity === entity)
    && (!kind || task.kind === kind)
    && (!status || task.done === (status === "done"));
}

function toggleTask(task, done) {
  updateOccurrence(task, { done });
  save();
  render();
  const replacement = [...byId(view).querySelectorAll("[data-task-id]")].find(input => input.dataset.taskId === task.id);
  (replacement || byId("add-task")).focus();
  message("notice", task.done ? "Задача выполнена." : "Задача снова активна.");
}

function taskRow(task) {
  const row = element("article", undefined, "task-row" + (task.done ? " is-done" : ""));
  const check = element("input");
  check.type = "checkbox";
  check.checked = task.done;
  check.setAttribute("aria-label", "Выполнено: " + task.title);
  check.addEventListener("change", () => toggleTask(task, check.checked));
  check.dataset.taskId = task.id;
  const copy = element("div");
  copy.append(element("strong", task.title));
  if (task.description) copy.append(element("p", task.description, "task-description muted"));
  const meta = [
    directions[task.direction], entityName(task.entity), entityName(task.subentity), kinds[task.kind],
    priorities[task.priority], durationLabel(task.duration), task.date ? dateLabel(task.date) : "Без даты",
    repeats[task.repeat], outsideWork(task) ? zones[task.zone] : ""
  ].filter(Boolean);
  if (task.due) meta.push("Срок " + dateLabel(task.due));
  copy.append(element("div", meta.join(" · "), "task-meta muted"));
  const editLabel = task.series ? "Изменить серию" : "Изменить";
  row.append(check, copy, action(editLabel, () => openTask(task.series ?? task), editLabel + ": " + task.title));
  return row;
}

function render() {
  filterOptions();
  const visible = book.tasks.filter(matchesFilters);
  byId("task-count").textContent = visible.length + " из " + book.tasks.length;
  byId("task-list").replaceChildren(...(visible.length
    ? visible.map(taskRow)
    : [element("p", book.tasks.length ? "По этим фильтрам задач нет." : "Задач пока нет. Добавьте первую задачу.", "empty")]));
  if (view === "catalog") renderCatalog();
  byId("planning-toolbar").hidden = view !== "day" && view !== "week";
  byId("day-controls").hidden = view !== "day";
  byId("page-date").textContent = formatHeading.format(new Date());
  if (view === "day" || view === "week") {
    byId("plan-date").value = planDate;
    if (view === "day") {
      byId("page-date").textContent = formatHeading.format(new Date(planDate + "T12:00:00"));
      renderDay();
    } else {
      const monday = dates.monday(planDate);
      const week = weekDates(monday);
      byId("page-date").textContent = dateLabel(monday) + " — " + dateLabel(week.at(-1));
      renderWeek();
    }
  }
}

function showView(next) {
  view = next;
  for (const button of byId("navigation").querySelectorAll("[data-view]")) {
    const current = next === button.dataset.view;
    byId(button.dataset.view).hidden = !current;
    if (current) button.setAttribute("aria-current", "page");
    else button.removeAttribute("aria-current");
  }
  byId("page-title").textContent = { inbox: "Входящие", day: "План дня", week: "План недели", catalog: "Справочники" }[next];
  message("notice");
  render();
}

function changeDate(date) {
  if (!validDate(date)) {
    byId("plan-date").value = planDate;
    message("notice", "Выберите дату с годом от 0001 до 9999.");
    return;
  }
  planDate = date;
  book.selectedDate = date;
  save();
  render();
}

function weekDates(monday) {
  return Array.from({ length: 7 }, (_, index) => dates.shift(monday, index)).filter(Boolean);
}

const minute = text => text.split(":").reduce((hours, next) => hours * 60 + Number(next), 0);
const clock = value => [Math.floor(value / 60), value % 60].map(part => String(part).padStart(2, "0")).join(":");
const timeRange = (start, end) => clock(start) + "–" + clock(end);
const daySettings = date => book.days[date] ?? { start: 600, end: 1080, unavailable: false, fixed: [] };
const personalStart = 480;
const personalEnd = 1260;
const outsideWork = task => Boolean(task.zone && task.zone !== "work");

function isPersonalTime(task) {
  return task.direction === "personal" || (task.direction === "business" && task.entity === "forest");
}

function repeatsOn(task, date) {
  const start = task.repeatFrom;
  if (!task.repeat || date <= start) return false;
  if (task.repeat === "daily") return true;
  if (task.repeat === "weekly") {
    const days = (Date.parse(date) - Date.parse(start)) / 86400000;
    return days % 7 === 0;
  }
  const last = new Date(date.slice(0, 7) + "-01T12:00:00Z");
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  return Number(date.slice(8)) === Math.min(Number(start.slice(8)), last.getUTCDate());
}

function occurrenceTask(series, origin, override) {
  return {
    ...series, id: series.id + "@" + origin, series, origin,
    date: override?.date ?? origin, done: override?.done ?? false
  };
}

function tasksForDate(date) {
  const result = [];
  for (const task of book.tasks) {
    if (task.date === date) result.push(task);
    if (!task.repeat) continue;
    const overrides = task.overrides ?? [];
    const scheduled = overrides.find(item => item.origin === date);
    if (!scheduled && repeatsOn(task, date)) result.push(occurrenceTask(task, date));
    for (const item of overrides) {
      if (item.date === date) result.push(occurrenceTask(task, item.origin, item));
    }
  }
  return result;
}

function updateOccurrence(task, fields) {
  if (!task.series) {
    Object.assign(task, fields);
    return;
  }
  const overrides = task.series.overrides;
  const existing = overrides.find(item => item.origin === task.origin);
  if (existing) Object.assign(existing, fields);
  else overrides.push({ origin: task.origin, date: task.date, done: task.done, ...fields });
  Object.assign(task, fields);
}

// Первый подходящий непрерывный интервал и подбор вокруг встреч из «Пульса дня».
function availability(day, fixed) {
  const ranges = [];
  let cursor = day.start;
  for (const block of fixed) {
    if (cursor < block.start) ranges.push({ start: cursor, end: block.start });
    cursor = Math.max(cursor, block.end);
  }
  if (cursor < day.end) ranges.push({ start: cursor, end: day.end });
  return ranges;
}

function taskWindows(day, meetings, zone) {
  if (day.unavailable) return [];
  if (!zone || zone === "work") return availability(day, meetings);
  return [
    { start: personalStart, end: Math.min(day.start, personalEnd), zone: "morning" },
    { start: Math.max(day.end, personalStart), end: personalEnd, zone: "evening" }
  ].filter(gap => gap.end > gap.start && (zone === "outside" || gap.zone === zone));
}

function pinnedTaskFits(task, ignoredId) {
  const { date, startAt, duration, zone } = task;
  const day = daySettings(date);
  const end = startAt + duration;
  const windows = taskWindows(day, [...day.fixed].sort((a, b) => a.start - b.start), zone);
  return windows.some(gap => gap.start <= startAt && end <= gap.end)
    && !tasksForDate(date).some(other => other.id !== ignoredId && !other.done && other.startAt != null
      && other.startAt < end && other.startAt + other.duration > startAt);
}

function makePlan(date) {
  const day = daySettings(date);
  const tasks = tasksForDate(date);
  const fixed = [...day.fixed].sort((a, b) => a.start - b.start);
  const capacity = day.unavailable ? 0 : day.end - day.start;
  const workFree = taskWindows(day, fixed, "work");
  const personalFree = taskWindows(day, fixed, "outside");
  const slots = fixed.map(meeting => ({ ...meeting, type: "meeting" }));
  const outside = [];
  const pending = tasks.filter(task => !task.done).sort((a, b) => Number(a.startAt == null) - Number(b.startAt == null)
    || a.priority - b.priority
    || (a.due || "9999").localeCompare(b.due || "9999"));
  const meetingTime = fixed.reduce((sum, item) => sum + item.end - item.start, 0);
  let load = meetingTime;
  let overtime = 0;
  let personalLoad = 0;
  for (const task of pending) {
    const outsideOffice = outsideWork(task);
    const personal = outsideOffice && isPersonalTime(task);
    if (personal) personalLoad += task.duration;
    else if (outsideOffice) overtime += task.duration;
    else load += task.duration;
    const free = outsideOffice ? personalFree : workFree;
    const index = free.findIndex(block => (task.startAt ?? block.start) >= block.start
      && (task.startAt ?? block.start) + task.duration <= block.end
      && (!outsideOffice || task.zone === "outside" || block.zone === task.zone));
    if (index < 0) {
      outside.push(task);
      continue;
    }
    const gap = free[index];
    const start = task.startAt ?? gap.start;
    const end = start + task.duration;
    slots.push({ type: "task", start, end, task, zone: personal ? "personal" : outsideOffice ? "overtime" : "work" });
    const remainder = [];
    if (gap.start < start) remainder.push({ ...gap, end: start });
    if (end < gap.end) remainder.push({ ...gap, start: end });
    free.splice(index, 1, ...remainder);
  }
  return {
    day, tasks, load, capacity, outside, slots: slots.sort((a, b) => a.start - b.start),
    overload: Math.max(0, load - capacity) + overtime, overtime, personalLoad, meetingTime,
    personalFree: personalFree.reduce((sum, gap) => sum + gap.end - gap.start, 0)
  };
}

function renderProjectSummary(id, plans) {
  const list = element("dl");
  for (const project of ["vernada", "forest"]) {
    const name = entityName(project);
    if (!name) continue;
    let work = 0;
    let outside = 0;
    for (const { tasks } of plans) {
      for (const task of tasks) {
        if (task.done || task.entity !== project || task.direction !== "business") continue;
        if (outsideWork(task)) outside += task.duration;
        else work += task.duration;
      }
    }
    const group = element("div");
    const breakdown = "работа " + durationLabel(work) + " · вне работы " + durationLabel(outside);
    group.append(element("dt", name), element("dd", durationLabel(work + outside) + " · " + breakdown));
    list.append(group);
  }
  byId(id).replaceChildren(element("h2", "Нагрузка по проектам"), list);
}

function metrics(target, values) {
  target.replaceChildren(...values.map(([label, amount, warning]) => {
    const card = element("div", undefined, "metric" + (warning ? " metric-warning" : ""));
    card.append(element("span", label), element("strong", amount));
    return card;
  }));
}

function dayTask(task, outside) {
  const row = taskRow(task);
  if (!task.done) {
    const move = action("Перенести", () => openMove(task), "Перенести: " + task.title);
    move.className = "small";
    row.lastElementChild.className = "small";
    const buttons = element("div", undefined, "row-actions");
    buttons.append(row.lastElementChild, move);
    row.append(buttons);
  }
  if (outside) row.children[1].append(element("span", "Не поместилась в расписание", "warning-text"));
  return row;
}

function weekTask(task, outside) {
  const row = element("div", undefined, "week-task" + (task.done ? " is-done" : ""));
  const checkbox = element("input");
  checkbox.type = "checkbox";
  checkbox.checked = task.done;
  checkbox.dataset.taskId = task.id;
  checkbox.setAttribute("aria-label", "Выполнено: " + task.title);
  checkbox.addEventListener("change", () => toggleTask(task, checkbox.checked));
  const title = action(task.title, () => openTask(task.series ?? task), "Изменить" + (task.series ? " серию: " : ": ") + task.title);
  title.className = "week-task-title";
  const details = [durationLabel(task.duration), entityName(task.entity), outsideWork(task) ? zones[task.zone] : ""].filter(Boolean);
  const copy = element("div");
  copy.append(title, element("div", details.join(" · "), "muted day-load"));
  if (outside) copy.append(element("span", "Вне расписания", "warning-text"));
  row.append(checkbox, copy);
  return row;
}

function renderDay() {
  const plan = makePlan(planDate);
  renderProjectSummary("day-projects", [plan]);
  metrics(byId("day-metrics"), [
    ["Рабочее время", durationLabel(plan.capacity)], ["Нагрузка в рабочие часы", durationLabel(plan.load)],
    [plan.overload ? "Перегрузка" : "Свободно в рабочие часы", durationLabel(plan.overload || plan.capacity - plan.load), plan.overload],
    ["Свободно вне рабочих часов", durationLabel(plan.personalFree)],
    ["Вне расписания", String(plan.outside.length), plan.outside.length]
  ]);
  byId("day-window").textContent = plan.capacity ? timeRange(plan.day.start, plan.day.end) : "Нет доступного времени";
  const slots = plan.slots.map(slot => {
    const row = element("div", undefined, "slot slot-" + slot.type + (slot.zone ? " slot-" + slot.zone : ""));
    row.append(element("span", timeRange(slot.start, slot.end), "slot-time"));
    const title = element("div");
    title.append(element("strong", slot.type === "meeting" ? slot.name : slot.task.title));
    if (slot.zone === "personal") title.append(element("div", "Вне рабочих часов", "muted"));
    if (slot.zone === "overtime") title.append(element("div", "Работа вне рабочих часов", "warning-text"));
    row.append(title);
    if (slot.type === "meeting") {
      const edit = action("Изменить", () => openMeeting(slot), "Изменить встречу: " + slot.name);
      edit.className = "small";
      row.append(edit);
    }
    return row;
  });
  byId("timeline").replaceChildren(...(slots.length ? slots : [element("p", "Запланированных интервалов пока нет.", "empty")]));
  const outside = new Set(plan.outside.map(task => task.id));
  const rows = [...plan.outside, ...plan.tasks.filter(task => !outside.has(task.id))].map(task => dayTask(task, outside.has(task.id)));
  byId("day-tasks").replaceChildren(...(rows.length ? rows : [element("p", "Добавьте задачу на этот день или назначьте дату во входящих.", "empty")]));
}

function usableSuggestionWindows(entry, scope, reserved, includeWeekendDaytime) {
  const { date, plan, weekend, notBefore } = entry;
  const { day } = plan;
  if (day.unavailable) return [];
  let ranges;
  if (scope === "work") ranges = [{ start: day.start, end: day.end }];
  else {
    ranges = taskWindows(day, [], "outside");
    if (weekend && includeWeekendDaytime && scope === "leisure") {
      ranges.push({ start: Math.max(personalStart, day.start), end: Math.min(personalEnd, day.end) });
    }
  }
  const occupied = [...plan.slots, ...reserved.filter(item => item.date === date)].sort((a, b) => a.start - b.start);
  return ranges.flatMap(range => {
    const start = Math.max(range.start, notBefore);
    if (start >= range.end) return [];
    const blocks = occupied.map(slot => ({
      start: Math.max(start, slot.start), end: Math.min(range.end, slot.end)
    })).filter(slot => slot.start < slot.end);
    return availability({ start, end: range.end }, blocks);
  });
}

function suggestWeek(week, plans, ideas, includeWeekendDaytime, now = new Date()) {
  const localToday = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
  const entries = week.map((date, index) => {
    const weekday = new Date(date + "T12:00:00Z").getUTCDay();
    return { date, plan: plans[index], weekend: weekday === 0 || weekday === 6,
      notBefore: date === localToday ? now.getHours() * 60 + now.getMinutes() : 0 };
  }).filter(entry => entry.date >= localToday);
  const rotation = Math.floor(Date.parse(week[0]) / (7 * 86400000));
  const offset = ((rotation % ideas.leisure.length) + ideas.leisure.length) % ideas.leisure.length;
  const leisure = [...ideas.leisure.slice(offset), ...ideas.leisure.slice(0, offset)];
  const proposals = [];
  const profiles = [
    { group: "Личное · будни", scope: "leisure", weekend: false, anchor: 18 * 60 + 30, options: leisure },
    { group: "Личное · выходные", scope: "leisure", weekend: true, anchor: 14 * 60, options: [...ideas.venues, ...leisure] },
    { group: "VERNADA", scope: "work", weekend: false, anchor: 16 * 60, options: [ideas.projects.vernada] },
    { group: "Живой лес", scope: "outside", anchor: 19 * 60, options: [ideas.projects.forest] }
  ];
  for (const profile of profiles) {
    const eligible = entries.filter(entry => profile.weekend === undefined || entry.weekend === profile.weekend);
    const possible = [];
    for (const entry of eligible) {
      const windows = usableSuggestionWindows(entry, profile.scope, proposals, includeWeekendDaytime);
      for (const [rank, idea] of profile.options.entries()) {
        if (proposals.some(proposal => proposal.idea === idea)
          || plans.some(plan => plan.tasks.some(task => task.suggestionKey === suggestionKey(idea)))) continue;
        if ((idea.from && entry.date < idea.from) || (idea.through && entry.date > idea.through)) continue;
        for (const gap of windows) {
          const first = Math.max(gap.start, idea.opens ?? 0);
          const last = Math.min(gap.end, idea.closes ?? 1440) - idea.minutes;
          if (last < first) continue;
          const start = Math.min(Math.max(first, profile.anchor), last);
          possible.push({ date: entry.date, start, end: start + idea.minutes, group: profile.group, idea, rank,
            distance: Math.abs(start - profile.anchor) });
        }
      }
    }
    // Сначала подходящая идея, затем предпочтительное время. Слоты не пересекаются.
    possible.sort((a, b) => a.rank - b.rank || a.distance - b.distance || a.date.localeCompare(b.date));
    if (possible.length) proposals.push(possible[0]);
  }
  return proposals.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
}

function sourceLink(item) {
  const link = element("a", item.source);
  link.href = item.url;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function suggestionKey(idea) {
  return idea.title + "|" + idea.url;
}

function openSuggestion(idea, date, startAt, project) {
  const day = daySettings(date);
  const duration = idea.minutes ?? 60;
  openTask(null, {
    title: idea.title,
    description: "Источник: " + idea.url,
    direction: project ? "business" : "personal",
    entity: project || "personal-5",
    date, duration, startAt,
    zone: startAt == null || (startAt >= day.start && startAt + duration <= day.end) ? "work" : "outside",
    suggestionKey: suggestionKey(idea)
  });
}

function renderSuggestions(week, plans) {
  const target = byId("suggestions-list");
  if (typeof weeklyIdeas === "undefined") {
    target.replaceChildren(element("p", "Подборка недоступна. Проверьте, что файл suggestions.js находится рядом с index.html.", "muted"));
    return;
  }
  const proposals = suggestWeek(week, plans, weeklyIdeas, byId("weekend-daytime").checked);
  const intro = element("p", "Слоты рассчитаны по вашему плану. Время внешних событий и билеты уточняйте у организатора.", "muted");
  const cards = element("div", undefined, "suggestion-cards");
  for (const proposal of proposals) {
    const card = element("article", undefined, "suggestion-card");
    const weekday = formatHeading.format(new Date(proposal.date + "T12:00:00"));
    const project = proposal.group === "VERNADA" ? "vernada" : proposal.group === "Живой лес" ? "forest" : "";
    const add = action("Добавить в план", () => openSuggestion(proposal.idea, proposal.date, proposal.start, project), "Добавить в план: " + proposal.idea.title);
    add.className = "small";
    const controls = element("div", undefined, "suggestion-actions");
    controls.append(sourceLink(proposal.idea), add);
    card.append(element("p", proposal.group + " · " + weekday + " · " + timeRange(proposal.start, proposal.end), "muted"),
      element("h3", proposal.idea.title), controls);
    cards.append(card);
  }
  if (!proposals.length) cards.append(element("p", "На этой неделе нет подходящих будущих окон.", "muted"));
  const events = weeklyIdeas.events.filter(event => event.through >= today() && event.from <= week.at(-1) && event.through >= week[0]);
  const alternatives = element("details", undefined, "suggestion-sources");
  alternatives.append(element("summary", "Афиши для альтернатив"));
  const sources = element("ul");
  for (const idea of weeklyIdeas.leisure) {
    const item = element("li");
    item.append(sourceLink(idea), document.createTextNode(" · " + idea.title.toLowerCase()));
    sources.append(item);
  }
  alternatives.append(sources);
  const items = [intro, cards, alternatives];
  if (events.length) {
    const agenda = element("div", undefined, "suggestion-agenda");
    agenda.append(element("h3", "Деловые события на этой неделе"));
    const list = element("ul");
    for (const event of events) {
      const item = element("li");
      item.append(element("strong", event.title),
        document.createTextNode(" · " + dateLabel(event.from) + " — " + dateLabel(event.through)
          + " · " + event.projects.map(id => entityName(id) ?? id).join(", ") + " · "), sourceLink(event));
      if (!plans.some(plan => plan.tasks.some(task => task.suggestionKey === suggestionKey(event)))) {
        const date = week.find(day => day >= today() && day >= event.from && day <= event.through);
        const add = action("Добавить в план", () => openSuggestion(event, date, null, event.projects[0]), "Добавить в план: " + event.title);
        add.className = "small";
        item.append(" ", add);
      }
      list.append(item);
    }
    agenda.append(list);
    items.push(agenda);
  }
  items.push(element("p", "Афиши сверены " + dateLabel(weeklyIdeas.checked) + ". Добавление нужно подтвердить в карточке задачи.", "muted"));
  target.replaceChildren(...items);
}

function weekBreakdown(plans, completedOnly, baseline) {
  const categories = {
    clients: { name: "Клиенты", color: "#914659", minutes: 0 },
    vernada: { name: entityName("vernada") ?? "VERNADA", color: "#bd7e8e", minutes: 0 },
    forest: { name: entityName("forest") ?? "Живой лес", color: "#668373", minutes: 0 },
    personal: { name: "Личное", color: "#b48250", minutes: 0 },
    other: { name: "Другие бизнес-проекты", color: "#766687", minutes: 0 },
    meetings: { name: "Фиксированные встречи", color: "#aa9a6b", minutes: 0 },
    unclassified: { name: "Без направления", color: "#847a79", minutes: 0 }
  };
  for (const plan of plans) {
    if (!completedOnly) categories.meetings.minutes += plan.meetingTime;
    for (const task of plan.tasks) {
      if (completedOnly && !task.done) continue;
      let key = "unclassified";
      if (task.direction === "client") key = "clients";
      if (task.direction === "personal") key = "personal";
      if (task.direction === "business") key = ["vernada", "forest"].includes(task.entity) ? task.entity : "other";
      categories[key].minutes += task.duration;
    }
  }
  return Object.entries(categories).map(([id, category]) => ({
    ...category, id, minutes: baseline ? (baseline[id] ?? 0) : category.minutes
  }));
}

function weekLoadAdvice(week, plans) {
  const ranked = plans.map((plan, index) => ({ plan, date: week[index] }))
    .sort((a, b) => b.plan.overload - a.plan.overload);
  const peak = ranked[0];
  if (peak.plan.overload) {
    const spare = plans.some(plan => !plan.overload && plan.capacity > plan.load);
    const next = spare
      ? "Перенесите одну гибкую рабочую задачу на день с подходящим свободным окном."
      : "Пересмотрите объём задач или сроки до добавления новых обязательств.";
    return dateLabel(peak.date) + " — самый напряжённый день. Перегрузка " + durationLabel(peak.plan.overload) + ". " + next;
  }
  if (plans.some(plan => plan.outside.length)) {
    return "Некоторые задачи не помещаются целиком. Подберите для них более длинное свободное окно или разбейте задачу на этапы.";
  }
  const activeLoad = plans.reduce((sum, plan) => sum + plan.load + plan.personalLoad, 0);
  if (!activeLoad) {
    return plans.some(plan => plan.tasks.length)
      ? "Открытых задач и встреч на неделю нет. Сохраните свободные окна для отдыха или новых приоритетов."
      : "На эту неделю пока ничего не запланировано. Выберите главные задачи и заранее оставьте время на отдых.";
  }
  const capacity = plans.reduce((sum, plan) => sum + plan.capacity, 0);
  const workingLoad = plans.reduce((sum, plan) => sum + plan.load, 0);
  if (capacity && workingLoad >= capacity * 0.85) {
    return "Рабочие окна почти заполнены. Оставьте резерв на срочные задачи и встречи.";
  }
  return "Рабочей перегрузки нет. Оставьте часть свободного времени про запас и защитите одно окно для отдыха.";
}

function weekPie(label, categories) {
  const total = categories.reduce((sum, category) => sum + category.minutes, 0);
  let start = 0;
  const segments = categories.filter(category => category.minutes).map(category => {
    const end = start + category.minutes;
    const segment = category.color + " " + (100 * start / total) + "% " + (100 * end / total) + "%";
    start = end;
    return segment;
  });
  const pie = element("div", undefined, "week-pie");
  if (total) pie.style.setProperty("--pie", "conic-gradient(" + segments.join(", ") + ")");
  pie.setAttribute("aria-hidden", "true");
  const card = element("div", undefined, "week-pie-card");
  card.append(element("h3", label), pie, element("p", durationLabel(total), "week-pie-total"));
  return card;
}

function renderWeekReview(week, plans) {
  const baseline = book.weekBaselines?.[week[0]];
  const planned = weekBreakdown(plans, false, baseline);
  const done = weekBreakdown(plans, true);
  const button = byId("freeze-week");
  button.disabled = Boolean(baseline) || !planned.some(category => category.minutes);
  button.textContent = baseline ? "Исходный план сохранён" : "Сохранить исходный план";
  byId("week-review-note").textContent = baseline
    ? "Исходный план и оценки выполненных задач. У встреч пока нет отметки о выполнении."
    : "Текущий план и оценки выполненных задач. Сохраните исходный план, чтобы зафиксировать его до изменений.";
  byId("week-advice").textContent = weekLoadAdvice(week, plans);
  const charts = element("div", undefined, "week-pie-pair");
  charts.append(weekPie(baseline ? "Исходный план" : "Текущий план", planned), weekPie("Выполнено", done));
  const legend = element("ul", undefined, "week-pie-legend");
  const legendHeading = element("li");
  legendHeading.className = "legend-heading";
  legendHeading.append(element("span"), element("strong", "Категория"), element("strong", "План"), element("strong", "Готово"));
  legend.append(legendHeading);
  for (const [index, category] of planned.entries()) {
    if (!category.minutes && !done[index].minutes) continue;
    const item = element("li");
    const dot = element("span", undefined, "week-pie-dot");
    dot.style.setProperty("--slice-color", category.color);
    dot.setAttribute("aria-hidden", "true");
    item.append(dot, element("span", category.name), element("strong", durationLabel(category.minutes)),
      element("span", durationLabel(done[index].minutes), "muted"));
    legend.append(item);
  }
  byId("week-breakdown").replaceChildren(charts, legend);
  const days = element("ul", undefined, "overload-days");
  for (const [index, plan] of plans.entries()) {
    const date = week[index];
    const label = new Intl.DateTimeFormat("ru-RU", { weekday: "short", day: "numeric" }).format(new Date(date + "T12:00:00"));
    const originalOverload = baseline?.overload?.[date];
    const item = element("li", undefined, plan.overload || originalOverload ? "overload-hot" : "");
    item.append(element("span", label), element("strong", plan.overload ? "+" + durationLabel(plan.overload) : "—"));
    if (originalOverload != null && originalOverload !== plan.overload) {
      item.append(element("small", "Было " + durationLabel(originalOverload)));
    }
    days.append(item);
  }
  byId("week-overload").replaceChildren(element("h3", "Рабочая перегрузка по дням"), days);
}

function renderWeek() {
  const monday = dates.monday(planDate);
  const week = weekDates(monday);
  const plans = week.map(makePlan);
  renderWeekReview(week, plans);
  renderProjectSummary("week-projects", plans);
  renderSuggestions(week, plans);
  const total = field => plans.reduce((sum, plan) => sum + plan[field], 0);
  const overloaded = plans.filter(plan => plan.overload > 0).length;
  metrics(byId("week-metrics"), [
    ["Рабочее время", durationLabel(total("capacity"))],
    ["Нагрузка в рабочие часы", durationLabel(total("load"))],
    ["Свободно вне рабочих часов", durationLabel(total("personalFree"))],
    ["Дней с перегрузкой", String(overloaded), overloaded]
  ]);
  const cards = plans.map((plan, index) => {
    const date = week[index];
    const card = element("article", undefined, "panel week-day");
    if (date === planDate) card.classList.add("selected-day");
    const link = action(formatHeading.format(new Date(date + "T12:00:00")), () => {
      changeDate(date);
      showView("day");
      byId("plan-date").focus();
    });
    link.className = "day-link";
    const heading = element("h2");
    heading.append(link);
    card.append(heading);
    const bar = element("progress");
    bar.max = Math.max(plan.capacity, 1);
    bar.value = Math.min(plan.load, bar.max);
    bar.setAttribute("aria-label", "Заполнение дня");
    card.append(bar, element("p", durationLabel(plan.load) + " из " + durationLabel(plan.capacity), "muted day-load"));
    if (plan.overload) card.append(element("p", "+" + durationLabel(plan.overload) + " сверх плана", "warning-text"));
    if (plan.personalLoad) card.append(element("p", "Личное и «Живой лес» вне работы · " + durationLabel(plan.personalLoad), "muted day-load"));
    if (plan.outside.length) card.append(element("p", "Вне расписания: " + plan.outside.length, "warning-text"));
    for (const meeting of plan.day.fixed) card.append(element("div", timeRange(meeting.start, meeting.end) + " · " + meeting.name, "week-meeting"));
    const outside = new Set(plan.outside.map(task => task.id));
    for (const task of plan.tasks) card.append(weekTask(task, outside.has(task.id)));
    if (!plan.tasks.length && !plan.day.fixed.length) card.append(element("p", "Нет задач и встреч", "muted day-load"));
    return card;
  });
  byId("week-days").replaceChildren(...cards);
}

byId("freeze-week").addEventListener("click", () => {
  const monday = dates.monday(planDate);
  book.weekBaselines ??= {};
  if (book.weekBaselines[monday]) return;
  const week = weekDates(monday);
  const plans = week.map(makePlan);
  const totals = weekBreakdown(plans, false);
  book.weekBaselines[monday] = Object.fromEntries(totals.map(category => [category.id, category.minutes]));
  book.weekBaselines[monday].overload = Object.fromEntries(week.map((date, index) => [date, plans[index].overload]));
  save();
  renderWeek();
  message("notice", "Исходный план недели сохранён для сравнения.");
});

function openMove(task) {
  movingTask = task;
  byId("move-name").textContent = task.title;
  byId("move-form").elements.namedItem("date").value = dates.shift(task.date, 1) || task.date;
  message("move-error");
  byId("move-dialog").showModal();
}

byId("move-form").addEventListener("submit", event => {
  event.preventDefault();
  const date = event.currentTarget.elements.namedItem("date").value;
  if (!validDate(date)) {
    message("move-error", "Выберите дату с годом от 0001 до 9999.");
    return;
  }
  if (movingTask.startAt != null && !pinnedTaskFits({ ...movingTask, date }, movingTask.id)) {
    message("move-error", "На новой дате точное время занято или вне выбранного интервала. Измените начало в карточке задачи.");
    return;
  }
  updateOccurrence(movingTask, { date });
  byId("move-dialog").close();
  save();
  render();
  message("notice", "Задача перенесена на " + dateLabel(movingTask.date) + ".");
  byId("plan-date").focus();
});

function openHours() {
  const form = byId("hours-form");
  const day = daySettings(planDate);
  form.querySelector(".dialog-date").textContent = dateLabel(planDate);
  form.elements.start.value = clock(day.start);
  form.elements.end.value = clock(day.end);
  form.elements.unavailable.checked = day.unavailable;
  message("hours-error");
  byId("hours-dialog").showModal();
}

byId("hours-form").addEventListener("submit", event => {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  const day = daySettings(planDate);
  const start = minute(fields.start.value);
  const end = minute(fields.end.value);
  const unavailable = fields.unavailable.checked;
  if (end <= start) {
    message("hours-error", "Конец дня должен быть позже начала.");
    return;
  }
  if (day.fixed.some(meeting => unavailable || meeting.start < start || meeting.end > end)) {
    message("hours-error", "Сначала перенесите или уберите встречи, которые выходят за новые границы.");
    return;
  }
  book.days[planDate] = { ...day, start, end, unavailable };
  byId("hours-dialog").close();
  save();
  render();
  message("notice", "Доступное время обновлено.");
});

function openMeeting(meeting = null) {
  activeMeeting = meeting;
  const form = byId("meeting-form");
  const day = daySettings(planDate);
  form.reset();
  form.querySelector(".dialog-date").textContent = dateLabel(planDate);
  if (meeting) form.elements.namedItem("name").value = meeting.name;
  form.elements.start.value = clock(meeting?.start ?? day.start);
  form.elements.end.value = clock(meeting?.end ?? Math.min(day.start + 60, day.end));
  byId("remove-meeting").hidden = !meeting;
  message("meeting-error");
  byId("meeting-dialog").showModal();
}

function applyMeetings(fixed, notice) {
  book.days[planDate] = { ...daySettings(planDate), fixed };
  byId("meeting-dialog").close();
  save();
  render();
  message("notice", notice);
  byId("add-meeting").focus();
}

byId("meeting-form").addEventListener("submit", event => {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  const day = daySettings(planDate);
  const name = fields.namedItem("name").value.trim();
  const start = minute(fields.start.value);
  const end = minute(fields.end.value);
  const others = day.fixed.filter(meeting => meeting.id !== activeMeeting?.id);
  if (!name || day.unavailable || end <= start || start < day.start || end > day.end) {
    message("meeting-error", "Укажите название и время встречи внутри доступного интервала дня.");
    return;
  }
  if (others.some(meeting => start < meeting.end && end > meeting.start)) {
    message("meeting-error", "Это время пересекается с другой встречей.");
    return;
  }
  if (tasksForDate(planDate).some(task => !task.done && task.startAt != null
    && task.startAt < end && task.startAt + task.duration > start)) {
    message("meeting-error", "Это время уже занято задачей с точным началом.");
    return;
  }
  applyMeetings([...others, { id: activeMeeting?.id ?? crypto.randomUUID(), name, start, end }], "Встреча сохранена. План пересчитан.");
});

byId("remove-meeting").addEventListener("click", () => {
  applyMeetings(daySettings(planDate).fixed.filter(meeting => meeting.id !== activeMeeting.id), "Встреча убрана. План пересчитан.");
});

function renderCatalog() {
  const groups = Object.entries(directions).map(([direction, title]) => {
    const panel = element("section", undefined, "panel");
    const heading = element("div", undefined, "section-header");
    const add = action("Добавить", () => openEntity(direction), "Добавить: " + entityCaptions[direction]);
    add.className = "small";
    heading.append(element("h2", title), add);
    panel.append(heading);
    const entries = entities(direction);
    if (!entries.length) panel.append(element("p", "Список пока пуст.", "empty"));
    for (const entry of entries) {
      const item = element("div", undefined, "catalog-item");
      const header = element("div", undefined, "section-header");
      const edit = action("Изменить", () => openEntity(direction, "", entry), "Изменить: " + entry.name);
      edit.className = "small";
      header.append(element("strong", entry.name), edit);
      item.append(header);
      if (direction !== "personal") {
        const children = element("ul");
        for (const child of entities(direction, entry.id)) {
          const li = element("li");
          const rename = action(child.name, () => openEntity(direction, entry.id, child), "Изменить: " + child.name);
          rename.className = "small";
          li.append(rename);
          children.append(li);
        }
        if (children.childElementCount) item.append(children);
        const addChild = action(direction === "client" ? "Добавить проект" : "Добавить этап",
          () => openEntity(direction, entry.id));
        addChild.className = "small";
        item.append(addChild);
      }
      panel.append(item);
    }
    return panel;
  });
  byId("catalog-groups").replaceChildren(...groups);
}

function openEntity(direction, parent = "", entry = null) {
  activeEntity = { direction, parent, entry };
  const target = parent ? (direction === "client" ? "проект клиента" : "этап") : entityCaptions[direction].toLowerCase();
  byId("entity-dialog-title").textContent = (entry ? "Изменить " : "Добавить ") + target;
  const input = byId("entity-form").elements.namedItem("name");
  input.value = entry?.name ?? "";
  message("entity-error");
  byId("entity-dialog").showModal();
  input.focus();
}

byId("entity-form").addEventListener("submit", event => {
  event.preventDefault();
  const { direction, parent, entry } = activeEntity;
  const input = event.currentTarget.elements.namedItem("name");
  const name = input.value.trim();
  if (!name || name.length > 100) {
    message("entity-error", "Введите название от 1 до 100 символов.");
    input.focus();
    return;
  }
  if (entities(direction, parent).some(other => other !== entry && other.name.toLowerCase() === name.toLowerCase())) {
    message("entity-error", "Такая запись уже есть в этом списке.");
    input.focus();
    return;
  }
  if (entry) entry.name = name;
  else book.entities.push({ id: crypto.randomUUID(), direction, parent, name });
  byId("entity-dialog").close();
  save();
  render();
  message("notice", "Справочник обновлён.");
  byId("navigation").querySelector("[aria-current]").focus();
});

function openTask(task = null, proposal = null) {
  activeTask = task;
  activeSuggestion = proposal?.suggestionKey ?? task?.suggestionKey ?? "";
  const draft = task ?? proposal;
  taskForm.reset();
  message("title-error");
  message("task-error");
  taskField("title").removeAttribute("aria-invalid");
  byId("task-dialog-title").textContent = task ? "Изменить задачу" : "Новая задача";
  if (draft) {
    for (const name of ["title", "description", "priority", "duration", "due", "date"]) {
      if (draft[name] !== undefined) taskField(name).value = draft[name];
    }
    taskField("zone").value = draft.zone ?? "work";
    taskField("startAt").value = draft.startAt == null ? "" : clock(draft.startAt);
  }
  taskField("direction").value = draft?.direction ?? "";
  taskField("kind").value = draft?.kind ?? "";
  taskField("repeat").value = draft?.repeat ?? "";
  if (!draft && (view === "day" || view === "week")) taskField("date").value = planDate;
  taskSelectors(draft?.entity ?? "", draft?.subentity ?? "");
  byId("task-dialog").showModal();
  taskField("title").focus();
}

taskForm.addEventListener("submit", event => {
  event.preventDefault();
  const titleField = taskField("title");
  const title = titleField.value.trim();
  if (!title || title.length > 200) {
    titleField.setAttribute("aria-invalid", "true");
    message("title-error", title ? "Название должно быть не длиннее 200 символов." : "Введите название задачи.");
    titleField.focus();
    return;
  }
  message("title-error");
  titleField.removeAttribute("aria-invalid");
  const duration = taskField("duration").valueAsNumber;
  if (!taskField("duration").validity.valid) {
    message("task-error", "Укажите длительность целым числом от 1 до 1440 минут.");
    taskField("duration").focus();
    return;
  }
  const fields = {
    title, duration, description: taskField("description").value.trim(),
    priority: Number(taskField("priority").value), date: taskField("date").value, due: taskField("due").value,
    direction: taskField("direction").value, entity: taskField("entity").value,
    subentity: taskField("subentity").value, kind: byId("kind-label").hidden ? "" : taskField("kind").value,
    repeat: taskField("repeat").value, zone: taskField("zone").value,
    startAt: taskField("startAt").value ? minute(taskField("startAt").value) : null,
    suggestionKey: activeSuggestion
  };
  if ((fields.date && !validDate(fields.date)) || (fields.due && !validDate(fields.due))) {
    message("task-error", "Укажите корректные даты.");
    return;
  }
  if (fields.repeat && !fields.date) {
    message("task-error", "Для повторения укажите первую дату в плане.");
    taskField("date").focus();
    return;
  }
  if (fields.startAt != null && (!fields.date || (!activeTask?.done && !pinnedTaskFits(fields, activeTask?.id)))) {
    message("task-error", "Укажите дату и свободное точное начало внутри выбранного интервала.");
    taskField("startAt").focus();
    return;
  }
  if (fields.startAt != null && fields.startAt + fields.duration > 1440) {
    message("task-error", "Задача с точным началом должна завершаться в тот же день.");
    return;
  }
  fields.repeatFrom = fields.repeat ? (activeTask?.date === fields.date && activeTask.repeatFrom ? activeTask.repeatFrom : fields.date) : "";
  if (activeTask) {
    const overrides = activeTask.overrides ?? [];
    fields.overrides = overrides.filter(item => repeatsOn(fields, item.origin));
    for (const item of overrides) {
      if (!fields.overrides.includes(item)) {
        book.tasks.push({ ...activeTask, id: crypto.randomUUID(), date: item.date, done: item.done,
          repeat: "", repeatFrom: "", overrides: [] });
      }
    }
    Object.assign(activeTask, fields);
  } else book.tasks.unshift({ id: crypto.randomUUID(), done: false, overrides: [], ...fields });
  byId("task-dialog").close();
  save();
  render();
  message("notice", activeTask ? "Задача обновлена." : "Задача добавлена.");
  byId("add-task").focus();
});

for (const button of document.querySelectorAll("[data-close]")) {
  button.addEventListener("click", () => byId(button.dataset.close).close());
}
taskField("title").addEventListener("input", () => {
  message("title-error");
  taskField("title").removeAttribute("aria-invalid");
});
byId("add-task").addEventListener("click", () => openTask());
byId("load-demo").addEventListener("click", () => {
  if (book.tasks.length || Object.keys(book.days).length) {
    message("notice", "Для примера откройте приложение в пустом профиле браузера. Текущий план сохранён.");
    return;
  }
  const monday = dates.monday(today());
  const testClients = ["Бюро «Маяк»", "Студия «Клевер»", "Команда «Орбита»"];
  const clients = testClients.map(name => {
    const existing = entities("client").find(entry => entry.name === name);
    if (existing) return existing.id;
    const id = crypto.randomUUID();
    book.entities.push({ id, direction: "client", parent: "", name });
    return id;
  });
  let workstream = entities("client", clients[0]).find(entry => entry.name === "Закрытие месяца")?.id;
  if (!workstream) {
    workstream = crypto.randomUUID();
    book.entities.push({ id: workstream, direction: "client", parent: clients[0], name: "Закрытие месяца" });
  }
  const entries = [
    ["Подготовить пакет документов", 0, 240, 0, "client", clients[0], "static", workstream],
    ["Сверить закрытие периода", 0, 180, 1, "client", clients[1], "system"],
    ["Уточнить сценарии запуска", 0, 120, 2, "business", "forest", "project", "forest-0"],
    ["Подготовить план публикаций", 1, 150, 1, "business", "vernada", "project"],
    ["Разобрать вопросы команды", 1, 90, 2, "client", clients[2], "one"],
    ["Собрать вопросы для интервью", 2, 75, 1, "business", "forest", "project", "forest-0"],
    ["Прогулка", 2, 45, 2, "personal", "personal-0", "", "", "outside"],
    ["Проверить структуру отчёта", 3, 120, 0, "client", clients[0], "system", workstream],
    ["Подготовить материал рассылки", 4, 90, 1, "business", "vernada", "one"],
    ["Семейные планы на выходные", 5, 60, 2, "personal", "personal-2", ""],
    ["Уточнить вопросы к следующей неделе", null, 30, 2, "business", "vernada", "one"]
  ];
  book.tasks.push(...entries.map(([title, offset, duration, priority, direction, entity, kind, subentity = "", zone = "work"]) => {
    const date = offset === null ? "" : dates.shift(monday, offset);
    return { id: crypto.randomUUID(), title, description: "", date, due: date, duration, priority, direction, entity, kind,
      subentity, zone, done: false, repeat: "", repeatFrom: "", overrides: [] };
  }));
  const tuesday = dates.shift(monday, 1);
  book.days[tuesday] = { ...daySettings(tuesday), fixed: [
    { id: crypto.randomUUID(), name: "Встреча редакции", start: 780, end: 840 }
  ] };
  byId("filters").reset();
  changeDate(monday);
  showView("week");
  message("notice", "Демо-данные загружены. В понедельник есть перегрузка на 1 час.");
});
byId("open-backup").addEventListener("click", () => {
  byId("backup-form").reset();
  message("backup-error");
  byId("backup-dialog").showModal();
});
byId("backup-download").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify(book, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = element("a");
  link.href = url;
  link.download = "vernada-flow-" + today() + ".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
byId("backup-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = event.currentTarget.querySelector('[type="submit"]');
  const file = byId("backup-file").files[0];
  if (!file || button.disabled) return;
  button.disabled = true;
  try {
    const data = JSON.parse(await file.text());
    if (!validBook(data)) throw new Error("Invalid backup");
    if (!byId("backup-dialog").open || byId("backup-file").files[0] !== file) return;
    book = data;
    planDate = data.selectedDate;
    byId("filters").reset();
    byId("backup-dialog").close();
    save(true);
    render();
    message("notice", "Данные восстановлены из копии.");
  } catch {
    if (byId("backup-dialog").open) message("backup-error", "Не удалось восстановить данные. Выберите сохранённую копию VERNADA Flow в формате JSON.");
  } finally {
    button.disabled = false;
  }
});
byId("edit-hours").addEventListener("click", openHours);
byId("add-meeting").addEventListener("click", () => openMeeting());
byId("plan-date").addEventListener("change", event => {
  changeDate(event.target.value);
});
byId("today").addEventListener("click", () => changeDate(today()));
byId("previous-period").addEventListener("click", () => changeDate(dates.shift(planDate, view === "week" ? -7 : -1)));
byId("next-period").addEventListener("click", () => changeDate(dates.shift(planDate, view === "week" ? 7 : 1)));
options(taskField("direction"), Object.entries(directions), "Не выбрано");
options(taskField("kind"), Object.entries(kinds), "Не выбран");
options(filterField("direction"), Object.entries(directions), "Все");
options(filterField("kind"), Object.entries(kinds), "Все");
taskField("direction").addEventListener("change", () => taskSelectors("", ""));
taskField("entity").addEventListener("change", () => taskSelectors(taskField("entity").value, ""));
byId("filters").addEventListener("change", render);
byId("weekend-daytime").addEventListener("change", renderWeek);
for (const button of byId("navigation").querySelectorAll("[data-view]")) {
  button.addEventListener("click", () => showView(button.dataset.view));
}
render();
byId("startup-warning").hidden = true;
byId("workspace").hidden = false;
document.querySelector(".sidebar").inert = false;
if (selectedDateRecovered) {
  message("notice", "Недопустимая дата заменена сегодняшней. Сохранённые задачи открыты.");
  save();
} else if (storedDataInvalid) {
  showStorageWarning("Сохранённые данные не удалось прочитать. Они защищены от перезаписи.");
}
