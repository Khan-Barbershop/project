/* ===================================================================
   KHAN BARBERSHOP — настройки сайта
   Здесь владелец меняет номер, цены, часы работы, адрес и соцсети.
   =================================================================== */
window.KHAN_CONFIG = {
  // Номер WhatsApp в международном формате БЕЗ "+" и пробелов (из карточки 2ГИС)
  whatsapp: "77052228154",

  // Адрес приёма заявок (Google Apps Script → «Веб-приложение», ссылка оканчивается на /exec).
  // Пока пусто — заявка, как раньше, открывается в WhatsApp.
  // Как получить ссылку — см. ИНСТРУКЦИЯ-ЗАЯВКИ.md
  bookingEndpoint: "https://script.google.com/macros/s/AKfycbwMTZ0e82cSOXGbqCQP01-tH_EJ7k1FSb_koEOkpXQ1hlei8AEqp_cEVtCDnqMMsjxC/exec",

  // Телефон для отображения на сайте
  phoneDisplay: "+7 (705) 222-81-54",
  phoneLink: "+77052228154",

  // Соцсети (оставьте пустую строку "", чтобы скрыть иконку)
  instagram: "https://instagram.com/barbershop.khan",

  // Карточка заведения в 2ГИС
  gis: {
    firmId: "70000001111206653",
    url: "https://2gis.kz/almaty/firm/70000001111206653",
    reviewsUrl: "https://2gis.kz/almaty/firm/70000001111206653/tab/reviews",
    rating: 4.9,
    ratingsCount: 164
  },

  // Адрес — используется для карты и маршрутов
  address: {
    // координаты заведения Khan barbershop из 2ГИС
    lat: 43.253051,
    lng: 76.81619,
    query: "Алматы, микрорайон Нуркент, 100 блок 8",
    ru: "г. Алматы, мкр. Нуркент, 100, блок 8",
    kz: "Алматы қ., Нұркент ш/а, 100, 8-блок",
    en: "100 Nurkent microdistrict, block 8, Almaty"
  },

  // Часы работы (24-часовой формат)
  workHours: { open: 10, close: 22 },
  slotStepMinutes: 30, // шаг слотов записи
  daysAhead: 14,       // на сколько дней вперёд можно записаться

  // Услуги: id, цена в тенге, длительность в минутах.
  // Названия/описания переводятся в js/i18n.js (ключи services.<id>.*)
  services: [
    { id: "men",   price: 4000, duration: 60, icon: "scissors" },
    { id: "kids",  price: 2500, duration: 45, icon: "kid" },
    { id: "beard", price: 2000, duration: 30, icon: "beard" },
    { id: "style", price: 1000, duration: 20, icon: "comb" }
  ]
};
