// ===== Хранение данных =====
const STORAGE_KEY = 'traty';
const DATA_VERSION = 1;

// Пустая заготовка для самого первого запуска
function createEmptyData() {
  return {
    version: DATA_VERSION,
    cards: [],          // карты (шаг 3)
    operations: [],     // операции (шаг 4)
    categories: {
      expense: ['Образование', 'Бензин', 'Машина', 'Еда', 'Развлечения', 'Кредит', 'Прочее'],
      income: ['Зарплата', 'Прочее']
    },     // категории (заполним после твоего ответа ниже)
    budget: { monthlyLimit: 0 }, // лимит в тиынах (шаг 7)
    goal: null,         // цель накопления (шаг 8)
    plannedIncomes: []  // ожидаемые доходы (шаг 8)
  };
}

// Загрузка: достаём строку, превращаем в объект
function loadData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) return createEmptyData();

  try {
    return JSON.parse(saved);
  } catch (err) {
    // Строка испорчена: откладываем её в сторону, а не теряем
    localStorage.setItem(STORAGE_KEY + '_broken', saved);
    console.error('Данные повреждены, копия сохранена в traty_broken', err);
    return createEmptyData();
  }
}
const BANKS = {
  kaspi:   { name: 'Kaspi',   color: '#F14635' },
  halyk:   { name: 'Halyk',   color: '#00805F' },
  freedom: { name: 'Freedom', color: '#5DB64A' },
  other:   { name: 'Другой',  color: '#3A3A3C' },
  cash:    { name: 'Наличные', color: '#4A5D23' }   // счёт без номера и срока, только один активный
};
const isCash = card => card.bank === 'cash';

function addCard({ name, bank, number, expiry, color, initialBalance }) {
  const card = {
    id: crypto.randomUUID(),
    name,
    bank,                      // ключ из BANKS
    number,                    // СТРОКА из 16 цифр, без пробелов ('' у наличных)
    expiry,                    // 'ММ/ГГ' или ''
    color,
    initialBalance,            // в тиынах
    archived: false
  };
  data.cards.push(card);
  saveData();
  return card;
}

// Баланс = начальный + доходы − расходы − исходящие переводы + входящие переводы
function getCardBalance(cardId) {
  const card = data.cards.find(c => c.id === cardId);
  let balance = card.initialBalance;
  for (const op of data.operations) {
    if (op.type === 'income' && op.cardId === cardId) balance += op.amount;
    else if (op.type === 'expense' && op.cardId === cardId) balance -= op.amount;
    else if (op.type === 'transfer') {
      if (op.cardId === cardId) balance -= op.amount;     // ушло с этой карты
      if (op.toCardId === cardId) balance += op.amount;   // пришло на эту карту
    }
  }
  return balance;
}

// ===== Операции: данные =====
// Сегодня в формате ISO по МЕСТНОМУ времени (toISOString дал бы дату по UTC)
function todayISO() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function addOperation({ type, amount, category, cardId, toCardId, date, note }) {
  const op = { id: crypto.randomUUID(), type, amount, category, cardId, date, note };
  if (type === 'transfer') op.toCardId = toCardId;   // поле есть только у переводов
  data.operations.push(op);
  saveData();
  return op;
}
// ===== Деньги: тиыны → "1 234,50 ₸" =====
const moneyFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function formatMoney(tiyn) {
  return moneyFormat.format(tiyn / 100) + ' ₸';
}

// ===== Отрисовка стопки =====
const STEP = 56;          // насколько видна каждая карта в стопке
const CARD_HEIGHT = 200;
let selectedCardId = null;

// Рисует содержимое карты — для стопки и для превью.
// showFullNumber: true → "4111 1111 1111 1111", false → "•••• 1111"
function fillCardElement(el, card, showFullNumber = false) {
  el.style.background = card.color;
  el.innerHTML = `
    <div class="card-top"><div><div class="card-name"></div><div class="card-bank"></div></div></div>
    <div class="card-number"></div>
    <div class="card-expiry"></div>`;

  el.querySelector('.card-name').textContent = card.name;
  // У наличных вместо банка и номера — значок 💵
  el.querySelector('.card-bank').textContent = card.bank && !isCash(card) ? BANKS[card.bank].name : '';

  let numberText = isCash(card) ? '💵' : '';
  if (card.number) {
    numberText = showFullNumber ? groupDigits(card.number) : '•••• ' + card.number.slice(-4);
  }
  el.querySelector('.card-number').textContent = numberText;
  el.querySelector('.card-expiry').textContent = card.expiry;
}

function renderCards() {
  const wallet = document.getElementById('cards');
  wallet.innerHTML = '';
  const newEl = document.createElement('div');
  newEl.className = 'card card-new';
  newEl.innerHTML = `
    <div class="new-plus">+</div>
    <div>
      <div style="font-weight:600">Новый счёт</div>
      <div class="muted">Добавить карту</div>
    </div>`;
  newEl.addEventListener('click', () => openSheet());
  wallet.appendChild(newEl);
  const cards = data.cards.filter(c => !c.archived);

  for (const card of cards) {
    const el = document.createElement('div');
    el.className = 'card';
    el.dataset.id = card.id;
    fillCardElement(el, card);

    const gear = document.createElement('button');
    gear.type = 'button';
    gear.className = 'card-gear';
    gear.textContent = '⚙️';
    gear.addEventListener('click', (event) => {
      event.stopPropagation();   // не закрывать карту кликом по ⚙️
      openSheet(card.id);
    });
    el.appendChild(gear);

    el.addEventListener('click', () => {
      selectedCardId = (selectedCardId === card.id) ? null : card.id;
      updateStack();
    });
    wallet.appendChild(el);
  }
  updateStack();
}

// Только двигает уже созданные карты, поэтому работает анимация
function updateStack() {
  const wallet = document.getElementById('cards');
  const els = wallet.querySelectorAll('.card');

  els.forEach((el, i) => {
    el.classList.toggle('selected', !!selectedCardId && el.dataset.id === selectedCardId);
    if (!selectedCardId) {
      el.style.transform = `translateY(${i * STEP}px)`;
      el.classList.remove('card-hidden');
    } else if (el.dataset.id === selectedCardId) {
      el.style.transform = 'translateY(0)';
      el.classList.remove('card-hidden');
    } else {
      el.style.transform = `translateY(${CARD_HEIGHT + 40}px)`;
      el.classList.add('card-hidden');
    }
  });

  wallet.style.height = (els.length === 0) ? '0px'
    : selectedCardId ? CARD_HEIGHT + 'px'
    : ((els.length - 1) * STEP + CARD_HEIGHT) + 'px';

  renderCardDetails();
}

function renderCardDetails() {
  const box = document.getElementById('card-details');
  if (!selectedCardId) { box.innerHTML = ''; return; }
  box.innerHTML = `
    <div class="balance-label">Баланс</div>
    <div class="balance">${formatMoney(getCardBalance(selectedCardId))}</div>
    <div class="op-list"></div>`;
  renderOperationList(box.querySelector('.op-list'), selectedCardId);
}

// ===== Список операций на открытой карте =====
// "2026-11-26" → Date по местному времени (new Date("2026-11-26") считал бы по UTC)
function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

const dayFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long' });
const dayYearFormat = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

// "Сегодня" / "Вчера" / "26 ноября" / "26 ноября 2025 г."
function formatDayTitle(iso) {
  const today = todayISO();
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  if (iso === today) return 'Сегодня';
  if (iso === yesterday) return 'Вчера';
  const date = parseISODate(iso);
  return (date.getFullYear() === new Date().getFullYear() ? dayFormat : dayYearFormat).format(date);
}

function cardName(cardId) {
  return data.cards.find(c => c.id === cardId)?.name || 'карта';
}

// Операции, затрагивающие карту: новые сверху; в один день — позже добавленная выше
function getCardOperations(cardId) {
  return data.operations
    .map((op, index) => ({ op, index }))
    .filter(({ op }) => op.cardId === cardId || op.toCardId === cardId)
    .sort((a, b) => b.op.date.localeCompare(a.op.date) || b.index - a.index)
    .map(({ op }) => op);
}

