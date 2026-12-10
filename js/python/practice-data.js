const code = (...lines) => lines.join("\n");

export const practiceLessons = [
  {
    id: "warehouse", title: "Склад и журнал", group: "practice",
    caption: "Коробка stock показывает, как запас меняется по ходу программы.",
    description: 'На складе запас меняется после каждой операции. Сначала меняй <code>stock</code>, потом печатай новое значение. Когда операций много, храни их в списке и обрабатывай по очереди циклом.',
    example: code("stock = 12", "for batch in [2, 3]:", "    stock = stock - batch", '    print(f"Остаток: {stock}")'),
    exercises: [
      {
        id: "issue", title: "Выдать детали", watch: "stock",
        tools: ["=", "-", "print()", 'f"…"'],
        task: 'На складе 18 деталей. Запиши запас в <code>stock</code>, выдай 6 деталей и напечатай остаток.',
        output: ["Остаток: 12"], values: { stock: 12 },
        require: [["Sub", "Вычти выданные детали из запаса."]],
        hint: 'После <code>stock = 18</code> сохрани результат вычитания обратно в <code>stock</code>.',
      },
      {
        id: "record", title: "Записать возврат", continues: "issue", watch: "stock",
        tools: ["список", ".append()", "+", "len()"],
        task: 'Продолжи свой код. Создай список операций <code>log</code> с первой записью <code>-6</code>. Верни 2 детали в запас, добавь запись <code>2</code> в список и выведи новый остаток и число операций.',
        output: ["Остаток: 12", "После возврата: 14", "Операций: 2"], values: { stock: 14, log: [-6, 2] },
        require: [["method:append", "Добавь возврат в список методом .append()."]],
        hint: 'Прибавь 2 к текущему <code>stock</code>. Длину журнала вернёт <code>len(log)</code>.',
      },
      {
        id: "batch", title: "Выдать по списку", watch: "stock",
        tools: ["список", "for", "-", 'f"…"'],
        task: 'Начни с 14 деталей в <code>stock</code>. Выдай партии из списка <code>[3, 5, 2]</code>. После каждой партии напечатай новый остаток.',
        output: ["Остаток: 11", "Остаток: 6", "Остаток: 4"], values: { stock: 4 },
        require: [["For", "Перебери партии из списка циклом for."]],
        hint: 'Внутри цикла сначала обнови <code>stock</code>, затем напечатай его.',
      },
      {
        id: "own-stock-log", independent: true, watch: "stock",
        task: 'На складе 20 деталей. Выдай партии <code>[2, 4, 3]</code>. После каждой выдачи покажи остаток, а в конце напечатай, сколько деталей выдали всего.',
        output: ["Остаток: 18", "Остаток: 14", "Остаток: 11", "Всего выдали: 9"], values: { stock: 11 },
        require: [["For", "Перебери список партий циклом for."]],
      },
    ],
  },
  {
    id: "deliveries", title: "Рейсы Робби", group: "practice", robot: true,
    description: 'За один рейс Робби делает шаг и переносит партию. За каждым шагом следуют два изменения: на складе деталей меньше, в доставке больше. В условии <code>and</code> требует, чтобы обе проверки были истинны.',
    indentGuide: 'Выровняй шаг, обновление счётчиков и запись в журнале внутри цикла. Итог напечатай на уровне строки с <code>for</code> или <code>while</code>.',
    example: code("stock = 8", "delivered = 0", "for trip in range(2):", "    step()", "    stock = stock - 3", "    delivered = delivered + 3", '    print(f"Остаток: {stock}, доставлено: {delivered}")'),
    exercises: [
      {
        id: "three-trips", title: "Три рейса",
        tools: ["for", "range()", "step()", 'f"…"'],
        task: 'Робби делает три рейса. Начальный запас — 10 деталей. За каждый шаг переноси 2 детали. После каждого рейса выводи остаток и число доставленных деталей.',
        scenarios: [{ label: "Три рейса", wall: 5, moves: [1, 2, 3], output: ["Остаток: 8, доставлено: 2", "Остаток: 6, доставлено: 4", "Остаток: 4, доставлено: 6"] }],
        require: [["For", "Повтори рейсы циклом for."]],
        hint: 'Перед циклом создай запас и счётчик доставки. После шага вычти 2 из запаса и прибавь 2 к счётчику.',
      },
      {
        id: "trip-summary", title: "Итог после цикла", continues: "three-trips",
        tools: ["for", "print()", 'f"…"'],
        task: 'Продолжи свой код. После всех рейсов допиши одну строку с итогом доставки.',
        scenarios: [{ label: "Три рейса", wall: 5, moves: [1, 2, 3], output: ["Остаток: 8, доставлено: 2", "Остаток: 6, доставлено: 4", "Остаток: 4, доставлено: 6", "Итог: 6"] }],
        hint: 'Выровняй итоговую команду <code>print()</code> с началом строки <code>for</code>.',
      },
      {
        id: "stop-early", title: "Запас или стена",
        tools: ["while", "and", "path_clear()", "step()"],
        example: code("stock = 9", "while path_clear() and stock >= 3:", "    step()", "    stock = stock - 3", "print(stock)"),
        task: 'У Робби запас 6 деталей. За рейс он переносит 2. Продолжай, пока путь свободен и в запасе хватает деталей на рейс. В конце напечатай доставленное количество.',
        scenarios: [
          { label: "Хватило запаса", wall: 5, moves: [1, 2, 3], output: ["Доставлено: 6"] },
          { label: "Впереди стена", wall: 2, moves: [1], output: ["Доставлено: 2"] },
        ],
        require: [["While", "Используй цикл while."], ["And", "Объедини проверку пути и запаса через and."]],
        hint: 'Условие цикла можно записать как <code>path_clear() and stock &gt;= 2</code>.',
      },
      {
        id: "own-cargo", independent: true,
        task: 'У Робби 8 деталей, партия на один рейс — 3 детали. Каждый рейс — один шаг. Он доставляет партии, пока путь свободен и хватает запаса. В конце выведи остаток и число доставленных деталей.',
        scenarios: [
          { label: "Запас заканчивается первым", wall: 5, moves: [1, 2], output: ["Остаток: 2", "Доставлено: 6"] },
          { label: "Стена после первого рейса", wall: 2, moves: [1], output: ["Остаток: 5", "Доставлено: 3"] },
        ],
      },
    ],
  },
];

