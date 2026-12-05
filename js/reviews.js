/* ===================================================================
   Отзывы из 2ГИС (Khan barbershop, firm 70000001111206653)
   Самые новые отзывы, скопированы 05.12.2026.
   Чтобы обновить: откройте карточку в 2ГИС → «Отзывы» и добавьте новые
   записи В НАЧАЛО списка (date — дата отзыва в формате ГГГГ-ММ-ДД).
   На сайте показываются 6 самых свежих по дате.
   =================================================================== */
window.KHAN_REVIEWS = [
  { name: "Jaken",       rating: 5, date: "2026-12-05", verified: true,
    text: "Аслан барбер шашты өте сапалы әрі ұқыпты алады! Өз ісінің нағыз маманы. Әр детальға мән береді, нәтижесі өте керемет. Қызмет көрсетуі де жоғары деңгейде. Міндетті түрде ұсынамын! 🔥" },
  { name: "Бейбарыс А.", rating: 5, date: "2026-11-29", verified: true,
    text: "Базара нету 10/10 🔥" },
  { name: "Дастан Ж.",   rating: 5, date: "2026-11-19", verified: true,
    text: "Хороший барбершоп, в конце дали кофе в подарок" },
  { name: "Tima",        rating: 5, date: "2026-11-18", verified: true,
    text: "Жаксы алап берди" },
  { name: "Берик",       rating: 5, date: "2026-10-27", verified: true,
    text: "Отличные мастера. Два раза подстригался у разных мастеров 👍 Спасибо" },
  { name: "Жандос Б.",   rating: 5, date: "2026-10-05", verified: true,
    text: "Жигиттер жаксы алады. Багасы да жаксы. Советую." }
];

(function () {
  const C = window.KHAN_CONFIG;
  const t = k => window.i18n.t(k);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const star = on => `<svg class="ico ${on ? "is-on" : ""}"><use href="#i-star"/></svg>`;

  function render() {
    const box = document.getElementById("reviewsGrid");
    if (!box) return;
    const fmt = new Intl.DateTimeFormat(window.i18n.locale, { day: "numeric", month: "long", year: "numeric" });
    const list = [...window.KHAN_REVIEWS].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);

    box.innerHTML = list.map(r => {
      const [y, m, d] = r.date.split("-").map(Number);
      return `
      <article class="rev reveal is-visible">
        <svg class="rev__quote"><use href="#i-quote"/></svg>
        <header class="rev__head">
          <span class="rev__ava">${esc(r.name.trim()[0].toUpperCase())}</span>
          <div class="rev__who">
            <b>${esc(r.name)}</b>
            <span>${fmt.format(new Date(y, m - 1, d))}</span>
          </div>
        </header>
        <div class="rev__stars" aria-label="${r.rating}/5">${[1, 2, 3, 4, 5].map(i => star(i <= r.rating)).join("")}</div>
        <p class="rev__text">${esc(r.text)}</p>
        ${r.verified ? `<p class="rev__ok"><svg class="ico"><use href="#i-check"/></svg>${t("reviews.verified")}</p>` : ""}
      </article>`;
    }).join("");

    const g = C.gis;
    document.getElementById("revRating").textContent = g.rating.toFixed(1);
    document.getElementById("revCount").textContent = `${g.ratingsCount} ${t("reviews.ratings")}`;
    document.getElementById("revStars").innerHTML = [1, 2, 3, 4, 5].map(i => star(i <= Math.round(g.rating))).join("");
    document.getElementById("revAll").href = g.reviewsUrl;
    document.getElementById("revLeave").href = g.reviewsUrl;
  }

  document.addEventListener("langchange", render);
  window.KhanReviews = { render };
})();