// Как операция выглядит С ТОЧКИ ЗРЕНИЯ этой карты: заголовок и знак суммы
function describeOperation(op, cardId) {
  if (op.type === 'transfer') {
    const outgoing = op.cardId === cardId;
    return outgoing
      ? { title: 'Перевод → ' + cardName(op.toCardId), sign: -1 }
      : { title: 'Перевод ← ' + cardName(op.cardId), sign: 1 };
  }
  return { title: op.category, sign: op.type === 'income' ? 1 : -1 };
}

function renderOperationList(box, cardId) {
  const ops = getCardOperations(cardId);
  if (ops.length === 0) {
    box.innerHTML = '<p class="muted op-empty">Операций пока нет — нажмите «+»</p>';
    return;
  }

  let dayBox = null;
  let currentDate = null;
  for (const op of ops) {
    if (op.date !== currentDate) {             // начался новый день — новый блок
      currentDate = op.date;
      const title = document.createElement('div');
      title.className = 'op-day';
      title.textContent = formatDayTitle(op.date);
      box.appendChild(title);
      dayBox = document.createElement('div');
      dayBox.className = 'op-group';
      box.appendChild(dayBox);
    }

    const { title, sign } = describeOperation(op, cardId);
    const row = document.createElement('div');
    row.className = 'op-row';
    row.innerHTML = `
      <div class="op-text"><div class="op-title"></div><div class="op-note"></div></div>
      <div class="op-amount"></div>`;
    row.querySelector('.op-title').textContent = title;
    row.querySelector('.op-note').textContent = op.note;
    const amountEl = row.querySelector('.op-amount');
    amountEl.textContent = (sign > 0 ? '+' : '−') + formatMoney(op.amount);
    amountEl.classList.toggle('plus', sign > 0);
    row.addEventListener('click', () => openOpSheet(op.id));
    dayBox.appendChild(row);
  }
}

// Сохранение: объект → строка → localStorage
function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

// ===== Выезжающая панель =====
let editingCardId = null;   // null — новая карта, иначе id редактируемой

// Одна панель — несколько режимов: в каждом виден только свой блок
const SHEET_MODES = { card: 'sheet-body', op: 'op-body', goal: 'goal-body', planned: 'planned-body' };
function showSheet(mode, title) {
  document.getElementById('sheet-title').textContent = title;
  for (const [key, id] of Object.entries(SHEET_MODES))
    document.getElementById(id).hidden = key !== mode;
  document.getElementById('sheet').scrollTop = 0;
  document.getElementById('sheet').classList.add('open');
  document.getElementById('sheet-backdrop').classList.add('open');
}

// openSheet() — новая карта, openSheet(id) — настройки существующей
function openSheet(cardId = null) {
  editingCardId = cardId;
  resetCardForm();

  const isEdit = cardId !== null;
  document.getElementById('f-balance').hidden = isEdit;   // начальный баланс не редактируем
  document.getElementById('edit-actions').hidden = !isEdit;

  let title = 'Новый счёт';
  if (isEdit) {
    const card = data.cards.find(c => c.id === cardId);
    fillCardForm(card);
    // Карту нельзя превратить в наличные и наоборот — иначе потеряется номер
    document.querySelectorAll('#f-bank .chip').forEach(btn =>
      btn.hidden = (btn.dataset.bank === 'cash') !== isCash(card));
    document.getElementById('copy-number').hidden = isCash(card);
    title = isCash(card) ? 'Настройки счёта' : 'Настройки карты';
  }
  showSheet('card', title);
}

function closeSheet() {
  document.getElementById('sheet').classList.remove('open');
  document.getElementById('sheet-backdrop').classList.remove('open');
}

// ===== Свайп вниз для закрытия панели =====
const SWIPE_CLOSE_DISTANCE = 120;   // px — тянуть дальше → закрыть
const SWIPE_CLOSE_SPEED = 0.5;      // px/мс — быстрый «смахивающий» жест тоже закрывает
let drag = null;                    // { startY, startTime, dy, active }

// Общая логика жеста — получает только координату Y, поэтому подходит и пальцу, и мыши
function dragStart(y) {
  const sheet = document.getElementById('sheet');
  if (sheet.scrollTop > 0) return;   // панель прокручена — сначала обычная прокрутка
  drag = { startY: y, startTime: Date.now(), dy: 0, active: false };
}

// Возвращает true, если панель сейчас тянут (тогда вызывающий отменяет стандартное действие)
function dragMove(y) {
  if (!drag) return false;
  const sheet = document.getElementById('sheet');
  const backdrop = document.getElementById('sheet-backdrop');
  const dy = y - drag.startY;

  if (!drag.active) {
    if (dy <= 0) { drag = null; return false; }   // тянут вверх — это прокрутка, не мешаем
    drag.active = true;
    sheet.style.transition = 'none';              // панель едет за пальцем без задержки
    backdrop.style.transition = 'none';
  }

  drag.dy = Math.max(0, dy);
  sheet.style.transform = `translateY(${drag.dy}px)`;
  backdrop.style.opacity = 1 - drag.dy / sheet.offsetHeight;
  return true;
}

function dragEnd() {
  if (!drag || !drag.active) { drag = null; return; }
  const sheet = document.getElementById('sheet');
  const backdrop = document.getElementById('sheet-backdrop');
  const speed = drag.dy / Math.max(1, Date.now() - drag.startTime);
  const shouldClose = drag.dy > SWIPE_CLOSE_DISTANCE || (drag.dy > 30 && speed > SWIPE_CLOSE_SPEED);

  // Возвращаем анимацию и убираем ручные стили: CSS сам доведёт панель
  // либо обратно наверх (класс open остался), либо вниз (closeSheet убрал open)
  sheet.style.transition = '';
  backdrop.style.transition = '';
  sheet.style.transform = '';
  backdrop.style.opacity = '';
  if (shouldClose) closeSheet();
  drag = null;
}

// Палец (iPhone)
function onSheetTouchStart(event) { dragStart(event.touches[0].clientY); }
function onSheetTouchMove(event) {
  if (dragMove(event.touches[0].clientY)) event.preventDefault();   // не дёргать страницу под панелью
}

// Мышь (компьютер). С полей и кнопок не тянем — там мышь нужна для ввода и нажатий
function onSheetMouseDown(event) {
  if (event.button !== 0 || event.target.closest('input, button, label, select')) return;
  dragStart(event.clientY);
}
function onSheetMouseMove(event) {
  if (dragMove(event.clientY)) event.preventDefault();
}

