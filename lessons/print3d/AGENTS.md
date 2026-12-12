# Уроки SolidCraft

Перед работой прочитай [план развития](SOLIDCRAFT_PLAN.md) и [COURSE-NOTES.md](COURSE-NOTES.md), включая пример
«Коробки с крышкой». При добавлении или публикации урока проверь его запись
в разделе `solidcraft` файла `server/progress-catalog.json` от корня проекта.
Сохраняй ID существующих работ и наград. За раздел начисляется один токен.
Редактируй исходники в `server/solidcraft/`, HTML генерируется.
Для кнопок используй `tools/catalog.json` в этой папке исходников и маркеры
`[[tool:ключ]]` из COURSE-NOTES.md. Снимки оставляй для показа операций целиком.
Выполни `python scripts/build_solidcraft.py` (с `--export` при изменении CAD).
Не дублируй меню в HTML. Проверь изменения командой
`python -m unittest discover -s tests` из корня проекта.
