/* ===================================================================
   Общая логика: шапка, меню, языки, соцсети, карта, маршруты, анимации
   =================================================================== */
(function () {
  const C = window.KHAN_CONFIG;
  const $ = id => document.getElementById(id);
  const addr = encodeURIComponent(C.address.query);

  /* ---------- Соцсети ---------- */
  const socials = [
    { url: `https://wa.me/${C.whatsapp}`, icon: "i-whatsapp", label: "WhatsApp" },
    { url: C.instagram, icon: "i-instagram", label: "Instagram" },
    { url: C.gis && C.gis.url, icon: "i-2gis", label: "2ГИС" }
  ].filter(s => s.url);
  document.querySelectorAll("[data-socials]").forEach(box => {
    box.innerHTML = socials.map(s =>
      `<a href="${s.url}" target="_blank" rel="noopener" aria-label="${s.label}"><svg class="ico"><use href="#${s.icon}"/></svg></a>`
    ).join("");
  });

  /* ---------- Контакты ---------- */
  $("phoneLink").href = `tel:${C.phoneLink}`;
  $("phoneText").textContent = C.phoneDisplay;
  $("waLink").href = `https://wa.me/${C.whatsapp}`;
  $("hoursText").textContent = `${String(C.workHours.open).padStart(2, "0")}:00–${C.workHours.close}:00`;
  $("year").textContent = new Date().getFullYear();

  /* ---------- Карта и маршруты ---------- */
  const { lat, lng } = C.address;
  const point = `${lat},${lng}`;
  $("map").src = `https://maps.google.com/maps?q=${point}&z=16&hl=ru&output=embed`;
  // 2ГИС открывает карточку самого заведения (с отзывами, фото и кнопкой маршрута)
  $("route2gis").href = C.gis ? C.gis.url : `https://2gis.kz/almaty/search/${addr}`;
  $("routeYandex").href = `https://yandex.kz/maps/?rtext=~${point}&rtt=auto`;
  $("routeGoogle").href = `https://www.google.com/maps/dir/?api=1&destination=${point}`;

  $("routeMe").addEventListener("click", () => {
    const status = $("geoStatus");
    const dest = `https://www.google.com/maps/dir/?api=1&destination=${point}&travelmode=driving`;
    // окно открываем сразу (иначе браузер заблокирует всплывающее окно после ожидания геолокации)
    const win = window.open("about:blank", "_blank");
    if (win) win.opener = null;
    const go = url => { if (win) win.location.href = url; else window.location.href = url; };

    if (!navigator.geolocation) { status.textContent = window.i18n.t("contacts.geoError"); go(dest); return; }
    status.textContent = window.i18n.t("contacts.geoWait");
    navigator.geolocation.getCurrentPosition(
      pos => {
        status.textContent = "";
        const { latitude, longitude } = pos.coords;
        go(`${dest}&origin=${latitude.toFixed(6)},${longitude.toFixed(6)}`);
      },
      () => { status.textContent = window.i18n.t("contacts.geoError"); go(dest); },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  });

  /* ---------- Языки ---------- */
  document.querySelectorAll(".lang__btn").forEach(btn =>
    btn.addEventListener("click", () => window.i18n.setLang(btn.dataset.lang))
  );

  /* ---------- Тема: светлая / тёмная ---------- */
  const root = document.documentElement;
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const currentTheme = () => root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  const applyTheme = (theme, save) => {
    root.setAttribute("data-theme", theme);
    if (themeMeta) themeMeta.content = theme === "dark" ? "#0e1713" : "#1e4a37";
    const btn = $("themeToggle");
    if (btn) btn.setAttribute("aria-pressed", String(theme === "dark"));
    if (save) { try { localStorage.setItem("khan-theme", theme); } catch (e) {} }
  };
  applyTheme(currentTheme(), false);
  $("themeToggle").addEventListener("click", () => applyTheme(currentTheme() === "dark" ? "light" : "dark", true));

  /* ---------- Шапка и мобильное меню ---------- */
  const header = $("header"), burger = $("burger"), nav = $("nav");
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 30);
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  const closeMenu = () => { nav.classList.remove("is-open"); burger.setAttribute("aria-expanded", "false"); };
  burger.addEventListener("click", () => {
    const open = !nav.classList.contains("is-open");
    nav.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", String(open));
  });
  nav.addEventListener("click", e => { if (e.target.closest("a")) closeMenu(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeMenu(); });

  /* ---------- Активный пункт меню ---------- */
  const links = [...document.querySelectorAll(".nav__link")];
  const sections = links.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  const navObserver = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      links.forEach(a => a.classList.toggle("is-active", a.getAttribute("href") === "#" + en.target.id));
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach(s => navObserver.observe(s));

  /* ---------- Запуск ---------- */
  window.i18n.apply();
  window.KhanBooking.init();
  window.KhanReviews.render();

  /* ---------- Появление блоков при скролле ---------- */
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (en.isIntersecting) { en.target.classList.add("is-visible"); revealObserver.unobserve(en.target); }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal:not(.is-visible)").forEach((el, i) => {
    el.style.transitionDelay = `${(i % 5) * 70}ms`;
    revealObserver.observe(el);
  });
})();
