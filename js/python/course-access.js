export function isStageLocked(role, index, frontier) {
  return role !== 'admin' && index > frontier;
}

export function isExerciseLocked(role, lesson, exercise, isComplete) {
  if (role === 'admin') return false;
  const index = lesson.exercises.indexOf(exercise);
  if (index > 0 && !isComplete(lesson.exercises[index - 1])) return true;
  const previous = exercise.continues && lesson.exercises.find((task) => task.id === exercise.continues);
  if (previous && !isComplete(previous)) return true;
  return Boolean(exercise.independent && lesson.exercises.some((task) => !task.independent && !isComplete(task)));
}

export function isLessonLocked(role, lesson, lessons, passed) {
  if (role === 'admin' || passed.has(lesson)) return false;
  const index = lessons.indexOf(lesson);
  return index > 0 && lessons.slice(0, index).some((item) => !passed.has(item));
}
