import { deliveryTask } from "./construction.js";

export const courseModules = [
  { title: "Высадка", topic: "Вывод и переменные", lessons: 2 },
  { title: "Энергия", topic: "Ввод и числа", lessons: 3 },
  { title: "Ворота", topic: "Условия", lessons: 3 },
  { title: "Стена", topic: "Цикл for", lessons: 3 },
  { title: "Туннель", topic: "Цикл while", lessons: 3 },
  { title: "Радиорубка", topic: "Строки", lessons: 3 },
  { title: "Склад", topic: "Списки", lessons: 4 },
  { title: "Мастерская ботов", topic: "Функции", lessons: 4 },
  { title: "Таблички и сундуки", topic: "Словари и кортежи", lessons: 3 },
  { title: "Единая база", topic: "Файлы, ошибки, модули, проект", lessons: 4, vsCode: true },
];

export const lessonSteps = [
  {
    id: "hello",
    label: "Приветствие",
    title: "Первая команда",
    instructions: [
      'Робби только приземлился и ждёт указаний. Команда <code>print()</code> выводит текст. Когда программа доходит до неё, Робби произносит написанное в кавычках.',
      'Нажми «Запустить» над картой. Потом замени текст в кавычках своим приветствием и запусти снова.',
    ],
    hint: 'У текста нужны две одинаковые кавычки. Напиши <code>print("Привет!")</code> и нажми «Запустить».',
    starter: 'print("Привет, я Робби!")',
  },
  {
    id: "variables",
    label: "Переменные",
    title: "Имя и скорость Робби",
    instructions: [
      'Переменная хранит значение под именем. Строка <code>name = "Робби"</code> кладёт текст в слот <code>name</code>. Строка <code>speed = 5</code> кладёт число в слот <code>speed</code>.',
      'Серые ячейки показывают имена из редактора. Нажимай «Один шаг» и наблюдай, как ячейки заполняются, подсвечиваются при чтении и меняются при новом присваивании.',
    ],
    hint: 'Щёлкни по ячейке, чтобы найти её в коде. Попробуй добавить <code>speed = speed + 1</code> в конец программы. Python прочитает прежнее число, прибавит 1 и запишет результат в ту же ячейку.',
    starter: 'name = "Робби"\nspeed = 5\nprint("Меня зовут", name)\nprint("Моя скорость:", speed)\nname = "Ровер"\nprint("Теперь меня зовут", name)',
  },
  {
    id: "debug",
    label: "Ошибки",
    title: "Почини сообщение",
    instructions: [
      'Запусти программу и прочитай сообщение Робби. Та же подсказка появится под кодом, а строка с ошибкой подсветится красным.',
      'В исправленной программе Робби дважды выведет своё имя. Проверь кавычки, скобки и точное написание команд и переменных.',
    ],
    hint: 'Начни с первой строки. Строка, открытая двойной кавычкой, должна закончиться двойной. Python различает <code>Print</code> и <code>print</code>, а имена <code>name</code> и <code>nmae</code> обозначают разные переменные.',
    starter: 'name = "Робби\'\nPrint("Привет", name\nprint(nmae)',
  },
  {
    id: "passport",
    label: "Миссия",
    title: "Составь визитку робота",
    instructions: [
      'Придумай робота и запиши его имя в <code>name</code>, цвет в <code>color</code>, а скорость в <code>speed</code>. Для скорости возьми целое число больше нуля.',
      'Выведи каждую переменную своей командой <code>print()</code>. Можешь добавить подписи к значениям. «Проверить код» засчитает миссию, если программа выполнит все три условия.',
    ],
    hint: 'Сделай три присваивания. Затем выведи значения, например командой <code>print("Цвет", color)</code>. Если взять <code>color</code> в кавычки, Робби прочитает само слово.',
    starter: '# Создай три переменные, а затем выведи их.\n',
  },
  {
    id: "delivery",
    label: "Стройка",
    title: "Перенеси кирпичи между складами",
    instructions: [
      `На складе A ${deliveryTask.stock} кирпичей. Перенеси ${deliveryTask.goal} на склад B, чтобы построить радиопост. За один раз можно перенести до ${deliveryTask.capacity} кирпичей.`,
      'Нажимай «Один шаг». <code>materials_a = materials_a - load</code> списывает кирпичи. <code>materials_b = materials_b + load</code> зачисляет их. У каждого склада своё число в инвентаре.',
    ],
    hint: 'Убери две последние строки и предскажи, сколько кирпичей будет на каждом складе. Затем допиши перенос и проверь.',
    starter: [
      `materials_a = ${deliveryTask.stock}`,
      "materials_b = 0",
      `load = ${deliveryTask.capacity}`,
      "",
      "materials_a = materials_a - load",
      "materials_b = materials_b + load",
      "",
      "materials_a = materials_a - load",
      "materials_b = materials_b + load",
      "",
      "materials_a = materials_a - load",
      "materials_b = materials_b + load",
    ].join("\n"),
  },
  {
    id: "storage",
    label: "Хранилища",
    title: "Стеллаж и кассетница",
    instructions: [
      'Нажми «Один шаг». В инвентаре появится список <code>materials</code>. Нажми на его ячейку, чтобы открыть стеллаж с элементами списка.',
      'Затем заполни ячейку <code>counts</code> массивом целых чисел. Открой её, чтобы увидеть кассетницу. Следи за тем, какой элемент добавляет <code>append()</code>.',
    ],
    hint: 'Индекс первой ячейки стеллажа равен 0. Например, <code>materials[0]</code> — первый элемент списка.',
    starter: 'materials = ["кирпич", 4, "плата"]\nmaterials.append("винт")\n\nfrom array import array\ncounts = array("i", [4, 2, 6])\ncounts.append(8)',
  },
  {
    id: "quiz",
    label: "Проверка",
    title: "Проверь себя",
    instructions: [
      'Предскажи результат каждой команды и выбери допустимое имя переменной. Урок засчитывается, когда визитка работает и все три ответа верны.',
    ],
  },
];

export const quiz = [
  {
    prompt: 'Что выведет <code>print("2 + 3")</code>?',
    options: ['2 + 3', '5', '"5"'],
    answer: 0,
    explanation: "Кавычки превращают запись в текст. Робби произнесёт 2 + 3.",
  },
  {
    prompt: 'Что выведет <code>print(2 + 3)</code>?',
    options: ['2 + 3', '5', '"2 + 3"'],
    answer: 1,
    explanation: "Без кавычек Python сначала складывает числа и выводит 5.",
  },
  {
    prompt: "Какое имя переменной Python примет?",
    options: ['2speed', 'my speed', 'my_speed'],
    answer: 2,
    explanation: "Имя my_speed допустимо. Имя не может начинаться с цифры или содержать пробел.",
  },
];
