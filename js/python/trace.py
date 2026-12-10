import ast
import builtins
import contextlib
import io
import json
import reprlib
import sys
import traceback
from array import array
from itertools import zip_longest


FILENAME = "lesson.py"
MAX_STEPS = 300
MAX_OUTPUT = 4000


class LessonLimit(Exception):
    pass


class RobotBlocked(Exception):
    pass


class Output(io.StringIO):
    def write(self, text):
        if self.tell() + len(text) > MAX_OUTPUT:
            raise LessonLimit("Слишком много текста. Выведи меньше строк или сократи сообщение.")
        return super().write(text)


def slots(namespace):
    values = []
    for name, value in namespace.items():
        if name.startswith("__") or len(values) == 40:
            continue
        kind = type(value)
        if kind is str:
            display = repr(value[:70]) + ("…" if len(value) > 70 else "")
        elif kind in (int, float, bool, list, tuple, dict, type(None)):
            display = reprlib.repr(value)
        elif kind is array:
            display = f"array('{value.typecode}', {reprlib.repr(value[:6].tolist())})"
        else:
            continue
        slot = {"name": name, "type": str(value) if kind is bool else kind.__name__, "value": display}
        if kind in (list, array):
            slot["collection"] = {
                "id": str(id(value)),
                "size": len(value),
                "items": [reprlib.repr(value[index]) for index in range(min(len(value), 24))],
                "typecode": value.typecode if kind is array else None,
            }
        values.append(slot)
    return values


def passport_feedback(namespace, printed):
    for name, title in (("name", "имя"), ("color", "цвет"), ("speed", "скорость")):
        if name not in namespace:
            return f"Создай переменную {name} и запиши в неё {title}."
        value = namespace[name]
        if name == "speed":
            if type(value) is not int or value <= 0:
                return "Запиши в speed целое число больше нуля."
        elif type(value) is not str or not value.strip():
            return f"Запиши в {name} непустой текст в кавычках."
        if not any(names == {name} and str(value) in text for names, text in printed):
            return f"Выведи значение {name} отдельной командой print(), например print({name})."
    return None


def basics_feedback(mode, namespace, printed, output):
    lines = output.splitlines()
    if mode == "basics-strings":
        if lines != ["Привет, Python!"]:
            return "Выведи одну строку с точным текстом «Привет, Python!»."
    elif mode == "basics-variables":
        color = namespace.get("color")
        if type(color) is not str or color != "зелёный":
            return "Сохрани строку «зелёный» в переменной color."
        if lines != [color] or not any("color" in names and text.strip() == color for names, text in printed):
            return "Передай имя переменной color без кавычек в print()."
    elif mode == "basics-lists":
        fruits = namespace.get("fruits")
        if type(fruits) is not list or fruits != ["яблоко", "груша", "сливы"]:
            return "Оставь исходный список fruits и добавь к нему команду вывода."
        if lines != ["груша"] or not any("fruits" in names and text.strip() == "груша" for names, text in printed):
            return "Выведи второй элемент fruits по индексу. Счёт начинается с нуля."
    return None


def printed_names(call, mode):
    if mode == "basics-variables":
        return {arg.id for arg in call.args if isinstance(arg, ast.Name)}
    if mode == "basics-lists":
        return {
            arg.value.id for arg in call.args
            if isinstance(arg, ast.Subscript) and isinstance(arg.value, ast.Name)
        }
    return {
        arg.id for part in call.args for arg in ast.walk(part)
        if isinstance(arg, ast.Name) and arg.id in {"name", "color", "speed"}
    }


def check_functions(namespace, calls):
    for case in calls:
        name, args, expected = case["name"], case["args"], case["result"]
        function = namespace.get(name)
        if not callable(function):
            return f"Определи функцию {name} через def."
        invocation = f"{name}({', '.join(map(repr, args))})"
        printed = Output()
        try:
            with contextlib.redirect_stdout(printed):
                result = function(*args)
        except Exception as error:
            return f"Проверь вызов {invocation}. Python сообщает: {error}"
        if type(result) is not type(expected) or result != expected:
            return f"Проверь вызов {invocation}. Функция должна вернуть {expected!r} через return."
        if "output" in case and [line.rstrip() for line in printed.getvalue().splitlines()] != case["output"]:
            return f"Проверь, что функция печатает правильный журнал при вызове {invocation}."
    return None


