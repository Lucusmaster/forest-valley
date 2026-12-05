export const localDay = (date = new Date()) => {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, "0")).join("-");
};

export const isSolsticeWindow = (date = new Date()) =>
  date.getMonth() === 11 && date.getDate() >= 20 && date.getDate() <= 23;

export const isNewYearWindow = (date = new Date()) =>
  (date.getMonth() === 11 && date.getDate() === 31) ||
  (date.getMonth() === 0 && date.getDate() <= 2);