// ===== Ввод денег: "1 500,50" → 150050 тиын =====
// Возвращает тиыны, 0 для пустой строки или null, если ввод неверный
function parseTenge(text) {
  const clean = text.replace(/\s/g, '').replace(',', '.');
  if (clean === '') return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;   // без минуса и букв
  const [whole, frac = ''] = clean.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

// ===== Проверка номера карты (алгоритм Луна) =====
// Идём справа налево; каждую вторую цифру удваиваем (если > 9 — вычитаем 9).
// Номер верный, если сумма всех цифр делится на 10. Ловит опечатку в одной цифре.
function isValidCardNumber(digits) {
  if (!/^\d+$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

// ===== Форма карты =====
let formBank = null;        // выбранный ключ банка
let colorTouched = false;   // выбирал ли пользователь цвет вручную

function buildBankChips() {
  const box = document.getElementById('f-bank');
  for (const [key, bank] of Object.entries(BANKS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.bank = key;
    btn.textContent = bank.name;
    btn.addEventListener('click', () => selectBank(key));
    box.appendChild(btn);
  }
}

function selectBank(key) {
  formBank = key;
  document.querySelectorAll('#f-bank .chip').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.bank === key));
  if (!colorTouched) document.getElementById('f-color').value = BANKS[key].color;
  // Наличные: без номера и срока, название по умолчанию «Наличные»
  const cash = key === 'cash';
  document.getElementById('f-number').hidden = cash;
  document.getElementById('f-expiry').hidden = cash;
  const nameField = document.getElementById('f-name');
  if (cash && !nameField.value.trim()) nameField.value = BANKS.cash.name;
  updatePreview();
}

// Собирает карту из текущих полей формы (без проверок)
function readCardForm() {
  return {
    name: document.getElementById('f-name').value.trim(),
    bank: formBank,
    number: formBank === 'cash' ? '' : document.getElementById('f-number').value.replace(/\D/g, ''),
    expiry: formBank === 'cash' ? '' : document.getElementById('f-expiry').value,
    color: document.getElementById('f-color').value,
    initialBalance: parseTenge(document.getElementById('f-balance').value)
  };
}

// Живое превью над формой: номер полностью, пустые поля — пустые
function updatePreview() {
  fillCardElement(document.getElementById('card-preview'), readCardForm(), true);
}

function resetCardForm() {
  document.getElementById('card-form').reset();
  formBank = null;
  colorTouched = false;
  document.querySelectorAll('#f-bank .chip').forEach(btn => {
    btn.classList.remove('active');
    btn.hidden = false;
  });
  document.getElementById('f-number').hidden = false;
  document.getElementById('f-expiry').hidden = false;
  document.getElementById('copy-number').hidden = false;
  document.getElementById('f-color').value = BANKS.other.color;
  document.getElementById('form-error').textContent = '';
  updatePreview();
}

// Заполняет форму данными существующей карты
function fillCardForm(card) {
  document.getElementById('f-name').value = card.name;
  selectBank(card.bank);
  document.getElementById('f-number').value = groupDigits(card.number);
  document.getElementById('f-expiry').value = card.expiry;
  document.getElementById('f-color').value = card.color;
  // Свой цвет (не цвет банка) — не перезаписывать при смене банка
  colorTouched = card.color.toLowerCase() !== (BANKS[card.bank]?.color || '').toLowerCase();
  updatePreview();
}

function updateCard(id, fields) {
  const card = data.cards.find(c => c.id === id);
  Object.assign(card, fields);
  saveData();
}

// Мягкое удаление: карта уходит в архив (восстановить — в «Настройках», шаг 5)
function deleteCard() {
  if (!confirm('Точно удалить?')) return;
  updateCard(editingCardId, { archived: true });
  selectedCardId = null;
  closeSheet();
  refreshAll();
}

async function copyCardNumber() {
  const btn = document.getElementById('copy-number');
  const card = data.cards.find(c => c.id === editingCardId);
  if (card.numberMasked) {
    btn.textContent = 'Полный номер не сохранён';
    setTimeout(() => { btn.textContent = 'Скопировать номер'; }, 1500);
    return;
  }
  try {
    await navigator.clipboard.writeText(card.number);
    btn.textContent = 'Скопировано ✓';
  } catch {
    btn.textContent = 'Не удалось скопировать';
  }
  setTimeout(() => { btn.textContent = 'Скопировать номер'; }, 1500);
}

// "4111111111111111" → "4111 1111 1111 1111"
function groupDigits(digits) {
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

// "4400430112345678" → "4400 4301 1234 5678" прямо во время ввода
function formatNumberInput(event) {
  const digits = event.target.value.replace(/\D/g, '').slice(0, 16);
  event.target.value = groupDigits(digits);
}

// "1228" → "12/28", косая черта появляется перед 3-й цифрой
function formatExpiryInput(event) {
  const d = event.target.value.replace(/\D/g, '').slice(0, 4);
  event.target.value = d.length > 2 ? d.slice(0, 2) + '/' + d.slice(2) : d;
}

// Возвращает текст первой найденной ошибки или '' — если всё верно
function validateCard(card) {
  if (!card.name) return 'Введите название карты';
  if (!card.bank) return 'Выберите банк';
  if (isCash(card)) {
    if (hasActiveCash(editingCardId)) return 'Счёт «Наличные» уже есть';
    if (card.initialBalance === null) return 'Баланс — только цифры, например 1 500,50';
    return '';
  }
  if (card.number.length !== 16) return 'Номер карты — 16 цифр';
  if (!isMaskedUnchanged(card.number) && !isValidCardNumber(card.number))
    return 'В номере карты ошибка — проверьте цифры';
  if (card.expiry && !/^(0[1-9]|1[0-2])\/\d{2}$/.test(card.expiry))
    return 'Срок действия — ММ/ГГ, месяц от 01 до 12';
  if (card.initialBalance === null) return 'Баланс — только цифры, например 1 500,50';
  return '';
}

function onCardFormSubmit(event) {
  event.preventDefault();   // не перезагружать страницу
  const card = readCardForm();
  if (editingCardId) card.initialBalance = 0;   // поле скрыто, баланс не меняем

  const error = validateCard(card);
  if (error) {
    document.getElementById('form-error').textContent = error;
    return;
  }

  if (editingCardId) {
    const { initialBalance, ...fields } = card;   // начальный баланс не трогаем
    if (!isMaskedUnchanged(card.number)) fields.numberMasked = false;   // ввели настоящий номер
    updateCard(editingCardId, fields);
  } else {
    addCard(card);
  }
  closeSheet();
  refreshAll();
}

// ===== Форма операции =====
const OP_TYPES = { expense: 'Расход', income: 'Доход', transfer: 'Перевод' };
const NOTE_PLACEHOLDERS = { expense: 'На что потрачено', income: 'Комментарий', transfer: 'Комментарий' };
let opType = 'expense';
let opCategory = null;   // выбранное название категории

function activeCards() {
  return data.cards.filter(c => !c.archived);
}

function buildOpTypeChips() {
  const box = document.getElementById('op-type');
  for (const [key, title] of Object.entries(OP_TYPES)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.type = key;
    btn.textContent = title;
    btn.addEventListener('click', () => setOpType(key));
    box.appendChild(btn);
  }
}

// Плашки категорий пересобираются каждый раз: список категорий будет меняться (шаг 5)
function renderCategoryChips() {
  const box = document.getElementById('op-categories');
  box.innerHTML = '';
  if (opType === 'transfer') return;
  for (const name of data.categories[opType]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cat-chip' + (name === opCategory ? ' active' : '');
    btn.textContent = name;
    btn.addEventListener('click', () => { opCategory = name; renderCategoryChips(); });
    box.appendChild(btn);
  }
}

function setOpType(type) {
  opType = type;
  document.querySelectorAll('#op-type .chip').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.type === type));
  // Категория расхода не подходит доходу — сбрасываем, если её нет в новом списке
  if (type === 'transfer' || !data.categories[type].includes(opCategory)) opCategory = null;
  renderCategoryChips();

  const isTransfer = type === 'transfer';
  document.getElementById('op-to-row').hidden = !isTransfer;
  document.getElementById('op-card-label').textContent = isTransfer ? 'С карты' : 'Карта';
  document.getElementById('op-note').placeholder = NOTE_PLACEHOLDERS[type];
}

// Заполняет выпадающий список активными картами: «Kaspi Gold •••• 1111»
// Если операция привязана к удалённой (архивной) карте — показываем и её, иначе выбор потеряется
function fillCardSelect(select, selectedId) {
  select.innerHTML = '';
  const cards = activeCards();
  const archived = data.cards.find(c => c.id === selectedId && c.archived);
  if (archived) cards.push(archived);
  for (const card of cards) {
    const option = document.createElement('option');
    option.value = card.id;
    option.textContent = (card.number ? `${card.name} •••• ${card.number.slice(-4)}` : card.name)
      + (card.archived ? ' (удалена)' : '');
    select.appendChild(option);
  }
  if (selectedId) select.value = selectedId;
}

function resetOpForm() {
  document.getElementById('op-form').reset();
  opCategory = null;
  setOpType('expense');

  const cards = activeCards();
  const fromId = selectedCardId || cards[0]?.id;            // открытая карта — по умолчанию
  const toId = cards.find(c => c.id !== fromId)?.id;        // для перевода — любая другая
  fillCardSelect(document.getElementById('op-card'), fromId);
  fillCardSelect(document.getElementById('op-to-card'), toId);
  document.getElementById('op-date').value = todayISO();

  const noCards = cards.length === 0;
  document.getElementById('op-error').textContent = noCards ? 'Сначала добавьте карту' : '';
  document.getElementById('op-save').disabled = noCards;
}

let editingOpId = null;   // null — новая операция, иначе id редактируемой

// openOpSheet() — новая операция, openOpSheet(id) — редактирование
function openOpSheet(opId = null) {
  editingOpId = opId;
  receivingPlannedId = null;
  resetOpForm();
  document.getElementById('op-delete').hidden = !opId;
  if (opId) fillOpForm(data.operations.find(o => o.id === opId));
  showSheet('op', opId ? 'Операция' : 'Новая операция');
}

// 150050 → "1 500,50" — для поля ввода, без знака ₸ (parseTenge пробелы пропустит)
function tiynToInput(tiyn) {
  return moneyFormat.format(tiyn / 100);
}

function fillOpForm(op) {
  setOpType(op.type);
  opCategory = op.type === 'transfer' ? null : op.category;
  renderCategoryChips();
  document.getElementById('op-amount').value = tiynToInput(op.amount);
  fillCardSelect(document.getElementById('op-card'), op.cardId);
  if (op.type === 'transfer') fillCardSelect(document.getElementById('op-to-card'), op.toCardId);
  document.getElementById('op-date').value = op.date;
  document.getElementById('op-note').value = op.note;
  document.getElementById('op-error').textContent = '';
  document.getElementById('op-save').disabled = false;
}

function updateOperation(id, fields) {
  const op = data.operations.find(o => o.id === id);
  Object.assign(op, fields);
  if (op.type !== 'transfer') delete op.toCardId;   // перевод сменили на расход/доход
  saveData();
}

function deleteOperation() {
  if (!confirm('Точно удалить?')) return;
  data.operations = data.operations.filter(o => o.id !== editingOpId);
  saveData();
  closeSheet();
  refreshAll();
}

function readOpForm() {
  const isTransfer = opType === 'transfer';
  return {
    type: opType,
    amount: parseTenge(document.getElementById('op-amount').value),
    category: isTransfer ? '' : opCategory,
    cardId: document.getElementById('op-card').value,
    toCardId: isTransfer ? document.getElementById('op-to-card').value : undefined,
    date: document.getElementById('op-date').value,
    note: document.getElementById('op-note').value.trim()
  };
}

function validateOp(op) {
  if (op.amount === null) return 'Сумма — только цифры, например 1 500,50';
  if (op.amount <= 0) return 'Введите сумму больше нуля';
  if (op.type !== 'transfer' && !op.category) return 'Выберите категорию';
  if (!op.cardId) return 'Выберите карту';
  if (op.type === 'transfer') {
    if (!op.toCardId) return 'Для перевода нужны две карты';
    if (op.toCardId === op.cardId) return 'Выберите разные карты';
  }
  if (!op.date) return 'Укажите дату';
  return '';
}

function onOpFormSubmit(event) {
  event.preventDefault();
  const op = readOpForm();
  const error = validateOp(op);
  if (error) {
    document.getElementById('op-error').textContent = error;
    return;
  }
  if (editingOpId) updateOperation(editingOpId, op);
  else addOperation(op);
  if (receivingPlannedId) deletePlannedIncome(receivingPlannedId);   // доход пришёл — из ожидаемых убираем
  closeSheet();
  refreshAll();   // баланс открытой карты пересчитается
}

// ===== Вкладки =====
let currentTab = 'cards';

function showTab(name) {
  currentTab = name;
  document.querySelectorAll('.tab').forEach(section =>
    section.hidden = section.id !== 'tab-' + name);
  document.getElementById('goal-form').addEventListener('submit', onGoalFormSubmit);
document.getElementById('goal-delete').addEventListener('click', deleteGoal);
document.getElementById('planned-form').addEventListener('submit', onPlannedFormSubmit);
document.getElementById('pl-delete').addEventListener('click', onDeletePlanned);

document.getElementById('export-btn').addEventListener('click', exportData);
document.getElementById('export-csv-btn').addEventListener('click', exportCsv);
document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
document.getElementById('import-file').addEventListener('change', onImportFile);

document.querySelectorAll('.tab-btn').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.tab === name));
  document.getElementById('fab').hidden = name === 'settings';   // в настройках «+» не нужна
  if (name === 'summary') renderSummary();
  if (name === 'goal') renderGoal();   // «Сегодня» могло смениться, пока приложение было открыто
  window.scrollTo(0, 0);
}

