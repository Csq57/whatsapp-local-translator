export const languages = {
  zh: "中文", "zh-Hant": "繁体中文", en: "英文", es: "西班牙语", fr: "法语",
  de: "德语", it: "意大利语", pt: "葡萄牙语", ja: "日语", ko: "韩语",
  ar: "阿拉伯语", hi: "印地语", ru: "俄语", nl: "荷兰语", pl: "波兰语",
  tr: "土耳其语", vi: "越南语", th: "泰语", id: "印度尼西亚语"
} as const;

export type Language = keyof typeof languages;
export function isLanguage(value: unknown): value is Language {
  return typeof value === "string" && Object.hasOwn(languages, value);
}

export function languageSelect(label: string, value: Language, onChange: (lang: Language) => void) {
  const wrapper = document.createElement("label");
  wrapper.textContent = label;
  const select = document.createElement("select");
  select.setAttribute("aria-label", label);
  for (const [code, name] of Object.entries(languages)) {
    select.add(new Option(name, code));
  }
  select.value = value;
  select.addEventListener("change", () => {
    if (isLanguage(select.value)) onChange(select.value);
  });
  wrapper.append(select);
  return wrapper;
}
