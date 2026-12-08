export const CONDITION_OPTIONS = [
  { value: "", label: "Non specificata" },
  { value: "NM", label: "NM — Near Mint" },
  { value: "EX", label: "EX — Excellent" },
  { value: "GD", label: "GD — Good" },
  { value: "LP", label: "LP — Light Played" },
  { value: "PL", label: "PL — Played" },
  { value: "PO", label: "PO — Poor" },
];

export const LANGUAGE_OPTIONS = [
  { value: "", label: "Non specificata" },
  { value: "IT", label: "Italiano" },
  { value: "EN", label: "Inglese" },
  { value: "FR", label: "Francese" },
  { value: "DE", label: "Tedesco" },
  { value: "ES", label: "Spagnolo" },
  { value: "PT", label: "Portoghese" },
  { value: "JA", label: "Giapponese" },
  { value: "ZH", label: "Cinese" },
];

export const VARIANT_OPTIONS = [
  { value: "", label: "Non specificata" },
  { value: "normal", label: "Normale" },
  { value: "holo", label: "Holo" },
  { value: "reverse", label: "Reverse holo" },
  { value: "firstEdition", label: "Prima edizione" },
];

export const optionLabel = (options: { value: string; label: string }[], value: string | null) =>
  value ? (options.find((o) => o.value === value)?.label ?? value) : null;