export const functionLessons = [
  {
    id: "functions", title: "Выносим повтор в функцию", group: "functions",
    description: 'Если один и тот же блок команд нужен в нескольких местах, дай ему имя через <code>def</code>. Строки с отступом образуют тело функции. Вызов по имени со скобками выполняет весь блок. Само определение лишь даёт блоку имя.',
    indentGuide: 'Команды внутри функции стоят правее <code>def</code>. Вызовы ниже начинаются на уровне <code>def</code>.',
    example: code('print("Учебный пример")', 'print("-----")', 'print("Учебный пример")', 'print("-----")'),
    exercises: [
      {
        id: "repeat", title: "Сначала повтор",
        tools: ["print()"],
        task: 'Напечатай два одинаковых блока. В каждом сначала строка «Пункт выдачи», затем строка из трёх дефисов. Напиши четыре команды.',
        output: ["Пункт выдачи", "---", "Пункт выдачи", "---"],
        hint: 'Вторая пара команд повторяет первую.',
      },
      {
        id: "refactor", title: "Тот же вывод с def", continues: "repeat",
        tools: ["def", "show_stop()"],
        example: code("def show_title():", '    print("Учебный пример")', '    print("-----")', "", "show_title()", "show_title()"),
        task: 'Переделай свой код из прошлого задания. Вынеси две повторяющиеся команды в функцию <code>show_stop()</code> и вызови её дважды. Сравни вывод с прошлым запуском.',
        output: ["Пункт выдачи", "---", "Пункт выдачи", "---"],
        require: [["def:show_stop", "Определи функцию show_stop через def."], ["call:show_stop", "Вызови show_stop ниже определения."]],
        hint: 'Оставь две команды с отступом внутри <code>def show_stop():</code>. Повторяющийся код замени двумя вызовами.',
      },
      {
        id: "own-mark", independent: true,
        task: 'Определи функцию <code>mark()</code>, которая печатает две строки, «Рейс» и «Готов». Её нужно вызвать трижды.',
        output: ["Рейс", "Готов", "Рейс", "Готов", "Рейс", "Готов"],
        require: [["def:mark", "Задай блок команд через def mark."], ["call:mark", "Вызови mark()."]],
      },
    ],
  },
  {
    id: "parameters", title: "Передаём параметры", group: "functions", robot: true,
    description: 'Параметр — имя внутри скобок в определении функции. Вызов передаёт туда значение. Один и тот же блок может сработать для двух шагов, четырёх шагов или нуля.',
    indentGuide: 'Строка цикла внутри функции сдвинута правее <code>def</code>. Команда внутри этого цикла ещё на один уровень правее.',
    example: code("def repeat(text, times):", "    for number in range(times):", "        print(text)", "", 'repeat("Пример", 2)'),
    exercises: [
      {
        id: "move", title: "Одна функция на разные шаги",
        tools: ["def", "for", "range()", "step()"],
        task: 'Напиши <code>move(steps)</code>. Она делает столько шагов, сколько передано в <code>steps</code>. Вызови её сначала с 2, потом с 1.',
        scenarios: [{ label: "Маршрут", wall: 5, moves: [1, 2, 3] }],
        require: [["def:move", "Определи функцию move."], ["call:move", "Вызови move с нужным количеством шагов."], ["For", "Повтори step() циклом for."]],
        hint: 'В теле функции передай <code>steps</code> в <code>range()</code>. Вызовы с числами напиши после определения.',
      },
      {
        id: "zero", title: "Проверка с нулём", continues: "move",
        tools: ["move()", "print()"],
        task: 'Попробуй <code>move(0)</code>. Затем вызови <code>move(4)</code> и напечатай «На месте».',
        scenarios: [{ label: "До клетки 4", wall: 5, moves: [1, 2, 3, 4], output: ["На месте"] }],
        require: [["def:move", "Сохрани функцию move."], ["call:move", "Проверь функцию вызовами с разными числами."]],
        hint: 'При нуле тело цикла не выполняется. Дальше тот же код функции должен отработать четыре раза.',
      },
      {
        id: "own-move", independent: true,
        task: 'Напиши <code>move(steps)</code> и проведи Робби в два этапа. Сначала один шаг, потом два. После каждого этапа напечатай сообщение из ожидаемого результата.',
        scenarios: [{ label: "Два этапа", wall: 5, moves: [1, 2, 3], output: ["Первый этап", "Финиш"] }],
        require: [["def:move", "Объедини шаги в move(steps)."], ["call:move", "Вызови функцию на каждом этапе."]],
      },
    ],
  },
  {
    id: "return", title: "Возвращаем результат", group: "functions",
    description: '<code>return</code> отдаёт значение туда, где вызвали функцию, и завершает её работу. Сохрани значение в переменную, используй в вычислении или передай в <code>print()</code>.',
    indentGuide: 'Строка <code>return</code> входит в функцию. Команды для проверки результата пиши ниже определения, на уровне <code>def</code>.',
    example: code("def double(number):", "    return number * 2", "", "answer = double(4)", "print(answer)"),
    exercises: [
      {
        id: "remaining", title: "Остаток как значение",
        tools: ["def", "return", "-", "print()"],
        task: 'Напиши <code>remaining(stock, used)</code>, которая возвращает остаток. Выведи результат вызова <code>remaining(17, 5)</code>. Проверка вызовет функцию и с другими числами.',
        output: ["12"],
        calls: [{ name: "remaining", args: [10, 4], result: 6 }, { name: "remaining", args: [5, 5], result: 0 }],
        hint: 'Внутри функции напиши <code>return stock - used</code>. Снаружи передай вызов в <code>print()</code>.',
      },
      {
        id: "remaining-report", title: "Используй ответ дальше", continues: "remaining",
        tools: ["return", "remaining()", 'f"…"'],
        task: 'Сохрани результат <code>remaining(21, 8)</code> в переменную и напечатай отчёт из ожидаемого результата.',
        output: ["Осталось: 13"],
        calls: [{ name: "remaining", args: [15, 8], result: 7 }, { name: "remaining", args: [9, 0], result: 9 }],
        hint: 'Перед выводом запиши результат вызова в переменную. Имя переменной подставь в f-строку.',
      },
      {
        id: "own-total", independent: true,
        task: 'Напиши <code>total(parts)</code>, которая в цикле складывает числа из списка и возвращает сумму. Выведи результат для <code>[3, 5, 2]</code>. Проверь, что пустой список даёт 0.',
        output: ["10"],
        require: [["For", "Перебери числа в функции циклом for."]],
        calls: [{ name: "total", args: [[6, 1, 3, 2]], result: 12 }, { name: "total", args: [[]], result: 0 }],
      },
    ],
  },
];

