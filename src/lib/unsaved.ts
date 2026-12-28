// One flag for "the exam screen has unsaved typing", read by navigation and by the header buttons.
export const unsaved = { dirty: false };
export const mayLeave = (question: string) => !unsaved.dirty || window.confirm(question);
