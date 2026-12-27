"use strict";

// Даты сверяются с организаторами. Длительности ниже — оценки для плана.
const weeklyIdeas = {
  checked: "2026-12-27",
  leisure: [
    { title: "Лекция или мастер-класс", minutes: 90, source: "Timepad", url: "https://t.me/s/Timepadru_spb" },
    { title: "Кино или короткий концерт", minutes: 120, source: "Яндекс Афиша", url: "https://afisha.yandex.ru/saint-petersburg" },
    { title: "Ужин в новом ресторане", minutes: 90, source: "Restoclub", url: "https://www.restoclub.ru/spb/catalog/novie-restorany-cafe-i-bary-v-peterburge" },
    { title: "Фестиваль или выставка", minutes: 120, source: "Культура Петербурга", url: "https://spbcult.ru/" },
    { title: "Прогулка и программа острова", minutes: 90, source: "Новая Голландия", url: "https://www.newhollandsp.ru/events/all-events/" },
    { title: "Театр или концерт", minutes: 150, source: "Мариинский театр", url: "https://www.mariinsky.ru/playbill/playbill/" }
  ],
  venues: [
    { title: "Выставка «Задержите дыхание»", minutes: 90, source: "Севкабель Порт",
      url: "https://holdyourbreath.sevcableport.ru/", from: "2026-12-19", through: "2027-03-14",
      opens: 11 * 60, closes: 22 * 60 }
  ],
  projects: {
    vernada: { title: "Выбрать деловые встречи и темы для контента", minutes: 60, source: "Экспофорум",
      url: "https://www.expoforum.ru/calendar/" },
    forest: { title: "Посмотреть отраслевые решения и выписать контакты для знакомства", minutes: 60,
      source: "Экология большого города", url: "https://ecology.expoforum.ru/ru/" }
  },
  events: [
    { title: "Рекламный хаб Северной столицы", from: "2027-02-10", through: "2027-02-11",
      projects: ["vernada", "forest"], source: "Экспофорум",
      url: "https://new.expoforum.ru/calendar/reklamnyj-hab-severnoj-stolicy-2027/" },
    { title: "Экология большого города", from: "2027-03-17", through: "2027-03-19",
      projects: ["vernada", "forest"], source: "Организатор", url: "https://ecology.expoforum.ru/ru/" },
    { title: "ИнтерСтройЭкспо", from: "2027-04-07", through: "2027-04-09",
      projects: ["vernada", "forest"], source: "Организатор",
      url: "https://www.interstroyexpo.com/ru-RU/press/news/10840.aspx" }
  ]
};