def execute_lesson(source, mode, wall=None, text_test=None, calls=None):
    namespace = {}
    steps = []
    names_by_line = {}
    prints_by_line = {}
    printed = []
    output = Output()
    last_output = 0
    active = None
    error = None
    feedback = None
    call_feedback = None
    track_prints = mode in ("passport", "debug", "basics-variables", "basics-lists")
    moves = []
    features = set()

    def path_clear():
        return len(moves) + 1 < wall

    def step():
        if not path_clear():
            raise RobotBlocked("Робби упёрся в стену. Проверь, свободна ли следующая клетка.")
        moves.append(len(moves) + 1)

    if wall is not None:
        namespace.update(path_clear=path_clear, step=step)

    def finish_step():
        nonlocal active, last_output
        if active is not None:
            last_position = output.tell()
            steps.append({
                "line": active[1],
                "slots": slots(active[0].f_locals),
                "speech": output.getvalue()[last_output:last_position],
            })
            last_output = last_position
            active = None

    def trace(frame, event, arg):
        nonlocal active
        if frame.f_code.co_filename != FILENAME:
            return None
        if event == "line":
            finish_step()
            if len(steps) >= MAX_STEPS:
                raise LessonLimit("Программа сделала слишком много шагов. Проверь, где может повторяться код.")
            active = (frame, frame.f_lineno)
        elif event in ("return", "exception"):
            finish_step()
        return trace

    def lesson_print(*args, **kwargs):
        line = sys._getframe(1).f_lineno
        start = output.tell()
        builtins.print(*args, **kwargs)
        if track_prints:
            text = output.getvalue()[start:]
            printed.extend((names, text) for names in prints_by_line.get(line, []))

    namespace["__builtins__"] = dict(vars(builtins), print=lesson_print)
    try:
        tree = ast.parse(source, filename=FILENAME)
        for node in ast.walk(tree):
            if text_test and isinstance(node, ast.Constant) and node.value == text_test["input"]:
                node.value = text_test["alternate"]
            if mode == "course":
                features.add(type(node).__name__)
                if isinstance(node, ast.FunctionDef):
                    features.add(f"def:{node.name}")
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
                    features.add(f"call:{node.func.id}")
                if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                    features.add(f"method:{node.func.attr}")
                if isinstance(node, ast.If) and node.orelse:
                    features.add("else")
                if isinstance(node, ast.FormattedValue) and isinstance(node.value, ast.BinOp):
                    features.add("formatted-expression")
            if isinstance(node, ast.Name):
                refs = names_by_line.setdefault(node.lineno, {"write": set(), "read": set()})
                refs["write" if isinstance(node.ctx, ast.Store) else "read"].add(node.id)
            if (
                track_prints and isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
                and node.func.id == "print"
            ):
                prints_by_line.setdefault(node.lineno, []).append(printed_names(node, mode))
        code = compile(tree, FILENAME, "exec")
        with contextlib.redirect_stdout(output):
            try:
                sys.settrace(trace)
                exec(code, namespace)
                if calls:
                    call_feedback = check_functions(namespace, calls)
            finally:
                sys.settrace(None)
    except Exception as exc:
        line = getattr(exc, "lineno", None)
        if line is None:
            for entry in traceback.extract_tb(exc.__traceback__):
                if entry.filename == FILENAME:
                    line = entry.lineno
        error = {
            "type": type(exc).__name__,
            "line": line,
            "message": str(exc)[:500],
            "original": "".join(traceback.format_exception_only(type(exc), exc))[:1000],
        }
    if not error:
        if mode.startswith("basics-"):
            feedback = basics_feedback(mode, namespace, printed, output.getvalue())
        elif mode == "passport":
            feedback = passport_feedback(namespace, printed)
        elif mode == "hello" and not output.getvalue().strip():
            feedback = "Выведи приветствие с помощью print()."
        elif mode == "variables":
            name, speed = namespace.get("name"), namespace.get("speed")
            if type(name) is not str or type(speed) not in (int, float):
                feedback = "Сохрани имя в name и число в speed."
        elif mode == "debug":
            name = namespace.get("name")
            if type(name) is not str or not name.strip() or sum(
                names == {"name"} and name in text for names, text in printed
            ) < 2:
                feedback = "Выведи значение name дважды."
        elif mode == "storage" and not {list, array}.issubset({type(value) for value in namespace.values()}):
            feedback = "Создай список и массив, чтобы увидеть оба хранилища."

    references = {
        line: {key: sorted(names) for key, names in refs.items()}
        for line, refs in names_by_line.items()
    }
    result = {
        "steps": steps,
        "references": references,
        "output": output.getvalue(),
        "error": error,
        "feedback": feedback,
    }
    if mode == "course":
        result.update(values=slots(namespace), moves=moves, features=features, outputLines=result["output"].splitlines())
        if calls:
            result["callFeedback"] = call_feedback
    return result


