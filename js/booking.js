/* ===================================================================
   Онлайн-запись: услуга → дата → время → контакты → заявка
   Заявка уходит в Google Таблицу + письмо на Gmail (Apps Script),
   а если адрес приёма не настроен — открывается WhatsApp, как раньше.
   =================================================================== */
(function () {
  const C = window.KHAN_CONFIG;
  const t = key => window.i18n.t(key);
  const $ = id => document.getElementById(id);
  const ENDPOINT = (C.bookingEndpoint || "").trim();

  const ICONS = { scissors: "i-scissors", kid: "i-kid", beard: "i-beard", comb: "i-comb" };
  const state = {
    services: new Set(), date: null, time: null, step: 1,
    busy: null,        // { capacity, bookings: { "ГГГГ-ММ-ДД": [[start, end], ...] } }
    busyLoadedAt: 0,
    sending: false,
    done: null         // данные принятой заявки, пока показано сообщение «Вы записаны»
  };

  const pad = n => String(n).padStart(2, "0");
  const fmtPrice = n => n.toLocaleString("ru-RU").replace(/ /g, " ") + " ₸";
  const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseKey = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const asStr = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

  function selected() { return C.services.filter(s => state.services.has(s.id)); }
  function totalPrice() { return selected().reduce((a, s) => a + s.price, 0); }
  function totalDuration() { return selected().reduce((a, s) => a + s.duration, 0); }
  function fmtDuration(min) {
    const h = Math.floor(min / 60), m = min % 60, u = t("services.min");
    const hu = window.i18n.lang === "en" ? "h" : (window.i18n.lang === "kz" ? "сағ" : "ч");
    return h ? `${h} ${hu}${m ? " " + m + " " + u : ""}` : `${m} ${u}`;
  }

  /* ---------- Занятое время из Google Таблицы ---------- */
  async function loadBusy(force) {
    if (!ENDPOINT) return;
    if (!force && Date.now() - state.busyLoadedAt < 60000) return;
    const today = new Date();
    const last = new Date(); last.setDate(today.getDate() + C.daysAhead);
    try {
      const url = `${ENDPOINT}?action=busy&from=${dateKey(today)}&to=${dateKey(last)}`;
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();
      if (data && data.ok) {
        state.busy = { capacity: data.capacity || 1, bookings: data.bookings || {} };
        state.busyLoadedAt = Date.now();
        renderDates(); renderTimes(); renderSummary();
      }
    } catch (e) {
      // нет связи — показываем все слоты, сервер всё равно проверит занятость при отправке
      console.warn("Не удалось загрузить занятое время", e);
    }
  }

  function isBusy(key, start, dur) {
    if (!state.busy) return false;
    const list = state.busy.bookings[key] || [];
    const end = start + dur;
    return list.filter(b => b[0] < end && start < b[1]).length >= state.busy.capacity;
  }

  /* ---------- Секция «Услуги» ---------- */
  function renderServiceCards() {
    $("servicesGrid").innerHTML = C.services.map(s => `
      <article class="svc__card reveal is-visible">
        <div class="svc__icon"><svg class="ico"><use href="#${ICONS[s.icon] || "i-scissors"}"/></svg></div>
        <h3 class="svc__name">${t(`services.${s.id}.name`)}</h3>
        <p class="svc__desc">${t(`services.${s.id}.desc`)}</p>
        <div class="svc__dur"><svg class="ico"><use href="#i-clock"/></svg>${s.duration} ${t("services.min")}</div>
        <div class="svc__price"><span>${fmtPrice(s.price)}</span></div>
        <button type="button" class="btn" data-choose="${s.id}">${t("services.choose")}</button>
      </article>`).join("");
  }

  /* ---------- Шаг 1: услуги ---------- */
  function renderPick() {
    $("pickServices").innerHTML = C.services.map(s => `
      <button type="button" class="pick__opt ${state.services.has(s.id) ? "is-selected" : ""}" data-svc="${s.id}" aria-pressed="${state.services.has(s.id)}">
        <span class="pick__check"><svg class="ico"><use href="#i-check"/></svg></span>
        <span class="pick__info">
          <span class="pick__name">${t(`services.${s.id}.name`)}</span>
          <span class="pick__meta">${s.duration} ${t("services.min")}</span>
        </span>
        <span class="pick__price">${fmtPrice(s.price)}</span>
      </button>`).join("");
  }

  /* ---------- Слоты времени ---------- */
  // [{ m: минуты от полуночи, busy: true/false }]
  function slotsFor(day) {
    const dur = Math.max(totalDuration(), C.slotStepMinutes);
    const key = dateKey(day);
    const now = new Date();
    const isToday = key === dateKey(now);
    const minNow = now.getHours() * 60 + now.getMinutes() + 30; // запись минимум за 30 минут
    const out = [];
    for (let m = C.workHours.open * 60; m + dur <= C.workHours.close * 60; m += C.slotStepMinutes) {
      if (isToday && m < minNow) continue;
      out.push({ m, busy: isBusy(key, m, dur) });
    }
    return out;
  }

  /* ---------- Шаг 2: даты ---------- */
  function renderDates() {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    let html = "";
    for (let i = 0; i < C.daysAhead; i++) {
      const d = new Date(today); d.setDate(today.getDate() + i);
      const key = dateKey(d);
      const empty = !slotsFor(d).some(s => !s.busy);
      if (empty && state.date === key) { state.date = null; state.time = null; }
      const tag = i === 0 ? t("booking.today") : i === 1 ? t("booking.tomorrow") : "";
      html += `<button type="button" class="date ${state.date === key ? "is-selected" : ""}" data-date="${key}" ${empty ? "disabled" : ""}>
        <span class="date__wd">${window.i18n.formatDate(d, { weekday: "short" }).replace(".", "")}</span>
        <span class="date__d">${d.getDate()}</span>
        <span class="date__m">${window.i18n.formatDate(d, { month: "short" }).replace(".", "")}</span>
        <span class="date__tag">${tag}</span>
      </button>`;
    }
    $("pickDates").innerHTML = html;
  }

  /* ---------- Шаг 3: время ---------- */
  function renderTimes() {
    const box = $("pickTimes");
    if (!state.date) { box.innerHTML = `<p class="times__empty">${t("booking.errDate")}</p>`; return; }
    const slots = slotsFor(parseKey(state.date));
    const free = slots.filter(s => !s.busy).map(s => asStr(s.m));
    if (state.time && !free.includes(state.time)) state.time = null;
    if (!free.length) { box.innerHTML = `<p class="times__empty">${t("booking.noSlots")}</p>`; return; }
    const groups = [
      ["booking.morning", slots.filter(s => s.m < 12 * 60)],
      ["booking.day", slots.filter(s => s.m >= 12 * 60 && s.m < 17 * 60)],
      ["booking.evening", slots.filter(s => s.m >= 17 * 60)]
    ].filter(g => g[1].length);
    box.innerHTML = groups.map(([label, list]) => `
      <div class="times__group">
        <p class="times__label">${t(label)}</p>
        <div class="times__grid">${list.map(s => {
          const str = asStr(s.m);
          return s.busy
            ? `<button type="button" class="slot is-busy" disabled title="${t("booking.busySlot")}">${str}</button>`
            : `<button type="button" class="slot ${state.time === str ? "is-selected" : ""}" data-time="${str}">${str}</button>`;
        }).join("")}</div>
      </div>`).join("");
  }

  /* ---------- Итог ---------- */
  function fmtDateLong(key) {
    return window.i18n.formatDate(parseKey(key), { weekday: "long", day: "numeric", month: "long" });
  }
  function renderSummary() {
    const sel = selected();
    $("sumServices").innerHTML = sel.length ? sel.map(s => `${t(`services.${s.id}.name`)} — ${fmtPrice(s.price)}`).join("<br>") : t("booking.notSelected");
    $("sumDate").textContent = state.date ? fmtDateLong(state.date) : t("booking.notSelected");
    $("sumTime").textContent = state.time || t("booking.notSelected");
    $("sumTotal").textContent = fmtPrice(totalPrice());
    $("sumDur").textContent = fmtDuration(totalDuration());
  }

  /* ---------- Шаги ---------- */
  function validate(step) {
    if (step >= 1 && !state.services.size) return { step: 1, msg: "booking.errService" };
    if (step >= 2 && !state.date) return { step: 2, msg: "booking.errDate" };
    if (step >= 3 && !state.time) return { step: 3, msg: "booking.errTime" };
    if (step >= 4) {
      const name = $("fName"), phone = $("fPhone");
      name.classList.toggle("is-invalid", !name.value.trim());
      phone.classList.toggle("is-invalid", phoneDigits(phone.value).length !== 10);
      if (!name.value.trim()) return { step: 4, msg: "booking.errName", focus: name };
      if (phoneDigits(phone.value).length !== 10) return { step: 4, msg: "booking.errPhone", focus: phone };
    }
    return null;
  }

  function showError(key) {
    $("bkError").textContent = key ? t(key) : "";
    $("bkError").dataset.key = key || "";
    $("bkWaFallback").hidden = key !== "booking.errNetwork";
  }

  function goTo(step) {
    // нельзя перескочить вперёд, пока не заполнены предыдущие шаги
    if (step > state.step) {
      const err = validate(step - 1);
      if (err) { state.step = err.step; showError(err.msg); updateSteps(); if (err.focus) err.focus.focus(); return; }
    }
    state.step = step;
    showError("");
    if (step === 2 || step === 3) loadBusy(false);
    if (step === 3) renderTimes();
    updateSteps();
  }

  function updateSteps() {
    document.querySelectorAll(".steps__item").forEach(li => {
      const n = +li.dataset.step;
      li.classList.toggle("is-active", n === state.step);
      li.classList.toggle("is-done", n < state.step);
    });
    document.querySelectorAll(".bk__panel").forEach(p => p.classList.toggle("is-active", +p.dataset.panel === state.step));
    $("bkBack").hidden = state.step === 1;
    $("bkNext").hidden = state.step === 4;
    $("bkSubmit").hidden = state.step !== 4;
  }

  // любое изменение после успешной отправки — начинаем новую заявку
  function resetSuccess() {
    $("bkSuccess").hidden = true;
    $("bkSubmit").disabled = false;
    if (state.done) startOver();
  }

  /* ---------- Сообщение «Вы записаны» на месте формы ---------- */
  function renderDone() {
    const d = state.done;
    if (!d) return;
    const rows = [
      ["wa.services", d.services.map(id => t(`services.${id}.name`)).join(", ")],
      ["wa.date", fmtDateLong(d.date)],
      ["wa.time", d.time],
      ["wa.total", fmtPrice(d.total)],
      ["wa.name", d.name]
    ];
    $("doneList").replaceChildren(...rows.map(([label, value]) => {
      const row = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");
      dt.textContent = t(label);
      dd.textContent = value; // textContent — имя вводит посетитель
      row.append(dt, dd);
      return row;
    }));
  }

  function showDone(data) {
    state.done = data;
    renderDone();
    const box = $("bkDone");
    box.parentElement.classList.add("is-done");
    box.hidden = false;
    box.focus({ preventScroll: true });
    box.parentElement.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function startOver() {
    state.done = null;
    $("bkDone").hidden = true;
    $("bkDone").parentElement.classList.remove("is-done");
    state.services.clear();
    state.date = null;
    state.time = null;
    state.step = 1;
    $("fComment").value = "";
    showError("");
    renderAll();
    updateSteps();
  }

  /* ---------- Телефон: маска +7 (___) ___-__-__ ---------- */
  function phoneDigits(v) {
    let d = v.replace(/\D/g, "");
    if (d.length > 10 && (d[0] === "7" || d[0] === "8")) d = d.slice(1);
    else if (d.length === 11 && d[0] === "8") d = d.slice(1);
    return d.slice(0, 10);
  }
  function maskPhone(e) {
    const input = e.target;
    const raw = input.value.trim();
    let d = raw.replace(/\D/g, "");
    // «+7» в начале — это код страны, его отбрасываем.
    // Без «+7» первая цифра считается частью номера (708…, 777…),
    // и только полный номер из 11 цифр на 7/8 (вставка 8701…) теряет код страны.
    if (raw.startsWith("+7")) d = d.slice(1);
    else if (d.length === 11 && /^[78]/.test(d)) d = d.slice(1);
    d = d.slice(0, 10);
    let out = "+7";
    if (d.length) out += " (" + d.slice(0, 3);
    if (d.length > 3) out += ")";
    if (d.length > 3) out += " " + d.slice(3, 6);
    if (d.length > 6) out += "-" + d.slice(6, 8);
    if (d.length > 8) out += "-" + d.slice(8, 10);
    input.value = d.length ? out : "";
    input.classList.remove("is-invalid");
  }

  /* ---------- WhatsApp (запасной вариант) ---------- */
  function whatsappUrl() {
    const lines = [
      t("wa.hello"),
      "",
      `✂️ ${t("wa.services")}: ${selected().map(s => t(`services.${s.id}.name`)).join(", ")}`,
      `📅 ${t("wa.date")}: ${fmtDateLong(state.date)}`,
      `🕒 ${t("wa.time")}: ${state.time}`,
      `💰 ${t("wa.total")}: ${fmtPrice(totalPrice())}`,
      `👤 ${t("wa.name")}: ${$("fName").value.trim()}`,
      `📞 ${t("wa.phone")}: ${$("fPhone").value}`
    ];
    const comment = $("fComment").value.trim();
    if (comment) lines.push(`💬 ${t("wa.comment")}: ${comment}`);
    return `https://wa.me/${C.whatsapp}?text=${encodeURIComponent(lines.join("\n"))}`;
  }

  /* ---------- Отправка заявки ---------- */
  async function submit(e) {
    e.preventDefault();
    if (state.sending) return;
    const err = validate(4);
    if (err) { state.step = err.step; showError(err.msg); updateSteps(); if (err.focus) err.focus.focus(); return; }

    if (!ENDPOINT) {
      window.open(whatsappUrl(), "_blank", "noopener");
      $("bkSuccess").textContent = t("booking.success");
      $("bkSuccess").hidden = false;
      return;
    }

    const ru = window.I18N.ru;
    const payload = {
      date: state.date,
      time: state.time,
      duration: totalDuration(),
      total: totalPrice(),
      services: selected().map(s => ru[`services.${s.id}.name`]).join(", "), // владельцу — по-русски
      name: $("fName").value.trim(),
      phone: $("fPhone").value.trim(),
      comment: $("fComment").value.trim(),
      lang: window.i18n.lang,
      website: $("fWebsite").value // ловушка для ботов
    };

    setSending(true);
    showError("");
    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // без preflight-запроса
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.ok) {
        showDone({
          services: selected().map(s => s.id),
          date: payload.date,
          time: payload.time,
          total: payload.total,
          name: payload.name
        });
        loadBusy(true);
      } else if (data.error === "busy") {
        state.time = null;
        await loadBusy(true);
        state.step = 3;
        renderTimes(); renderSummary(); updateSteps();
        showError("booking.errBusy");
      } else {
        showError("booking.errNetwork");
      }
    } catch (ex) {
      console.error(ex);
      showError("booking.errNetwork");
    } finally {
      setSending(false);
    }
  }

  function setSending(on) {
    state.sending = on;
    const btn = $("bkSubmit");
    btn.classList.toggle("is-loading", on);
    btn.querySelector("[data-submit-label]").textContent = t(on ? "booking.sending" : submitLabelKey());
    $("bkBack").disabled = on;
  }

  const submitLabelKey = () => ENDPOINT ? "booking.submitSend" : "booking.submit";
  function renderSubmitButton() {
    const btn = $("bkSubmit");
    btn.querySelector("use").setAttribute("href", ENDPOINT ? "#i-check" : "#i-whatsapp");
    btn.querySelector("[data-submit-label]").textContent = t(state.sending ? "booking.sending" : submitLabelKey());
  }

  /* ---------- Обработчики ---------- */
  function bind() {
    $("servicesGrid").addEventListener("click", e => {
      const btn = e.target.closest("[data-choose]");
      if (!btn) return;
      resetSuccess(); // сначала сбрасываем прошлую заявку, потом добавляем услугу
      state.services.add(btn.dataset.choose);
      renderAll();
      state.step = 2;
      showError("");
      updateSteps();
      loadBusy(false);
      document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
    });

    $("pickServices").addEventListener("click", e => {
      const opt = e.target.closest("[data-svc]");
      if (!opt) return;
      const id = opt.dataset.svc;
      state.services.has(id) ? state.services.delete(id) : state.services.add(id);
      resetSuccess();
      showError("");
      renderAll();
    });

    $("pickDates").addEventListener("click", e => {
      const b = e.target.closest("[data-date]");
      if (!b) return;
      state.date = b.dataset.date;
      resetSuccess();
      showError("");
      renderDates(); renderTimes(); renderSummary();
      goTo(3);
    });

    $("pickTimes").addEventListener("click", e => {
      const b = e.target.closest("[data-time]");
      if (!b) return;
      state.time = b.dataset.time;
      resetSuccess();
      showError("");
      renderTimes(); renderSummary();
      goTo(4);
    });

    $("bkNext").addEventListener("click", () => goTo(Math.min(state.step + 1, 4)));
    $("bkBack").addEventListener("click", () => goTo(Math.max(state.step - 1, 1)));
    $("steps").addEventListener("click", e => {
      const li = e.target.closest("[data-step]");
      if (li) goTo(+li.dataset.step);
    });
    $("fPhone").addEventListener("input", maskPhone);
    $("fPhone").addEventListener("focus", e => { if (!e.target.value) e.target.value = "+7 ("; });
    $("fPhone").addEventListener("blur", e => { if (phoneDigits(e.target.value).length === 0) e.target.value = ""; });
    $("fName").addEventListener("input", e => e.target.classList.remove("is-invalid"));
    $("bkWaFallback").addEventListener("click", e => { e.currentTarget.href = whatsappUrl(); });
    $("bookingForm").addEventListener("submit", submit);
    $("bkAgain").addEventListener("click", () => resetSuccess());

    document.addEventListener("langchange", () => {
      renderAll();
      renderSubmitButton();
      const key = $("bkError").dataset.key;
      if (key) showError(key);
      if (!$("bkSuccess").hidden) $("bkSuccess").textContent = t("booking.success");
      renderDone();
    });
  }

  function renderAll() {
    renderServiceCards();
    renderPick();
    renderDates();
    renderTimes();
    renderSummary();
  }

  window.KhanBooking = {
    init() { bind(); renderAll(); renderSubmitButton(); updateSteps(); loadBusy(true); }
  };
})();