// Перерисовать всё, что зависит от данных (после любого сохранения)
function refreshAll() {
  renderCards();
  renderSettings();
  renderSummary();
  renderGoal();
  updateStatus();
}

// ===== Категории =====
const OTHER = 'Прочее';          // неудаляемая категория, «корзина» для операций
const CATEGORY_MAX = 20;

// Возвращает текст ошибки или '' (ignoreName — текущее имя при переименовании)
function validateCategoryName(type, name, ignoreName = null) {
  if (!name) return 'Название не может быть пустым';
  if (name.length > CATEGORY_MAX) return `Название — не длиннее ${CATEGORY_MAX} символов`;
  const taken = data.categories[type].some(c =>
    c !== ignoreName && c.toLowerCase() === name.toLowerCase());
  if (taken) return 'Такая категория уже есть';
  return '';
}

// Новая категория встаёт перед «Прочее», чтобы «Прочее» всегда было последним
function addCategory(type, name) {
  const list = data.categories[type];
  const otherIndex = list.indexOf(OTHER);
  list.splice(otherIndex === -1 ? list.length : otherIndex, 0, name);
  saveData();
}

// Меняем название и в списке, и во всех операциях этого типа
function renameCategory(type, oldName, newName) {
  const list = data.categories[type];
  list[list.indexOf(oldName)] = newName;
  for (const op of data.operations) {
    if (op.type === type && op.category === oldName) op.category = newName;
  }
  saveData();
}

// Операции удалённой категории переезжают в «Прочее»
function deleteCategory(type, name) {
  data.categories[type] = data.categories[type].filter(c => c !== name);
  for (const op of data.operations) {
    if (op.type === type && op.category === name) op.category = OTHER;
  }
  saveData();
}

function countCategoryOps(type, name) {
  return data.operations.filter(op => op.type === type && op.category === name).length;
}

// prompt повторяется, пока не введут верное название или не нажмут «Отмена»
function askCategoryName(type, title, initial = '', ignoreName = null) {
  let value = initial;
  while (true) {
    const answer = prompt(title, value);
    if (answer === null) return null;            // «Отмена»
    value = answer.trim();
    const error = validateCategoryName(type, value, ignoreName);
    if (!error) return value;
    alert(error);
  }
}

function onAddCategory(type) {
  const name = askCategoryName(type, 'Новая категория');
  if (name === null) return;
  addCategory(type, name);
  refreshAll();
}

function onRenameCategory(type, oldName) {
  const name = askCategoryName(type, 'Новое название', oldName, oldName);
  if (name === null || name === oldName) return;
  renameCategory(type, oldName, name);
  refreshAll();
}

function onDeleteCategory(type, name) {
  const count = countCategoryOps(type, name);
  const question = count > 0
    ? `Удалить «${name}»? Операции (${count}) перейдут в «${OTHER}».`
    : `Удалить «${name}»?`;
  if (!confirm(question)) return;
  deleteCategory(type, name);
  refreshAll();
}

// Маленькая кнопка в строке списка
function rowButton(text, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'row-btn ' + className;
  btn.textContent = text;
  btn.addEventListener('click', onClick);
  return btn;
}

function renderCategoryList(type) {
  const box = document.getElementById('cat-' + type);
  box.innerHTML = '';
  for (const name of data.categories[type]) {
    const row = document.createElement('div');
    row.className = 'list-row';
    const label = document.createElement('div');
    label.className = 'list-name';
    label.textContent = name;
    row.appendChild(label);
    if (name !== OTHER) {   // «Прочее» не переименовываем и не удаляем
      row.appendChild(rowButton('✏️', '', () => onRenameCategory(type, name)));
      row.appendChild(rowButton('✕', 'danger', () => onDeleteCategory(type, name)));
    }
    box.appendChild(row);
  }
  const add = document.createElement('div');
  add.className = 'list-row list-add';
  add.textContent = '+ Добавить категорию';
  add.addEventListener('click', () => onAddCategory(type));
  box.appendChild(add);
}

// ===== Архив карт =====
// Есть ли активный счёт наличных (кроме exceptId)
function hasActiveCash(exceptId = null) {
  return data.cards.some(c => isCash(c) && !c.archived && c.id !== exceptId);
}