def course_feedback(exercise, scenario, result):
    if "output" in scenario:
        expected = scenario["output"]
        lines = [line.rstrip() for line in result["outputLines"]]
        bad_badge_name = False
        if exercise.get("badge") and len(lines) > 2:
            prefix = "Имя: "
            name = lines[2].removeprefix(prefix).strip()
            bad_badge_name = not lines[2].startswith(prefix) or not name
            if not bad_badge_name:
                expected = expected.copy()
                expected[2] = prefix + name
                expected[3] = f"Длина имени: {len(name)}"
                result["expectedOutput"] = expected
        for index, (actual, wanted) in enumerate(zip_longest(lines, expected)):
            if actual != wanted:
                result["mismatchLine"] = index
                if index == 2 and bad_badge_name:
                    return "В третьей строке выведи «Имя: » и своё имя."
                if wanted is None:
                    return f"В выводе есть лишняя строка {index + 1}."
                if actual is None:
                    return f"В выводе не хватает строки {index + 1}."
                return f"Проверь строку {index + 1} вывода. Должно получиться «{wanted}»."
    if "moves" in scenario and result["moves"] != scenario["moves"]:
        return f"Робби сделал шагов: {len(result['moves'])}. Нужно: {len(scenario['moves'])}."
    for feature, hint in exercise.get("require", []):
        if feature not in result["features"]:
            return hint
    expected_values = exercise.get("values", {})
    if expected_values:
        values = {slot["name"]: slot["value"] for slot in result["values"]}
        for name, value in expected_values.items():
            if values.get(name) != repr(value):
                return f"Проверь итоговое значение переменной {name}."
    return None


def run_lesson(source, mode, exercise_json="null"):
    if mode != "course":
        return json.dumps(execute_lesson(source, mode))

    exercise = json.loads(exercise_json)
    if not isinstance(exercise, dict):
        raise ValueError("Не удалось загрузить параметры задания. Обнови страницу курса и запусти код снова.")
    scenarios = exercise.get("scenarios") or [exercise]
    primary = exercise.get("selectedScenario", 0)
    visible = execute_lesson(source, mode, scenarios[primary].get("wall"))
    if exercise.get("preview"):
        del visible["features"]
        return json.dumps(visible)

    for index in [primary, *(index for index in range(len(scenarios)) if index != primary)]:
        scenario = scenarios[index]
        result = visible if index == primary else execute_lesson(source, mode, scenario.get("wall"))
        if result["error"]:
            if index != primary:
                visible["feedback"] = f"{scenario['label']}. {result['error']['message']}"
            break
        feedback = course_feedback(exercise, scenario, result)
        if feedback:
            visible["feedback"] = f"{scenario['label']}. {feedback}" if "label" in scenario else feedback
            break
    text_test = exercise.get("textTest")
    if text_test and not visible["error"] and not visible["feedback"]:
        alternate = execute_lesson(source, mode, text_test=text_test)
        alternate_output = [line.rstrip() for line in alternate["output"].splitlines()]
        if alternate["error"] or alternate_output != text_test["output"]:
            visible["feedback"] = "Программа должна работать с исходной строкой. Посчитай или преобразуй её прямо в коде."
    calls = exercise.get("calls")
    if calls and not visible["error"] and not visible["feedback"]:
        trial = execute_lesson(source, mode, scenarios[primary].get("wall"), calls=calls)
        visible["feedback"] = trial["callFeedback"] or (trial["error"] and trial["error"]["message"])
    del visible["features"]
    return json.dumps(visible)