export const controlLessons = [
  {
    id: "check-workshop", title: "Контроль · Пункт выдачи", group: "control",
    description: 'Собери одну программу из обработки строки, цикла, условия и функции. После зачёта скачай файл <code>.py</code> для показа учителю.',
    exercises: [{
      id: "dispatch", independent: true,
      task: 'Напиши <code>report(name, stock, batches)</code>. Очисти название от пробелов по краям и сделай его заглавным. Перебери партии. Если запаса хватает, выдай партию, уменьши запас и напечатай строку журнала. Если запаса мало, пропусти партию и напечатай сообщение. В конце верни остаток. Проверь <code>report("  пост  ", 10, [3, 4, 5])</code> и выведи итог.',
      output: ["ПОСТ", "Выдали: 3. Остаток: 7", "Выдали: 4. Остаток: 3", "Пропуск: 5", "Итог: 3"],
      require: [["For", "Перебери партии циклом for."], ["If", "Проверь запас перед выдачей каждой партии."]],
      calls: [
        { name: "report", args: ["  сКлаД  ", 6, [6, 2]], result: 0, output: ["СКЛАД", "Выдали: 6. Остаток: 0", "Пропуск: 2"] },
        { name: "report", args: ["  депо  ", 4, []], result: 4, output: ["ДЕПО"] },
      ],
    }],
  },
  {
    id: "check-robbie", title: "Контроль · Доставка", group: "control", robot: true,
    description: 'Одна программа должна сработать на трёх дорожках. После зачёта скачай файл <code>.py</code>. Его можно показать учителю в песочнице на дорожке Робби.',
    exercises: [{
      id: "delivery", independent: true,
      task: 'Напиши <code>deliver(limit)</code>. За каждый шаг Робби делает один рейс. Он останавливается у стены или когда достигнет указанного числа рейсов. Функция возвращает число выполненных рейсов. Вызови её с числом 3. Напечатай число рейсов и число доставленных деталей, если за рейс перевозят 2 детали.',
      scenarios: [
        { label: "Дальняя стена", wall: 5, moves: [1, 2, 3], output: ["Рейсов: 3", "Доставлено: 6"] },
        { label: "Ранняя стена", wall: 2, moves: [1], output: ["Рейсов: 1", "Доставлено: 2"] },
        { label: "Стена сразу", wall: 1, moves: [], output: ["Рейсов: 0", "Доставлено: 0"] },
      ],
      require: [["def:deliver", "Определи функцию deliver."], ["call:deliver", "Вызови deliver(3)."], ["Return", "Верни число выполненных рейсов через return."]],
    }],
  },
];

export const sandboxLesson = {
  id: "sandbox", title: "Песочница Python", sandbox: true,
  description: 'Открой свой файл или напиши программу. Запусти её и покажи вывод учителю. Для команд <code>step()</code> и <code>path_clear()</code> выбери дорожку Робби.',
  exercises: [{
    id: "free",
    task: 'Выбери среду выполнения, открой файл <code>.py</code> или набери код в редакторе.',
    scenarios: [
      { label: "Консоль Python" },
      { label: "Робби · дальняя стена", wall: 5 },
      { label: "Робби · ранняя стена", wall: 2 },
      { label: "Робби · стена сразу", wall: 1 },
    ],
  }],
};
