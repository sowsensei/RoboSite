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
        example: code("stock = 15", "stock = stock - 4", 'print(f"Остаток: {stock}")'),
        task: 'На складе 18 деталей. Запиши запас в <code>stock</code>, выдай 6 деталей и напечатай остаток.',
        output: ["Остаток: 12"], values: { stock: 12 },
        require: [["Sub", "Вычти выданные детали из запаса."]],
        hint: 'После <code>stock = 18</code> сохрани результат вычитания обратно в <code>stock</code>.',
      },
      {
        id: "record", title: "Записать возврат", continues: "issue", watch: "stock",
        tools: ["список", ".append()", "+", "len()"],
        example: code("stock = 11", "log = [-4]", "stock = stock + 3", "log.append(3)", 'print(f"Теперь: {stock}")', 'print(f"Записей: {len(log)}")'),
        task: 'Продолжи свой код. Создай список операций <code>log</code> с первой записью <code>-6</code>. Прибавь 2 к <code>stock</code>. Добавь запись <code>2</code> в список методом <code>.append()</code>. Выведи новый остаток и число операций.',
        output: ["Остаток: 12", "После возврата: 14", "Операций: 2"], values: { stock: 14, log: [-6, 2] },
        require: [["method:append", "Добавь возврат в список методом .append()."]],
        hint: 'Прибавь 2 к текущему <code>stock</code>. Длину журнала вернёт <code>len(log)</code>.',
      },
      {
        id: "batch", title: "Выдать по списку", watch: "stock",
        tools: ["список", "for", "-", 'f"…"'],
        task: 'Начни с 14 деталей в <code>stock</code>. В цикле <code>for</code> выдай партии из списка <code>[3, 5, 2]</code>. После каждой партии напечатай новый остаток.',
        output: ["Остаток: 11", "Остаток: 6", "Остаток: 4"], values: { stock: 4 },
        require: [["For", "Перебери партии из списка циклом for."]],
        hint: 'Внутри цикла сначала обнови <code>stock</code>, затем напечатай его.',
      },
      {
        id: "own-stock-log", independent: true, watch: "stock",
        example: code("stock = 12", "used = 0", "for batch in [2, 3]:", "    stock = stock - batch", "    used = used + batch", "    print(stock)", "print(used)"),
        hint: 'Начни счётчик выданных деталей с нуля. Внутри цикла прибавляй каждую партию к счётчику. После цикла выведи итог без отступа.',
        task: 'Запиши начальный запас в <code>stock</code> и обновляй его после каждой выдачи. На складе 20 деталей. В цикле <code>for</code> выдай партии <code>[2, 4, 3]</code>. После каждой выдачи покажи остаток, а в конце напечатай, сколько деталей выдали всего.',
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
        task: 'Повтори три рейса Робби в цикле <code>for</code>. Начальный запас — 10 деталей. За каждый шаг переноси 2 детали. После каждого рейса выводи остаток и число доставленных деталей.',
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
        task: 'Объедини два условия в цикле <code>while</code> с помощью <code>and</code>. У Робби запас 6 деталей. За рейс он переносит 2. Продолжай, пока путь свободен и в запасе хватает деталей на рейс. В конце напечатай доставленное количество.',
        scenarios: [
          { label: "Хватило запаса", wall: 5, moves: [1, 2, 3], output: ["Доставлено: 6"] },
          { label: "Впереди стена", wall: 2, moves: [1], output: ["Доставлено: 2"] },
        ],
        require: [["While", "Используй цикл while."], ["And", "Объедини проверку пути и запаса через and."]],
        hint: 'Условие цикла можно записать как <code>path_clear() and stock &gt;= 2</code>.',
      },
      {
        id: "own-cargo", independent: true,
        example: code("stock = 10", "while path_clear() and stock >= 4:", "    step()", "    stock = stock - 4", "print(stock)"),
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
        example: code("def greet():", '    print("Привет!")', "", "greet()", "greet()"),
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
        example: code("def walk(count):", "    for number in range(count):", "        step()", "", "walk(1)", "walk(1)"),
        tools: ["def", "for", "range()", "step()"],
        task: 'Напиши <code>move(steps)</code>. Внутри функции повтори <code>step()</code> в цикле <code>for</code> столько раз, сколько передано в <code>steps</code>. Вызови её сначала с 2, потом с 1.',
        scenarios: [{ label: "Маршрут", wall: 5, moves: [1, 2, 3] }],
        require: [["def:move", "Определи функцию move."], ["call:move", "Вызови move с нужным количеством шагов."], ["For", "Повтори step() циклом for."]],
        hint: 'В теле функции передай <code>steps</code> в <code>range()</code>. Вызовы с числами напиши после определения.',
      },
      {
        id: "zero", title: "Проверка с нулём", continues: "move",
        example: code("def walk(count):", "    for number in range(count):", "        step()", "", "walk(0)", "walk(2)", 'print("Готово")'),
        tools: ["move()", "print()"],
        task: 'Сохрани определение функции <code>move</code>. Замени оба старых вызова на <code>move(0)</code> и <code>move(4)</code>. Затем напечатай «На месте».',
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
    example: code("def area(width, height):", "    return width * height", "", "answer = area(4, 3)", "print(answer)"),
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
        example: code("def cost(count, price):", "    return count * price", "", "answer = cost(3, 5)", 'print(f"Цена: {answer}")'),
        task: 'Сохрани функцию <code>remaining</code>. Замени прежний вывод двумя командами. Запиши результат <code>remaining(21, 8)</code> в переменную и выведи отчёт. Проверка вызовет функцию и с другими числами.',
        output: ["Осталось: 13"],
        calls: [{ name: "remaining", args: [15, 8], result: 7 }, { name: "remaining", args: [9, 0], result: 9 }],
        hint: 'Перед выводом запиши результат вызова в переменную. Имя переменной подставь в f-строку.',
      },
      {
        id: "own-total", independent: true,
        example: code("def count_boxes(boxes):", "    count = 0", "    for box in boxes:", "        count = count + 1", "    return count", "", 'print(count_boxes(["А", "Б"]))'),
        hint: 'В примере считаем коробки и каждый раз прибавляем 1. Для суммы прибавляй само число из списка. Поставь <code>return</code> после цикла на уровне <code>for</code>. Тогда для пустого списка вернётся начальный ноль.',
        task: 'Напиши <code>total(parts)</code>, которая в цикле <code>for</code> складывает числа из списка и возвращает сумму. Выведи результат для <code>[3, 5, 2]</code>. Проверка сама вызовет функцию с другим списком и с пустым <code>[]</code>. Для пустого списка верни 0. Печатать этот ноль не нужно.',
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
    indentGuide: 'В примере считаем подходящие коробки. Ветки if и else стоят внутри цикла. Верни остаток после всех партий на уровне for, даже если список пуст.',
    example: code("def count_small(sizes):", "    count = 0", "    for size in sizes:", "        if size < 5:", "            count = count + 1", '            print(f"Берём: {size}")', "        else:", '            print(f"Велика: {size}")', "    return count", "", "result = count_small([2, 8])", 'print(f"Коробок: {result}")'),
    description: 'Собери одну программу из обработки строки, цикла, условия и функции. После зачёта скачай файл <code>.py</code> для показа учителю.',
    exercises: [{
      id: "dispatch", independent: true,
      task: 'Напиши <code>report(name, stock, batches)</code>. Внутри функции сначала выведи название без пробелов по краям заглавными буквами. Перебери партии в цикле <code>for batch in batches:</code>. Для каждой проверь <code>if stock &gt;= batch:</code>. Если запаса хватает, выдай партию, уменьши запас и напечатай строку журнала. Если запаса мало, пропусти партию и напечатай сообщение. После цикла верни остаток через <code>return</code>. Вне функции вызови <code>report("  пост  ", 10, [3, 4, 5])</code> и выведи итог. Проверка вызовет функцию с другими данными. Если партий нет, напечатай только название и верни весь запас.',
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
    indentGuide: 'Счётчик начинается с нуля до цикла. Увеличивай его внутри цикла. Строку return выровняй с while.',
    example: code("def pack(limit):", "    stock = 8", "    boxes = 0", "    while stock >= 2 and boxes < limit:", "        stock = stock - 2", "        boxes = boxes + 1", "    return boxes", "", "result = pack(3)", "print(result)"),
    description: 'Одна программа должна сработать на трёх дорожках. После зачёта скачай файл <code>.py</code>. Его можно показать учителю в песочнице на дорожке Робби.',
    exercises: [{
      id: "delivery", independent: true,
      hint: 'В примере коробки собирают, пока хватает деталей и лимит не достигнут. Для Робби вместо проверки запаса используй <code>path_clear()</code>. Сохрани результат одного вызова <code>deliver(3)</code> и используй его для обоих сообщений.',
      task: 'Напиши <code>deliver(limit)</code>. За каждый шаг Робби делает один рейс. Он останавливается у стены или когда достигнет указанного числа рейсов. Используй <code>return</code>, чтобы вернуть число выполненных рейсов. Если стена сразу перед Робби, верни 0. Вызови функцию один раз с числом 3. Напечатай число рейсов и число доставленных деталей, если за рейс перевозят 2 детали.',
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
