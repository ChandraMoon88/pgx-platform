export function isAlphabeticOnly(value) {
  if (!value) return true;
  return !/\d/.test(value) && /^[A-Za-z\s.'-]+$/.test(value);
}

export function isNumericOnly(value, allowDecimal = false) {
  if (!value) return true;
  const str = String(value).trim();
  if (allowDecimal) {
    return /^\d+(\.\d+)?$/.test(str);
  }
  return /^\d+$/.test(str);
}

export function validateName(value, fieldLabel = "Name") {
  if (!value || !value.trim()) {
    return `${fieldLabel} is required.`;
  }
  if (/\d/.test(value)) {
    return `${fieldLabel} must contain only alphabets and spaces. Numbers are not allowed.`;
  }
  if (!/^[A-Za-z\s.'-]+$/.test(value.trim())) {
    return `${fieldLabel} contains invalid characters. Only letters, spaces, dots, and hyphens are allowed.`;
  }
  return "";
}

export function validateAge(value) {
  if (!value || !String(value).trim()) {
    return "Age is required.";
  }
  if (!/^\d+$/.test(String(value).trim())) {
    return "Age must contain only numbers. Alphabets or symbols are not allowed.";
  }
  const num = Number(value);
  if (num < 1 || num > 125) {
    return "Age must be a valid number between 1 and 125 years.";
  }
  return "";
}

export function validateNumeric(value, fieldLabel = "Field", { min = 0, max = Infinity, required = false, allowDecimal = true } = {}) {
  const str = String(value ?? "").trim();
  if (!str) {
    if (required) return `${fieldLabel} is required.`;
    return "";
  }
  if (allowDecimal ? !/^\d+(\.\d+)?$/.test(str) : !/^\d+$/.test(str)) {
    return `${fieldLabel} must contain only numbers. Alphabets and special characters are not allowed.`;
  }
  const num = Number(str);
  if (num < min) {
    return `${fieldLabel} must be at least ${min}.`;
  }
  if (num > max) {
    return `${fieldLabel} cannot exceed ${max}.`;
  }
  return "";
}

export function validateMobile(value) {
  const str = String(value ?? "").trim();
  if (!str) {
    return "Mobile number is required.";
  }
  if (!/^\d+$/.test(str)) {
    return "Mobile number must contain only numbers (no letters or symbols).";
  }
  if (str.length !== 10) {
    return "Mobile number must be exactly 10 digits.";
  }
  return "";
}

export function validateEmail(value) {
  const str = String(value ?? "").trim();
  if (!str) {
    return "Email address is required.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str)) {
    return "Please enter a valid email address (e.g. name@domain.com).";
  }
  return "";
}

export function validateAlphanumericId(value, fieldLabel = "Identifier") {
  const str = String(value ?? "").trim();
  if (!str) {
    return `${fieldLabel} is required.`;
  }
  if (!/^[A-Za-z0-9\-_\s#./]+$/.test(str)) {
    return `${fieldLabel} must contain only alphanumeric characters, dashes, and slashes.`;
  }
  return "";
}

export function handleAlphaInput(e, setter, fieldLabel = "Name", showAlert = true) {
  const val = e.target.value;
  if (/\d/.test(val)) {
    if (showAlert) {
      alert(`${fieldLabel} must contain only alphabets. Numeric characters are not allowed.`);
    }
    const cleaned = val.replace(/\d/g, "");
    setter(cleaned);
    return cleaned;
  }
  setter(val);
  return val;
}

export function handleNumericInput(e, setter, fieldLabel = "Field", showAlert = true, allowDecimal = false) {
  const val = e.target.value;
  const invalidRegex = allowDecimal ? /[^\d.]/g : /\D/g;
  if (invalidRegex.test(val)) {
    if (showAlert) {
      alert(`${fieldLabel} must contain only numbers. Alphabets and symbols are not allowed.`);
    }
    const cleaned = val.replace(invalidRegex, "");
    setter(cleaned);
    return cleaned;
  }
  setter(val);
  return val;
}