function restoreCard(id) {
  const card = data.cards.find(c => c.id === id);
  if (isCash(card) && hasActiveCash()) {
    alert('Счёт «Наличные» уже есть. Сначала удалите его, потом восстановите этот.');
    return;
  }
  updateCard(id, { archived: false });
  refreshAll();
}

function renderArchive() {
  const archived = data.cards.filter(c => c.archived);
  document.getElementById('archive-block').hidden = archived.length === 0;
  const box = document.getElementById('archive-list');
  box.innerHTML = '';
  for (const card of archived) {
    const row = document.createElement('div');
    row.className = 'list-row';
    const label = document.createElement('div');
    label.className = 'list-name';
    label.textContent = card.number ? `${card.name} •••• ${card.number.slice(-4)}` : card.name;
    row.appendChild(label);
    row.appendChild(rowButton('Восстановить', 'accent', () => restoreCard(card.id)));
    box.appendChild(row);
  }
}

function renderSettings() {
  renderLimitSettings();
  renderCategoryList('expense');
  renderCategoryList('income');
  renderArchive();
}

// ===== Итоги и график (шаг 6) =====
// Месяц как строка 'ГГГГ-ММ' — даты операций начинаются так же, сравнивать удобно
let summaryMonth = todayISO().slice(0, 7);
let chartType = 'expense';

// Цвет категории — по её месту в списке, чтобы не «прыгал» между месяцами
const CHART_COLORS = ['#0a84ff', '#30d158', '#ff9f0a', '#ff453a', '#bf5af2',
                      '#64d2ff', '#ffd60a', '#ff375f', '#5e5ce6', '#ac8e68'];
const OTHER_COLOR = '#8e8e93';

function categoryColor(type, name) {
  if (name === OTHER) return OTHER_COLOR;
  const index = data.categories[type].indexOf(name);
  return index === -1 ? OTHER_COLOR : CHART_COLORS[index % CHART_COLORS.length];
}

// '2026-12' → '2026-11' (shift = -1) или '2027-01' (shift = +1)
function shiftMonth(month, shift) {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + shift, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long' });
function formatMonthTitle(month) {
  const [y, m] = month.split('-').map(Number);
  const name = monthFormat.format(new Date(y, m - 1, 1));   // «декабрь»
  return name[0].toUpperCase() + name.slice(1) + ' ' + y;
}

// Сумма операций типа type с датой, начинающейся на prefix ('2026-12' или '2026-12-02').
// Переводы сюда не попадают: тип 'transfer' не равен ни 'expense', ни 'income'.
function sumOperations(type, prefix) {
  return data.operations
    .filter(op => op.type === type && op.date.startsWith(prefix))
    .reduce((sum, op) => sum + op.amount, 0);
}

// [{ name, amount, color }] по убыванию суммы
function groupByCategory(type, month) {
  const totals = new Map();
  for (const op of data.operations) {
    if (op.type !== type || !op.date.startsWith(month)) continue;
    totals.set(op.category, (totals.get(op.category) || 0) + op.amount);
  }
  return [...totals]
    .map(([name, amount]) => ({ name, amount, color: categoryColor(type, name) }))
    .sort((a, b) => b.amount - a.amount);
}

// Процент для подписи: «<1%», если доля есть, но меньше процента
function formatPercent(part, total) {
  const p = part / total * 100;
  return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%';
}

// Кольцо из окружностей: длина окружности r = 15.915 равна 100,
// поэтому длина дуги в stroke-dasharray — это сразу процент
function buildDonutSVG(groups, total) {
  const NS = 'http://www.w3.org/2000/svg';
  const R = 15.915;
  const GAP = groups.length > 1 ? 0.6 : 0;   // зазор между сегментами
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 42 42');

  const bg = document.createElementNS(NS, 'circle');
  bg.setAttribute('cx', 21); bg.setAttribute('cy', 21); bg.setAttribute('r', R);
  bg.setAttribute('fill', 'none'); bg.setAttribute('stroke', '#2c2c2e'); bg.setAttribute('stroke-width', 5);
  svg.appendChild(bg);

  let offset = 0;
  for (const g of groups) {
    const length = g.amount / total * 100;
    const visible = Math.max(length - GAP, 0.3);   // крошечная доля всё равно видна
    const arc = document.createElementNS(NS, 'circle');
    arc.setAttribute('cx', 21); arc.setAttribute('cy', 21); arc.setAttribute('r', R);
    arc.setAttribute('fill', 'none');
    arc.setAttribute('stroke', g.color);
    arc.setAttribute('stroke-width', 5);
    arc.setAttribute('stroke-dasharray', `${visible} ${100 - visible}`);
    arc.setAttribute('stroke-dashoffset', -offset);
    svg.appendChild(arc);
    offset += length;
  }
  return svg;
}

function buildChartTypeChips() {
  const box = document.getElementById('chart-type');
  for (const [key, title] of [['expense', 'Расходы'], ['income', 'Доходы']]) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'chip';
    btn.dataset.type = key;
    btn.textContent = title;
    btn.addEventListener('click', () => { chartType = key; renderSummary(); });
    box.appendChild(btn);
  }
}

function renderSummary() {
  const currentMonth = todayISO().slice(0, 7);
  document.getElementById('month-title').textContent = formatMonthTitle(summaryMonth);
  document.getElementById('month-next').disabled = summaryMonth >= currentMonth;   // в будущее не листаем

  // «Сегодня» — только когда смотрим текущий месяц
  const todayBox = document.getElementById('today-block');
  if (summaryMonth === currentMonth) {
    todayBox.innerHTML = '<div class="muted">Сегодня потрачено</div><div class="total-value"></div>';
    todayBox.querySelector('.total-value').textContent = formatMoney(sumOperations('expense', todayISO()));
  } else {
    todayBox.innerHTML = '';
  }

  document.getElementById('sum-expense').textContent = formatMoney(sumOperations('expense', summaryMonth));
  document.getElementById('sum-income').textContent = formatMoney(sumOperations('income', summaryMonth));
  renderLimitBlock(summaryMonth);

  document.querySelectorAll('#chart-type .chip').forEach(btn =>
    btn.classList.toggle('active', btn.dataset.type === chartType));

  const groups = groupByCategory(chartType, summaryMonth);
  const total = groups.reduce((s, g) => s + g.amount, 0);
  const donut = document.getElementById('donut');
  const list = document.getElementById('chart-list');
  donut.innerHTML = '';
  list.innerHTML = '';

  const center = document.createElement('div');
  center.className = 'donut-center';
  if (total === 0) {
    donut.appendChild(buildDonutSVG([], 1));   // только серое кольцо
    center.innerHTML = '<div class="donut-empty"></div>';
    center.firstChild.textContent = chartType === 'expense' ? 'Расходов за месяц нет' : 'Доходов за месяц нет';
    donut.appendChild(center);
    list.hidden = true;
    return;
  }

  donut.appendChild(buildDonutSVG(groups, total));
  center.innerHTML = '<div class="muted"></div><div class="donut-total"></div>';
  center.querySelector('.muted').textContent = chartType === 'expense' ? 'Расходы' : 'Доходы';
  center.querySelector('.donut-total').textContent = formatMoney(total);
  donut.appendChild(center);

  list.hidden = false;
  for (const g of groups) {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = `<span class="dot"></span><div class="list-name"></div>
      <div class="chart-sum"></div><div class="chart-pct"></div>`;
    row.querySelector('.dot').style.background = g.color;
    row.querySelector('.list-name').textContent = g.name;
    row.querySelector('.chart-sum').textContent = formatMoney(g.amount);
    row.querySelector('.chart-pct').textContent = formatPercent(g.amount, total);
    list.appendChild(row);
  }
}

// ===== Лимит бюджета (шаг 7) =====
// Один лимит на все месяцы, в тиынах; 0 — лимита нет
function getMonthlyLimit() {
  return (data.budget && data.budget.monthlyLimit) || 0;
}

function setMonthlyLimit(tiyn) {
  data.budget = { monthlyLimit: tiyn };
  saveData();
}

