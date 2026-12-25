const AUTH_KEYS = [
  "marksPortalToken",
  "marksPortalPasswordSetupRequired",
  "marksPortalRole",
  "marksPortalName",
  "marksPortalEmail",
  "marksPortalPhone",
  "marksPortalUsername",
  "marksPortalShortCode",
  "marksPortalDesignation",
  "marksPortalDepartment",
  "marksPortalProfileImage",
  "marksPortalSignatureImage",
];

export function getAuthItem(key) {
  return localStorage.getItem(key) || sessionStorage.getItem(key) || "";
}

export function getActiveAuthStorage() {
  const rememberMe = localStorage.getItem("marksPortalRememberMe") === "true";

  if (rememberMe) return localStorage;

  if (sessionStorage.getItem("marksPortalToken")) return sessionStorage;

  if (localStorage.getItem("marksPortalToken")) return localStorage;

  return sessionStorage;
}

export function setAuthItem(key, value) {
  if (value === undefined || value === null || value === "") {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
    return;
  }

  const storage = getActiveAuthStorage();
  storage.setItem(key, value);
}

export function saveAuthData(data, rememberMe) {
  clearAuthData();

  localStorage.setItem("marksPortalRememberMe", rememberMe ? "true" : "false");

  const storage = rememberMe ? localStorage : sessionStorage;

  storage.setItem("marksPortalToken", data.token);
  storage.setItem("marksPortalRole", data.role);
  if (data.role === "student" && data.firstLogin === true) storage.setItem("marksPortalPasswordSetupRequired", "true");

  if (data.name) {
    storage.setItem("marksPortalName", data.name);
  }

  if (data.username) {
    storage.setItem("marksPortalUsername", data.username);
  }

  if (data.email) {
    storage.setItem("marksPortalEmail", data.email);
  }

  if (data.phone) {
    storage.setItem("marksPortalPhone", data.phone);
  }

  if (data.shortCode) {
    storage.setItem("marksPortalShortCode", data.shortCode);
  }

  if (data.designation) {
    storage.setItem("marksPortalDesignation", data.designation);
  }

  if (data.department) {
    storage.setItem("marksPortalDepartment", data.department);
  }

  if (data.profileImage) {
    storage.setItem("marksPortalProfileImage", data.profileImage);
  }

  if (data.signatureImage) {
    storage.setItem("marksPortalSignatureImage", data.signatureImage);
  }
}

export function clearAuthData() {
  AUTH_KEYS.forEach((key) => {
    localStorage.removeItem(key);
    sessionStorage.removeItem(key);
  });

  localStorage.removeItem("marksPortalRememberMe");
}