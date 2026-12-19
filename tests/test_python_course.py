import json
import runpy
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
execute = runpy.run_path(ROOT / "js/python/trace.py")["execute_lesson"]


class PythonCourseTests(unittest.TestCase):
    def test_examples_and_prerequisites(self):
        data = subprocess.check_output([
            "node", "--input-type=module", "-e",
            "import { stages } from './js/python/stages.js';"
            "console.log(JSON.stringify(stages.flatMap(stage => stage.lessons)))",
        ], cwd=ROOT)
        seen = set()
        for lesson in json.loads(data):
            for task in lesson["exercises"]:
                with self.subTest(lesson=lesson["id"], exercise=task["id"]):
                    example = task.get("example", lesson.get("example"))
                    self.assertTrue(example)
                    for scene in task.get("scenarios", [{}]):
                        result = execute(example, "course", scene.get("wall"))
                        self.assertIsNone(result["error"])
                        if "sampleOutput" in task:
                            self.assertEqual(result["outputLines"], task["sampleOutput"])
                        seen.update(result["features"])

                    for feature, _ in task.get("require", []):
                        if feature.startswith(("def:", "call:")):
                            name = feature.split(":")[1]
                            self.assertIn(name, task["task"] + example)
                        else:
                            self.assertIn(feature, seen)
                    for name in task.get("values", {}):
                        self.assertIn(name, task["task"])
                    for call in task.get("calls", []):
                        self.assertIn(call["name"], task["task"])
                        self.assertIn("проверк", task["task"].lower())