// Спрашивает сумму, пока не введут верно. null — «Отмена»
function askLimit() {
  const current = getMonthlyLimit();
  let value = current ? tiynToInput(current) : '';
  while (true) {
    const answer = prompt('Лимит расходов на месяц, ₸\n(пусто или 0 — без лимита)', value);
    if (answer === null) return null;
    value = answer;
    const tiyn = parseTenge(answer);
    if (tiyn !== null) return tiyn;
    alert('Введите сумму числом, например 250 000 или 1500,50');
  }
}

function onEditLimit() {
  const tiyn = askLimit();
  if (tiyn === null) return;
  setMonthlyLimit(tiyn);
  refreshAll();
}

function onRemoveLimit() {
  if (!confirm('Убрать лимит на месяц?')) return;
  setMonthlyLimit(0);
  refreshAll();
}

// Цвет полосы: зелёная < 80%, жёлтая 80–99%, красная ≥ 100%
function limitLevel(percent) {
  if (percent >= 100) return 'over';
  if (percent >= 80) return 'warn';
  return 'ok';
}

// Сколько дней осталось в текущем месяце, включая сегодня
function daysLeftInMonth() {
  const now = new Date();
  const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  return lastDay - now.getDate() + 1;
}

// Блок на вкладке «Итоги» для месяца 'ГГГГ-ММ'
function renderLimitBlock(month) {
  const box = document.getElementById('limit-block');
  const limit = getMonthlyLimit();
  box.className = 'limit-block';
  box.innerHTML = '';

  if (!limit) {
    box.innerHTML = '<div class="limit-head"><span class="muted">Лимит на месяц не задан</span></div>';
    box.firstChild.appendChild(rowButton('Задать', 'accent', onEditLimit));
    return;
  }

  const spent = sumOperations('expense', month);
  const percent = spent / limit * 100;
  const isCurrent = month === todayISO().slice(0, 7);
  box.classList.add('limit-' + limitLevel(percent));
  box.innerHTML = `
    <div class="limit-head"><span class="muted">Лимит на месяц</span></div>
    <div class="limit-bar"><div class="limit-fill"></div></div>
    <div class="limit-line"><span class="limit-spent"></span><span class="limit-pct"></span></div>
    <div class="limit-note"></div>`;
  box.querySelector('.limit-head').appendChild(rowButton('Изменить', 'accent', onEditLimit));
  box.querySelector('.limit-fill').style.width = Math.min(percent, 100) + '%';
  box.querySelector('.limit-spent').textContent = `${formatMoney(spent)} из ${formatMoney(limit)}`;
  box.querySelector('.limit-pct').textContent = formatPercent(spent, limit);

  const note = box.querySelector('.limit-note');
  if (spent >= limit) {
    note.textContent = spent === limit ? 'Лимит исчерпан' : `Превышено на ${formatMoney(spent - limit)}`;
  } else if (isCurrent) {
    const left = limit - spent;
    const perDay = Math.floor(left / daysLeftInMonth());
    note.textContent = `Осталось ${formatMoney(left)} · ≈ ${formatMoney(perDay)} в день`;
  } else {
    note.textContent = `Не потрачено ${formatMoney(limit - spent)}`;
  }
}

// Строка в «Настройках»
function renderLimitSettings() {
  const box = document.getElementById('limit-settings');
  const limit = getMonthlyLimit();
  box.innerHTML = '';
  const row = document.createElement('div');
  row.className = 'list-row';
  const label = document.createElement('div');
  label.className = 'list-name';
  label.textContent = 'Лимит на месяц';
  const value = document.createElement('div');
  value.className = 'muted';
  value.textContent = limit ? formatMoney(limit) : 'не задан';
  row.append(label, value, rowButton('✏️', '', onEditLimit));
  if (limit) row.appendChild(rowButton('✕', 'danger', onRemoveLimit));
  box.appendChild(row);
}

// ===== Цель и дневная норма (шаг 8) =====
// data.goal = { amount, date } или null
// data.plannedIncomes = [{ id, amount, date, note, cardId }]
let receivingPlannedId = null;   // ожидаемый доход, который сейчас отмечаем «Получено»
let editingGoal = false;
let editingPlannedId = null;

const DAY_MS = 24 * 60 * 60 * 1000;
// Дней от одной ISO-даты до другой (round — на случай перевода часов)
function daysBetween(fromISO, toISO) {
  return Math.round((parseISODate(toISO) - parseISODate(fromISO)) / DAY_MS);
}

