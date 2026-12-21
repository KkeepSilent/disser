import type { Language } from "@/lib/translations";

type Material = {
  goal: string;
  sections: { title: string; paragraphs: string[]; points?: string[] }[];
  example: string;
  exercise: string[];
  question: string;
  answer: string;
  sources?: { title: string; href: string }[];
};

// Казахская версия необязательна (kk); без неё используется русский текст.
export const lessonMaterials: Record<string, Record<Exclude<Language, "kk">, Material> & { kk?: Material }> = {
  "risk-basics": {
    ru: {
      goal: "Научиться оценивать возможный убыток до входа и отличать размер позиции от риска.",
      sections: [
        { title: "Сначала условие выхода", paragraphs: [
          "Направление следующей свечи неизвестно. В учебной сделке сначала сформулируйте идею и уровень, при котором она перестаёт работать. Для Buy защитный стоп располагается ниже входа, для Sell — выше. Сам по себе стоп не делает сделку безопасной: важны расстояние до него и количество актива.",
          "Риск оценивают в деньгах и в доле капитала. Большой номинал с близким стопом и маленький номинал с далёким стопом могут иметь одинаковый запланированный убыток. Проверяйте оба показателя, а не только число монет в поле ввода."
        ] },
        { title: "Как рассчитать количество", paragraphs: [
          "Планируемый убыток = |цена входа − стоп| × количество. Доля риска = планируемый убыток / учебный баланс × 100%. Если бюджет риска уже выбран, количество = бюджет риска / расстояние до стопа.",
          "Лимит наставника в 3% — правило этого упражнения, а не универсальная рекомендация. При нескольких позициях нужно учитывать суммарный риск. Пять отдельных сделок с небольшим риском всё равно могут дать большой общий убыток."
        ] },
        { title: "Проверьте ограничения модели", paragraphs: [
          "В этом тренажёре balance показывает денежный остаток: Buy его уменьшает, открытие Sell увеличивает. Это не equity и не прибыль. Прибыль определяется после закрытия позиции. Поэтому рост balance после Sell не означает удачную сделку.",
          "Стоп не обещает точный размер потерь на реальном рынке: возможны разрывы цены, издержки и исполнение по другой цене. В тренажёре используются упрощённые правила. Здесь полезно тренировать последовательность решения, а не ожидать такой же результат на бирже."
        ] }
      ],
      example: "Условный баланс — $25 000, учебный бюджет риска — $250, вход — $100, стоп Buy — $95. Расстояние $5, количество 250 / 5 = 50 единиц. Номинал — $5 000, запланированный убыток — $250, или 1%. Если количество удвоить, риск станет 2%, даже при том же стопе.",
      exercise: ["Запишите текущую цену и выберите стоп по правильную сторону входа.", "Посчитайте возможный убыток для количества 0.01 до нажатия Buy или Sell.", "Сравните свой расчёт с колонкой «Риск». После закрытия объясните, почему реальный результат упражнения мог отличаться от плана."],
      question: "Вход $200, стоп Buy $190, количество 3. Какой запланированный убыток и что будет при увеличении количества до 6?",
      answer: "$30: (200 − 190) × 3. При количестве 6 — $60. Расстояние до стопа осталось прежним, но риск удвоился."
    },
    en: {
      goal: "Estimate a possible loss before entering and distinguish position size from risk.",
      sections: [
        { title: "Define the exit first", paragraphs: [
          "The next candle is unknown. First state your trade idea and the level at which it would stop making sense. A protective Buy stop is below entry; a Sell stop is above it. A stop alone does not make a trade safe: both its distance and the quantity matter.",
          "Measure risk in money and as a share of the account. A large position with a close stop and a small position with a distant stop can have the same planned loss. Check both exposure and loss, rather than only the number of coins in the input."
        ] },
        { title: "Calculate the quantity", paragraphs: [
          "Planned loss = |entry price − stop| × quantity. Risk share = planned loss / practice balance × 100%. Given a risk budget, quantity = risk budget / stop distance.",
          "The mentor's 3% threshold is an exercise rule, not a universal recommendation. Multiple positions require an aggregate risk check. Several individually small exposures can still produce a large combined loss."
        ] },
        { title: "Understand the model", paragraphs: [
          "Here, balance means cash: Buy reduces it and opening Sell increases it. This is neither equity nor profit. Profit is realised when the position closes. A higher cash balance after Sell does not indicate a successful trade.",
          "A real-market stop does not promise a precise loss: gaps, costs and execution differences are possible. This simulator simplifies those effects. Use it to practise a decision process rather than to predict exchange results."
        ] }
      ],
      example: "Suppose the balance is $25,000, the practice risk budget $250, entry $100 and Buy stop $95. The $5 distance gives 250 / 5 = 50 units. Exposure is $5,000 and planned loss $250, or 1%. Doubling quantity doubles risk to 2% with the same stop.",
      exercise: ["Record the current price and choose a stop on the appropriate side of entry.", "Calculate the planned loss for 0.01 units before clicking Buy or Sell.", "Compare your calculation with the Risk column. After closing, explain any difference between the plan and the realised result."],
      question: "Entry $200, Buy stop $190, quantity 3. What is the planned loss, and what happens at quantity 6?",
      answer: "$30: (200 − 190) × 3. With 6 units it is $60. Stop distance is unchanged, but risk doubles."
    }
  },
  orders: {
    ru: {
      goal: "Понимать, что задаёт тип ордера: цену, условие активации или скорость исполнения.",
      sections: [
        { title: "Market, limit и stop", paragraphs: [
          "Market исполняется по доступным ценам рынка; цена на экране не гарантируется. Limit задаёт допустимую цену: покупка по указанной цене или ниже, продажа — по ней или выше, но исполнения может не быть. Stop после достижения уровня превращается в рыночный ордер; итоговая цена может отличаться от стопа."
        ], points: ["Market: важна текущая доступность, цена может измениться.", "Limit: есть ограничение цены, нет обещания исполнения.", "Stop: это условие активации защиты, а не гарантированная цена выхода."] },
        { title: "Buy и Sell в этом приложении", paragraphs: [
          "Buy открывает long: результат положительный при росте цены после входа. Sell открывает short: результат положительный при снижении цены. Здесь Sell не закрывает существующий Buy — для выхода есть отдельная кнопка «Закрыть» в журнале.",
          "Подсказки «Стоп Buy» и «Стоп Sell» показывают уровни защиты, а не две предложенные цены входа. Стоп short выше входа, потому что рост цены создаёт убыток для короткой позиции."
        ] },
        { title: "Что именно можно проверить", paragraphs: [
          "В тренажёре реализованы вход по текущей серверной цене, ручное закрытие и защитный стоп. Лимитных ордеров и биржевого стакана заявок здесь нет. Это описание разных типов ордеров помогает понимать термины; наличие термина в уроке не означает наличие соответствующей кнопки.",
          "Перед отправкой сверяйте сторону, количество и уровень стопа. Если цена изменилась больше допустимого отклонения, сервер попросит повторить действие. Не пытайтесь исправить такую ошибку увеличением количества: сначала проверьте новую цену и риск."
        ] }
      ],
      example: "Условный short открыт по $100 в количестве 2. Защитный стоп расположен на $103: планируемый убыток $6. Ручной выход по $96 дал бы результат (100 − 96) × 2 = +$8. Нажатие Buy вместо «Закрыть» создаст отдельную позицию, а не завершит этот short.",
      exercise: ["На паузе определите, с какой стороны цены должны стоять стопы Buy и Sell.", "Откройте небольшую учебную позицию с корректным стопом.", "Найдите её в журнале и закройте через кнопку в строке. Проверьте сторону и цену выхода."],
      question: "Цена $100. Для какой стороны подходит стоп $103 и почему это не обещание продать актив дороже?",
      answer: "Для Sell/short: рост выше входа означает убыток. $103 — защитный уровень выхода, а не выгодная цена будущей продажи.",
      sources: [{ title: "Investor.gov — Types of Orders", href: "https://www.investor.gov/introduction-investing/investing-basics/how-stock-markets-work/types-orders" }]
    },
    en: {
      goal: "Distinguish an execution instruction, a price limit and a protective trigger.",
      sections: [
        { title: "Market, limit and stop", paragraphs: [
          "Market orders use available market prices; the displayed price is not guaranteed. A limit allows buying at its price or lower, or selling at its price or higher, but may never fill. A stop becomes a market order when triggered; its execution price may differ from the stop level."
        ], points: ["Market: prioritises available execution, with price uncertainty.", "Limit: constrains price without promising a fill.", "Stop: activates protection without guaranteeing the final exit price."] },
        { title: "Buy and Sell in this application", paragraphs: [
          "Buy opens a long position, which gains from a price increase after entry. Sell opens a short, which gains from a decrease. Here, Sell does not close an existing Buy. Use the separate Close button in the trade journal to exit.",
          "The Buy stop and Sell stop hints are protective levels, not two proposed entry prices. A short's stop is above entry because rising prices cause a loss on a short position."
        ] },
        { title: "What the simulator implements", paragraphs: [
          "The simulator supports entry at the server's current price, manual closing and protective stops. It has no limit-order facility or exchange order book. The lesson explains terminology without implying that every order type is available here.",
          "Check side, quantity and stop before submitting. If the price moves beyond the allowed tolerance, the server asks you to retry. Check the new price and risk before retrying instead of responding by increasing quantity."
        ] }
      ],
      example: "Suppose a short opens at $100 for 2 units with a $103 stop: its planned loss is $6. A manual exit at $96 would realise (100 − 96) × 2 = +$8. Clicking Buy instead of Close opens another position rather than ending this short.",
      exercise: ["Pause the market and identify the correct sides for Buy and Sell stops.", "Open a small practice position with a valid stop.", "Find it in the journal and use its Close button. Check the side and exit price."],
      question: "At a price of $100, which side can use a $103 stop, and why is it not a promise to sell higher?",
      answer: "Sell/short: a rise above entry causes a loss. $103 is a protective exit level rather than an attractive future selling price.",
      sources: [{ title: "Investor.gov — Types of Orders", href: "https://www.investor.gov/introduction-investing/investing-basics/how-stock-markets-work/types-orders" }]
    }
  },
  trend: {
    ru: {
      goal: "Описывать видимую структуру цены и отделять наблюдение от прогноза.",
      sections: [
        { title: "Как читать свечу", paragraphs: [
          "Open — цена открытия интервала, close — последняя цена, high и low — его наблюдавшиеся крайние значения. Тело показывает расстояние между открытием и закрытием, фитиль — оставшийся диапазон. Цвет описывает уже прошедшее движение и не обещает следующий шаг.",
          "На коротком интервале свеча отражает меньше наблюдений. В этом симуляторе секундная свеча показывает движение от предыдущей границы до текущего тика. Если цена не изменилась, тело остаётся тонким — это doji, а не сигнал отсутствия данных."
        ] },
        { title: "Тренд, коррекция и диапазон", paragraphs: [
          "Последовательность более высоких локальных максимумов и минимумов можно описать как восходящую структуру. Более низкие экстремумы — как нисходящую. Колебания между близкими границами без устойчивого продвижения похожи на диапазон. Выбор локальных точек и интервала влияет на описание.",
          "Коррекция — движение против выделенного направления; её легко назвать так задним числом. В момент наблюдения неизвестно, будет ли это небольшой откат или смена структуры. Поэтому фраза «цена обязана вернуться» не заменяет план ограничения убытка."
        ] },
        { title: "Пробой без обещаний", paragraphs: [
          "Выход за прежний максимум или минимум сам по себе не доказывает продолжение. Цена может вернуться внутрь диапазона. Сначала опишите, что произошло, затем отдельно сформулируйте гипотезу и условие её отмены.",
          "Сценарии приложения задают вероятности, а не готовый сюжет. Даже «Растущий рынок» может падать; «Ложный пробой» не обязан произойти на определённой свече. Объём здесь синтетический: он показывает механику отображения и не подтверждает реальный спрос или предложение."
        ] }
      ],
      example: "Условные локальные максимумы 100 → 104 → 107 и минимумы 96 → 99 → 102 описывают рост. Следующий минимум 97 нарушает эту последовательность. Это наблюдение об уже прошедшем участке, а не гарантия дальнейшего падения.",
      exercise: ["Наблюдайте несколько свечей по 15 секунд и запишите два последних локальных максимума и минимума.", "Сформулируйте описание без слов «точно», «обязательно» и «всегда».", "Перейдите на 1 или 5 секунд и сравните детализацию. Объясните, почему больше свечей не означает больше уверенности в прогнозе."],
      question: "Достаточно ли одной большой зелёной свечи, чтобы доказать восходящий тренд?",
      answer: "Нет. Она показывает рост внутри одного интервала. Для описания структуры нужен контекст нескольких участков, а будущая цена всё равно остаётся неизвестной."
    },
    en: {
      goal: "Describe visible price structure while separating observation from prediction.",
      sections: [
        { title: "Read a candle", paragraphs: [
          "Open is the price at the interval boundary, close the latest price, and high and low the observed extremes. The body spans open to close; the wick shows the remaining range. Colour describes a completed move rather than predicting the next one.",
          "Short intervals contain fewer observations. A one-second candle here represents movement from the previous boundary to the current tick. If price is unchanged, its body remains thin: a doji is not the same as missing data."
        ] },
        { title: "Trend, pullback and range", paragraphs: [
          "A sequence of higher local highs and lows can be described as upward structure. Lower extremes suggest downward structure. Fluctuations between similar boundaries without sustained progress resemble a range. Your choice of local points and interval affects this description.",
          "A pullback moves against the direction you identified, but naming one is easier in hindsight. At the time, you do not know whether it will be temporary or become a change of structure. Assuming that price must return is not a loss-control plan."
        ] },
        { title: "Breakouts are uncertain", paragraphs: [
          "Moving beyond an earlier high or low does not establish continuation. Price may return inside the range. Describe the observation first, then state a separate hypothesis and its invalidation condition.",
          "Application scenarios define probabilities rather than scripts. The Rising market may fall, and a False breakout is not scheduled for a particular candle. Volume is synthetic: it demonstrates chart mechanics rather than proving actual demand or supply."
        ] }
      ],
      example: "Hypothetical local highs of 100 → 104 → 107 and lows of 96 → 99 → 102 describe growth. A subsequent low of 97 breaks that sequence. This describes the observed section without guaranteeing a further decline.",
      exercise: ["Watch several 15-second candles and record the last two local highs and lows.", "Describe the structure without using certain, must or always.", "Switch to 1 or 5 seconds and compare the detail. Explain why more candles do not make a forecast more certain."],
      question: "Does one large green candle establish an upward trend?",
      answer: "No. It shows a rise within one interval. Describing structure requires broader context, and future prices remain unknown."
    }
  },
  discipline: {
    ru: {
      goal: "Составить короткий план сделки и оценить качество решения отдельно от прибыли.",
      sections: [
        { title: "План до нажатия кнопки", paragraphs: [
          "Запишите основание входа, сторону, количество, условие выхода и максимальный запланированный убыток. Добавьте условие, при котором вы пропустите сделку. Отказ от входа тоже может быть результатом дисциплинированного решения.",
          "План должен позволять проверить действие. «Кажется, скоро вырастет» нельзя оценить так же ясно, как «вхожу небольшим количеством после наблюдения структуры, выхожу при нарушении выбранного уровня». Это учебная формулировка процесса, а не торговая стратегия."
        ], points: ["Есть наблюдаемое основание и условие отмены идеи.", "Количество и риск посчитаны до входа.", "Понятно, как закрыть позицию, и что будет при срабатывании стопа."] },
        { title: "Результат не равен качеству решения", paragraphs: [
          "Случайный рынок может вознаградить импульсивную сделку и дать убыток по заранее составленному плану. Один положительный результат не доказывает навык, а один отрицательный не опровергает качество процесса. Оценивайте соблюдение правил отдельно от P&L.",
          "После убытка желание немедленно отыграться может привести к частым входам или увеличению размера позиции. Сделайте паузу и перечитайте план. Наставник отмечает несколько быстрых входов как повод остановиться и проверить причины, а не как диагноз поведения."
        ] },
        { title: "Разбор по журналу", paragraphs: [
          "Сравните запланированный вход, стоп и количество с фактической записью. После закрытия проверьте цену выхода и результат. Ответьте: что было известно в момент решения, какое правило соблюдено и что вы измените в следующем упражнении?",
          "Журнал показывает по 10 сделок на странице, а баланс и сделки сохраняются в общей демо-базе. Личные заметки и фидбек наставника пока не сохраняются после перезагрузки. Если нужен собственный разбор, отдельно запишите номер упражнения и выводы без административных ключей."
        ] }
      ],
      example: "Две условные сделки дали +$20 и −$10. В первой количество было увеличено без расчёта, во второй план соблюдён. Итог +$10 не делает первое решение дисциплинированным. Полезный вывод: сохранить процедуру второй сделки и устранить импульсивное изменение размера из первой.",
      exercise: ["До входа запишите план из пяти пунктов: причина, сторона, количество, стоп, запланированный убыток.", "Выполните одну небольшую учебную сделку, затем закройте её вручную или дождитесь стопа.", "Найдите запись в журнале и оцените соблюдение каждого пункта, отдельно указав P&L. Не увеличивайте размер только для исправления предыдущего результата."],
      question: "Прибыльная сделка без плана всегда лучше убыточной сделки с соблюдённым планом?",
      answer: "Нет. Прибыль — результат конкретного случайного движения. Качество учебного решения оценивают по известной заранее информации, расчёту риска и соблюдению правил."
    },
    en: {
      goal: "Write a short trade plan and assess decision quality separately from profit.",
      sections: [
        { title: "Plan before clicking", paragraphs: [
          "Record your entry reason, side, quantity, exit condition and maximum planned loss. Add a condition for skipping the trade. Choosing not to enter can also be a disciplined decision.",
          "Make the plan testable. It feels likely to rise is harder to review than a specific observation, a small planned quantity and an invalidation level. This is an exercise in process, not a proposed trading strategy."
        ], points: ["An observable reason and an invalidation condition exist.", "Quantity and risk are calculated before entry.", "You know how to close the position and what a stop means."] },
        { title: "Outcome is not decision quality", paragraphs: [
          "A random market may reward an impulsive entry and produce a loss on a planned trade. One gain does not prove skill, and one loss does not disprove a sound process. Assess rule compliance separately from P&L.",
          "The urge to recover a loss immediately may lead to repeated entries or larger exposure. Pause and reread your plan. The mentor flags rapid entries as a reason to review your decisions rather than as a diagnosis of behaviour."
        ] },
        { title: "Review the journal", paragraphs: [
          "Compare planned entry, stop and quantity with the saved trade. After closing, check the exit and result. Ask what you knew at decision time, which rule you followed, and what you will change in the next exercise.",
          "The journal shows 10 trades per page; trades and balance are saved in the shared demo database. Personal notes and mentor feedback do not yet survive a reload. Record your exercise and conclusions separately if needed, without including administrator keys."
        ] }
      ],
      example: "Two hypothetical trades return +$20 and −$10. The first used an unplanned quantity increase; the second followed the plan. A net +$10 does not make the first decision disciplined. Preserve the second process and address the impulsive size change in the first.",
      exercise: ["Write five points before entering: reason, side, quantity, stop and planned loss.", "Complete one small practice trade, closing manually or waiting for the stop.", "Find it in the journal and assess each point separately from P&L. Avoid increasing size simply to undo the previous result."],
      question: "Is a profitable unplanned trade always better than a losing trade that followed its plan?",
      answer: "No. Profit is the outcome of one uncertain movement. Assess the practice decision using the information available at the time, its risk calculation and adherence to rules."
    }
  }
};
