import { basicLessons as foundationLessons } from "./basics-data.js?v=13";
import { practiceLessons, functionLessons, controlLessons, sandboxLesson } from "./practice-data.js?v=2";
export { sandboxLesson };
export const stages = [
  {
    id: "data",
    tokens: 1,
    title: "Работа с данными",
    lessons: foundationLessons.filter((lesson) => !lesson.robot),
  },
  {
    id: "robbie",
    tokens: 1,
    title: "Задачи с Робби",
    lessons: foundationLessons.filter((lesson) => lesson.robot),
  },
  { id: "practice", tokens: 1, title: "Практика по основам", lessons: practiceLessons },
  { id: "functions", tokens: 1, title: "Уровень 2 · Функции", lessons: functionLessons },
  { id: "control", tokens: 1, title: "Контрольные задания", lessons: controlLessons },
];