// 1 день, 2 дня, 5 дней
function plural(n, [one, few, many]) {
  const n10 = n % 10, n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

// «31 декабря» или «31 декабря 2027 г.», если год не текущий
function formatDate(iso) {
  const date = parseISODate(iso);
  return (date.getFullYear() === new Date().getFullYear() ? dayFormat : dayYearFormat).format(date);
}

// Все цифры для экрана «Цель». null — цели нет.
// Сегодняшние расходы возвращаем к балансу: норма не «уплывает» в течение дня,
// а сегодняшние траты сравниваются с ней отдельно.
function calcGoal() {
  const goal = data.goal;
  if (!goal) return null;
  const today = todayISO();
  const cards = activeCards();
  const ids = new Set(cards.map(c => c.id));
  const balance = cards.reduce((sum, c) => sum + getCardBalance(c.id), 0);
  const spentToday = data.operations
    .filter(op => op.type === 'expense' && op.date === today && ids.has(op.cardId))
    .reduce((sum, op) => sum + op.amount, 0);
  const planned = data.plannedIncomes
    .filter(p => plannedCounts(p))
    .reduce((sum, p) => sum + p.amount, 0);
  const days = daysBetween(today, goal.date);
  const startOfDay = balance + spentToday;
  const free = startOfDay + planned - goal.amount;
  const perDay = days > 0 && free > 0 ? Math.floor(free / days) : 0;
  return { days, balance, spentToday, startOfDay, planned, free, perDay };
}

// Учитывается ли ожидаемый доход в норме: карта не удалена и дата не позже даты цели
function plannedCounts(p) {
  const card = data.cards.find(c => c.id === p.cardId);
  return card && !card.archived && (!data.goal || p.date <= data.goal.date);
}

function renderGoal() {
  const box = document.getElementById('goal-block');
  box.innerHTML = '';
  renderPlannedList();

  const g = calcGoal();
  if (!g) {
    box.className = 'goal-card goal-empty';
    box.innerHTML = '<div class="muted">Цель не задана. Укажите, сколько накопить и к какой дате — приложение посчитает, сколько можно тратить в день.</div>';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-primary';
    btn.textContent = 'Задать цель';
    btn.addEventListener('click', () => openGoalSheet());
    box.appendChild(btn);
    return;
  }

  box.className = 'goal-card';
  box.innerHTML = `
    <div class="limit-head"><div><div class="muted">Цель</div><div class="goal-title"></div></div></div>
    <div class="goal-main"></div>
    <div class="list-group goal-breakdown"></div>`;
  box.querySelector('.goal-title').textContent =
    `${formatMoney(data.goal.amount)} к ${formatDate(data.goal.date)}`;
  box.querySelector('.limit-head').appendChild(rowButton('Изменить', 'accent', () => openGoalSheet()));

  const main = box.querySelector('.goal-main');
  if (g.days <= 0) {
    // Срок прошёл — просто сравниваем, что есть, с целью
    const reached = g.balance >= data.goal.amount;
    main.innerHTML = '<div class="goal-norm"></div><div class="muted"></div>';
    main.firstChild.textContent = reached ? 'Цель достигнута 🎉' : 'Срок цели прошёл';
    main.firstChild.classList.add(reached ? 'plus' : 'minus');
    main.lastChild.textContent = `На картах ${formatMoney(g.balance)} из ${formatMoney(data.goal.amount)}`;
  } else if (g.free <= 0) {
    main.innerHTML = '<div class="goal-norm minus"></div><div class="muted"></div>';
    main.firstChild.textContent = `Не хватает ${formatMoney(-g.free)}`;
    main.lastChild.textContent = 'Цель недостижима при текущих данных';
  } else {
    main.innerHTML = `
      <div class="muted">Можно тратить в день</div>
      <div class="goal-norm"></div>
      <div class="muted goal-days"></div>
      <div class="goal-today">
        <div class="limit-bar"><div class="limit-fill"></div></div>
        <div class="limit-line"><span class="goal-today-text"></span><span class="limit-pct"></span></div>
        <div class="limit-note"></div>
      </div>`;
    main.querySelector('.goal-norm').textContent = formatMoney(g.perDay);
    main.querySelector('.goal-days').textContent =
      `ещё ${g.days} ${plural(g.days, ['день', 'дня', 'дней'])} — до ${formatDate(data.goal.date)}`;
    const percent = g.perDay > 0 ? g.spentToday / g.perDay * 100 : 100;
    main.querySelector('.goal-today').classList.add('limit-' + limitLevel(percent));
    main.querySelector('.limit-fill').style.width = Math.min(percent, 100) + '%';
    main.querySelector('.goal-today-text').textContent = `Сегодня ${formatMoney(g.spentToday)}`;
    main.querySelector('.limit-pct').textContent = g.perDay > 0 ? formatPercent(g.spentToday, g.perDay) : '';
    main.querySelector('.limit-note').textContent = g.spentToday > g.perDay
      ? `Больше нормы на ${formatMoney(g.spentToday - g.perDay)} — завтра норма станет меньше`
      : `На сегодня осталось ${formatMoney(g.perDay - g.spentToday)}`;
  }

  // Расшифровка: из чего получилась норма
  const rows = [
    ['На картах (без сегодняшних трат)', formatMoney(g.startOfDay)],
    ['+ Ожидаемые доходы', formatMoney(g.planned)],
    ['− Цель', formatMoney(data.goal.amount)],
    ['= Свободно', formatMoney(g.free)]
  ];
  const list = box.querySelector('.goal-breakdown');
  for (const [name, value] of rows) {
    const row = document.createElement('div');
    row.className = 'list-row';
    row.innerHTML = '<div class="list-name"></div><div class="chart-sum"></div>';
    row.firstChild.textContent = name;
    row.lastChild.textContent = value;
    list.appendChild(row);
  }
}

function renderPlannedList() {
  const box = document.getElementById('planned-list');
  box.innerHTML = '';
  const today = todayISO();
  const items = [...data.plannedIncomes].sort((a, b) => a.date.localeCompare(b.date));
  for (const p of items) {
    const card = data.cards.find(c => c.id === p.cardId);
    const row = document.createElement('div');
    row.className = 'list-row planned-row';
    row.innerHTML = `<div class="op-text"><div class="list-name"></div><div class="muted"></div></div>
      <div class="chart-sum plus"></div>`;
    row.querySelector('.list-name').textContent = p.note || 'Ожидаемый доход';
    const parts = [formatDate(p.date), card ? card.name : 'карта'];
    if (card && card.archived) parts.push('карта удалена — не учитывается');
    else if (data.goal && p.date > data.goal.date) parts.push('после даты цели — не учитывается');
    else if (p.date < today) parts.push('срок прошёл');
    row.querySelector('.muted').textContent = parts.join(' · ');
    row.querySelector('.chart-sum').textContent = '+' + formatMoney(p.amount);
    row.appendChild(rowButton('Получено', 'accent', event => {
      event.stopPropagation();   // иначе откроется ещё и редактирование
      onPlannedReceived(p.id);
    }));
    row.addEventListener('click', () => openPlannedSheet(p.id));
    box.appendChild(row);
  }
  const add = document.createElement('div');
  add.className = 'list-row list-add';
  add.textContent = '+ Добавить ожидаемый доход';
  add.addEventListener('click', () => openPlannedSheet());
  box.appendChild(add);
}

// --- Панель «Цель» ---
function openGoalSheet() {
  editingGoal = !!data.goal;
  document.getElementById('goal-form').reset();
  document.getElementById('goal-error').textContent = '';
  document.getElementById('goal-delete').hidden = !editingGoal;
  if (data.goal) {
    document.getElementById('goal-amount').value = tiynToInput(data.goal.amount);
    document.getElementById('goal-date').value = data.goal.date;
  }
  showSheet('goal', editingGoal ? 'Цель' : 'Новая цель');
}

function onGoalFormSubmit(event) {
  event.preventDefault();
  const amount = parseTenge(document.getElementById('goal-amount').value);
  const date = document.getElementById('goal-date').value;
  let error = '';
  if (amount === null) error = 'Сумма — только цифры, например 500 000';
  else if (amount <= 0) error = 'Введите сумму больше нуля';
  else if (!date) error = 'Укажите дату';
  else if (date <= todayISO()) error = 'Дата цели должна быть позже сегодняшней';
  if (error) {
    document.getElementById('goal-error').textContent = error;
    return;
  }
  data.goal = { amount, date };
  saveData();
  closeSheet();
  refreshAll();
}

function deleteGoal() {
  if (!confirm('Удалить цель? Ожидаемые доходы останутся.')) return;
  data.goal = null;
  saveData();
  closeSheet();
  refreshAll();
}

// --- Панель «Ожидаемый доход» ---
function openPlannedSheet(id = null) {
  editingPlannedId = id;
  document.getElementById('planned-form').reset();
  document.getElementById('pl-error').textContent = '';
  document.getElementById('pl-delete').hidden = !id;
  const p = id ? data.plannedIncomes.find(x => x.id === id) : null;
  fillCardSelect(document.getElementById('pl-card'), p ? p.cardId : activeCards()[0]?.id);
  document.getElementById('pl-date').value = p ? p.date : todayISO();
  if (p) {
    document.getElementById('pl-amount').value = tiynToInput(p.amount);
    document.getElementById('pl-note').value = p.note;
  }
  const noCards = !document.getElementById('pl-card').value;
  if (noCards) document.getElementById('pl-error').textContent = 'Сначала добавьте карту';
  document.getElementById('pl-save').disabled = noCards;
  showSheet('planned', id ? 'Ожидаемый доход' : 'Новый ожидаемый доход');
}

function onPlannedFormSubmit(event) {
  event.preventDefault();
  const item = {
    amount: parseTenge(document.getElementById('pl-amount').value),
    cardId: document.getElementById('pl-card').value,
    date: document.getElementById('pl-date').value,
    note: document.getElementById('pl-note').value.trim()
  };
  let error = '';
  if (item.amount === null) error = 'Сумма — только цифры, например 1 500,50';
  else if (item.amount <= 0) error = 'Введите сумму больше нуля';
  else if (!item.cardId) error = 'Выберите карту';
  else if (!item.date) error = 'Укажите дату';
  if (error) {
    document.getElementById('pl-error').textContent = error;
    return;
  }
  if (editingPlannedId) Object.assign(data.plannedIncomes.find(x => x.id === editingPlannedId), item);
  else data.plannedIncomes.push({ id: crypto.randomUUID(), ...item });
  saveData();
  closeSheet();
  refreshAll();
}

function deletePlannedIncome(id) {
  data.plannedIncomes = data.plannedIncomes.filter(x => x.id !== id);
  saveData();
}

function onDeletePlanned() {
  if (!confirm('Точно удалить?')) return;
  deletePlannedIncome(editingPlannedId);
  closeSheet();
  refreshAll();
}

// «Получено» → панель дохода с заполненными полями; пользователь выбирает категорию
// (и может поправить сумму), а после «Сохранить» ожидаемый доход исчезает
function onPlannedReceived(id) {
  const p = data.plannedIncomes.find(x => x.id === id);
  openOpSheet();
  receivingPlannedId = id;   // после openOpSheet — он сбрасывает это поле
  setOpType('income');
  if (data.categories.income.includes('Зарплата') && /зарплат|аванс/i.test(p.note)) {
    opCategory = 'Зарплата';
    renderCategoryChips();
  }
  document.getElementById('op-amount').value = tiynToInput(p.amount);
  fillCardSelect(document.getElementById('op-card'), p.cardId);
  document.getElementById('op-note').value = p.note;
  document.getElementById('op-save').disabled = false;
  document.getElementById('op-error').textContent = '';
  document.getElementById('sheet-title').textContent = 'Доход получен';
}

// ===== Экспорт / импорт (шаг 9) =====
const MASK_PREFIX = '000000000000';   // 12 нулей + последние 4 цифры

// Карта после импорта без полного номера: номер не меняли — проверку Луна пропускаем
function isMaskedUnchanged(number) {
  const card = data.cards.find(c => c.id === editingCardId);
  return !!(card && card.numberMasked && card.number === number);
}

function exportData() {
  const withNumbers = confirm('Включить полные номера карт в файл?\n\nОК — да, Отмена — только последние 4 цифры');
  const copy = JSON.parse(JSON.stringify(data));   // глубокая копия — data не трогаем
  if (!withNumbers) {
    for (const card of copy.cards) {
      if (card.number) card.number = MASK_PREFIX + card.number.slice(-4);
      delete card.numberMasked;   // при импорте определим заново по маске
    }
  }
  downloadFile(JSON.stringify(copy, null, 2), `traty-${todayISO()}.json`, 'application/json');
}

// Скачивание текста как файла (JSON и CSV)
function downloadFile(text, fileName, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ===== Экспорт в Excel (CSV) — только для просмотра, обратно не импортируется =====
// Под русский Excel: разделитель «;», копейки через запятую, UTF-8 с BOM.
function csvCell(value) {
  let text = String(value);
  if (/^[=+\-@]/.test(text)) text = "'" + text;   // текст не должен стать формулой Excel
  return /[;"\n\r]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

// 150050 тиынов → "1500,50" (без пробелов, чтобы Excel понял как число)
function tiynToCsvNumber(tiyn) {
  const sign = tiyn < 0 ? '-' : '';
  const abs = Math.abs(tiyn);
  return sign + Math.floor(abs / 100) + ',' + String(abs % 100).padStart(2, '0');
}

function exportCsv() {
  const cardName = id => data.cards.find(c => c.id === id)?.name ?? '';
  const header = ['Дата', 'Тип', 'Сумма, ₸', 'Категория', 'Карта', 'На карту', 'Заметка'];
  const rows = [...data.operations]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(op => {
      const [y, m, d] = op.date.split('-');
      const signed = op.type === 'expense' ? -op.amount : op.amount;   // расход — с минусом
      return [
        `${d}.${m}.${y}`,
        OP_TYPES[op.type],
        tiynToCsvNumber(signed),
        csvCell(op.category || ''),
        csvCell(cardName(op.cardId)),
        csvCell(op.type === 'transfer' ? cardName(op.toCardId) : ''),
        csvCell(op.note || '')
      ].join(';');
    });
  const text = '\uFEFF' + [header.join(';'), ...rows].join('\r\n');
  downloadFile(text, `traty-${todayISO()}.csv`, 'text/csv;charset=utf-8');
}

// Проверка содержимого файла. Возвращает текст ошибки или ''
function validateImport(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return 'Это не файл «Трат»';
  if (typeof obj.version !== 'number') return 'В файле нет версии — это не файл «Трат»';
  if (obj.version > DATA_VERSION) return 'Файл из более новой версии приложения — сначала обновите приложение';
  if (!Array.isArray(obj.cards) || !Array.isArray(obj.operations)) return 'В файле нет карт или операций';
  const cats = obj.categories;
  if (!cats || !Array.isArray(cats.expense) || !Array.isArray(cats.income)) return 'В файле нет категорий';
  for (const c of obj.cards)
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || !Number.isInteger(c.initialBalance))
      return 'Повреждена запись карты';
  for (const op of obj.operations)
    if (!op || !['expense', 'income', 'transfer'].includes(op.type) || !Number.isInteger(op.amount)
        || typeof op.cardId !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(op.date))
      return 'Повреждена запись операции';
  return '';
}

// Дополняем то, чего может не быть в старом файле, и помечаем карты с маской
function normalizeImport(obj) {
  const empty = createEmptyData();
  const result = {
    version: DATA_VERSION,
    cards: obj.cards,
    operations: obj.operations,
    categories: obj.categories,
    budget: obj.budget && Number.isInteger(obj.budget.monthlyLimit) ? obj.budget : empty.budget,
    goal: obj.goal && Number.isInteger(obj.goal.amount) ? obj.goal : null,
    plannedIncomes: Array.isArray(obj.plannedIncomes) ? obj.plannedIncomes : []
  };
  for (const cat of ['expense', 'income'])
    if (!result.categories[cat].includes(OTHER)) result.categories[cat].push(OTHER);
  for (const card of result.cards) {
    card.numberMasked = typeof card.number === 'string' && card.number.startsWith(MASK_PREFIX);
    card.archived = !!card.archived;
  }
  return result;
}

async function onImportFile(event) {
  const file = event.target.files[0];
  event.target.value = '';   // чтобы тот же файл можно было выбрать снова
  if (!file) return;
  let obj;
  try {
    obj = JSON.parse(await file.text());
  } catch {
    alert('Не удалось прочитать файл — это не JSON');
    return;
  }
  const error = validateImport(obj);
  if (error) {
    alert(error);
    return;
  }
  const imported = normalizeImport(obj);
  const masked = imported.cards.filter(c => c.numberMasked).length;
  const question = `Заменить все текущие данные?\n\nВ файле: карт ${imported.cards.length}, операций ${imported.operations.length}.`
    + (masked ? `\nУ ${masked} карт(ы) нет полного номера — только последние 4 цифры.` : '');
  if (!confirm(question)) return;

  localStorage.setItem(STORAGE_KEY + '_before_import', JSON.stringify(data));   // запасная копия
  data = imported;
  saveData();
  selectedCardId = null;
  summaryMonth = todayISO().slice(0, 7);
  refreshAll();
  alert('Данные загружены ✅');
}

// Данные всего приложения
let data = loadData();
if (!Array.isArray(data.plannedIncomes)) data.plannedIncomes = [];   // на всякий случай для старых данных
if (data.goal === undefined) data.goal = null;

// ===== Проверка =====
function updateStatus() {
  document.getElementById('status').textContent =
    `Данные загружены! ✅ Карт: ${data.cards.length}, операций: ${data.operations.length}`;
}
refreshAll();

 document.getElementById('sheet-close').addEventListener('click', closeSheet);
document.getElementById('sheet-backdrop').addEventListener('click', closeSheet);
const sheetEl = document.getElementById('sheet');
sheetEl.addEventListener('touchstart', onSheetTouchStart, { passive: true });
sheetEl.addEventListener('touchmove', onSheetTouchMove, { passive: false });   // false — чтобы работал preventDefault
sheetEl.addEventListener('touchend', dragEnd);
sheetEl.addEventListener('touchcancel', dragEnd);
sheetEl.addEventListener('mousedown', onSheetMouseDown);
document.addEventListener('mousemove', onSheetMouseMove);   // на document — чтобы не терять мышь за краем панели
document.addEventListener('mouseup', dragEnd);

buildBankChips();
document.getElementById('card-form').addEventListener('submit', onCardFormSubmit);
document.getElementById('f-number').addEventListener('input', formatNumberInput);
document.getElementById('f-expiry').addEventListener('input', formatExpiryInput);
document.getElementById('f-color').addEventListener('input', () => { colorTouched = true; });
// Любой ввод в форме → обновить превью (срабатывает после авторазбивки номера/срока)
document.getElementById('card-form').addEventListener('input', updatePreview);
document.getElementById('copy-number').addEventListener('click', copyCardNumber);
document.getElementById('delete-card').addEventListener('click', deleteCard);

buildOpTypeChips();
document.getElementById('fab').addEventListener('click', () => openOpSheet());   // без аргумента — иначе придёт событие клика
document.getElementById('op-form').addEventListener('submit', onOpFormSubmit);
document.getElementById('op-delete').addEventListener('click', deleteOperation);

buildChartTypeChips();
document.getElementById('month-prev').addEventListener('click', () => {
  summaryMonth = shiftMonth(summaryMonth, -1); renderSummary();
});
document.getElementById('month-next').addEventListener('click', () => {
  summaryMonth = shiftMonth(summaryMonth, 1); renderSummary();
});

document.querySelectorAll('.tab-btn').forEach(btn =>
  btn.addEventListener('click', () => showTab(btn.dataset.tab)));
showTab('cards');

// Шаг 11: service worker — работа без интернета.
// Только по http(s): при открытии через file:/// не регистрируется.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch(err => console.warn('Service worker не зарегистрирован:', err));
  });
}
