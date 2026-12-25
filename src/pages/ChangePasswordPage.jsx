// client/src/pages/ChangePasswordPage.jsx

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  changePasswordRequest,
  getProfileRequest,
  updateProfileRequest,
} from "../services/authService";
import { getAuthItem, setAuthItem } from "../utils/authStorage";

const DESIGNATION_OPTIONS = [
  "Lecturer",
  "Assistant Professor",
  "Associate Professor",
  "Professor",
];

const DEPARTMENT_OPTIONS = [
  { value: "CSE", label: "CSE - Computer Science & Engineering" },
  { value: "DSE", label: "DSE - Data Science & Engineering" },
  { value: "EEE", label: "EEE - Electrical & Electronic Engineering" },
  { value: "Textile Engineering", label: "Textile Engineering" },
  { value: "Civil Engineering", label: "Civil Engineering" },
  { value: "BBA", label: "Business Administration (BBA)" },
  { value: "Accounting", label: "Accounting" },
  { value: "Finance", label: "Finance" },
  { value: "Management", label: "Management" },
  { value: "Marketing", label: "Marketing" },
  { value: "English", label: "English" },
  { value: "Economics", label: "Economics" },
  { value: "Law & Justice", label: "Law & Justice" },
];

function ChangePasswordPage() {
  const navigate = useNavigate();
  const role = getAuthItem("marksPortalRole");

  const [username, setUsername] = useState(
    getAuthItem("marksPortalUsername") || ""
  );
  const [displayName, setDisplayName] = useState(
    getAuthItem("marksPortalName") || ""
  );
  const [email, setEmail] = useState(
    getAuthItem("marksPortalEmail") || ""
  );
  const [phone, setPhone] = useState(
    getAuthItem("marksPortalPhone") || ""
  );
  const [shortCode, setShortCode] = useState(
    getAuthItem("marksPortalShortCode") || ""
  );
  const [designation, setDesignation] = useState(
    getAuthItem("marksPortalDesignation") || ""
  );
  const [department, setDepartment] = useState(
    getAuthItem("marksPortalDepartment") || ""
  );

  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [profileImage, setProfileImage] = useState(
    getAuthItem("marksPortalProfileImage") || ""
  );
  const [profileImageBase64, setProfileImageBase64] = useState("");
  const [signatureImage, setSignatureImage] = useState(
    getAuthItem("marksPortalSignatureImage") || ""
  );
  const [signatureImageBase64, setSignatureImageBase64] = useState("");

  useEffect(() => {
    if (role !== "teacher") return undefined;

    let active = true;

    const loadProfile = async () => {
      try {
        const data = await getProfileRequest();

        if (!active) return;

        setUsername(data.username || "");
        setDisplayName(data.name || "");
        setEmail(data.email || "");
        setPhone(data.phone || "");
        setShortCode(data.shortCode || "");
        setDesignation(data.designation || "");
        setDepartment(data.department || "");
        setProfileImage(data.profileImage || "");
        setSignatureImage(data.signatureImage || "");

        setAuthItem("marksPortalUsername", data.username || "");
        setAuthItem("marksPortalName", data.name || "");
        setAuthItem("marksPortalEmail", data.email || "");
        setAuthItem("marksPortalPhone", data.phone || "");
        setAuthItem("marksPortalShortCode", data.shortCode || "");
        setAuthItem("marksPortalDesignation", data.designation || "");
        setAuthItem("marksPortalDepartment", data.department || "");

        if (data.profileImage) {
          setAuthItem("marksPortalProfileImage", data.profileImage);
        }
        if (data.signatureImage) {
          setAuthItem("marksPortalSignatureImage", data.signatureImage);
        }
      } catch (err) {
        // Keep the locally stored values if the profile request is unavailable.
        console.error("Could not refresh profile details:", err);
      }
    };

    loadProfile();

    return () => {
      active = false;
    };
  }, [role]);

  const handleProfileImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProfileError("");

    if (!file.type.startsWith("image/")) {
      setProfileError("Please select a valid image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setProfileError("Please select an image smaller than 5MB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setProfileImage(reader.result);
      setProfileImageBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSignatureImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProfileError("");

    if (!file.type.startsWith("image/")) {
      setProfileError("Please select a valid signature image file.");
      return;
    }

    if (file.size > 3 * 1024 * 1024) {
      setProfileError("Please select a signature image smaller than 3MB.");
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setSignatureImage(reader.result);
      setSignatureImageBase64(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    if (!currentPassword || !newPassword || !confirmNewPassword) {
      setError("Please fill in all fields.");
      return;
    }

    if (newPassword.length < (getAuthItem("marksPortalRole") === "student" ? 8 : 6)) {
      setError("Choose at least 8 characters for students or 6 for teachers.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    try {
      setLoading(true);
      const result = await changePasswordRequest(currentPassword, newPassword);
      if (result.token) setAuthItem("marksPortalToken", result.token);

      setSuccess("Password changed successfully.");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
    } catch (err) {
      console.error(err);
      const msg =
        err.response?.data?.message ||
        "Failed to change password. Please check your current password.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setProfileError("");
    setProfileSuccess("");

    if (!designation) {
      setProfileError("Please select your designation.");
      return;
    }

    if (!department) {
      setProfileError("Please select your department.");
      return;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setProfileError("Please enter a valid email address.");
      return;
    }

    try {
      setProfileLoading(true);

      const data = await updateProfileRequest({
        username: username || undefined,
        name: displayName || undefined,
        email: email.trim(),
        phone: phone.trim(),
        shortCode: shortCode.trim(),
        designation,
        department,
        profileImageBase64: profileImageBase64 || undefined,
        signatureImageBase64: signatureImageBase64 || undefined,
      });

      setProfileSuccess("Profile updated successfully.");

      if (data.username) {
        setAuthItem("marksPortalUsername", data.username);
      }

      if (data.name) {
        setAuthItem("marksPortalName", data.name);
      }

      setAuthItem("marksPortalEmail", data.email || "");
      setAuthItem("marksPortalPhone", data.phone || "");
      setAuthItem("marksPortalShortCode", data.shortCode || "");
      setAuthItem("marksPortalDesignation", data.designation || "");
      setAuthItem("marksPortalDepartment", data.department || "");

      if (data.profileImage) {
        setAuthItem("marksPortalProfileImage", data.profileImage);
      }
      if (data.signatureImage) {
        setAuthItem("marksPortalSignatureImage", data.signatureImage);
      }

      window.dispatchEvent(new Event("marksPortalProfileUpdated"));
    } catch (err) {
      console.error(err);
      const msg = err.response?.data?.message || "Failed to update profile.";
      setProfileError(msg);
    } finally {
      setProfileLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-indigo-50 p-5 shadow-sm dark:border-slate-800 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30 sm:p-6">
        <div className="absolute -right-16 -top-16 h-40 w-40 rounded-full bg-indigo-200/40 blur-3xl dark:bg-indigo-600/20" />
        <div className="relative flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/80 dark:text-slate-200">
              <SettingsIcon />
              Account Settings
            </div>
            <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Manage Your Account
            </h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600 dark:text-slate-400">
              Manage your profile and security details from one compact page.
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex items-center justify-center gap-2 self-start rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 md:self-auto"
          >
            <ArrowLeftIcon />
            Back
          </button>
        </div>
      </section>

      {role === "teacher" && (
        <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-100 bg-violet-50 dark:border-violet-500/20 dark:bg-violet-500/10">
                <UserBadgeIcon />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Faculty Profile
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Profile photo, signature, faculty details, and contact information.
                </p>
              </div>
            </div>
          </div>

          <div className="p-5 sm:p-6">
            {profileError && (
              <AlertBox tone="danger" title="Could not save" message={profileError} />
            )}
            {profileSuccess && (
              <AlertBox tone="success" title="Saved" message={profileSuccess} />
            )}

            <form onSubmit={handleProfileSave} className="mt-4 grid gap-5 xl:grid-cols-[310px_minmax(0,1fr)]">
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Profile Picture
                  </label>
                  <div className="mt-3 flex items-center gap-4">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                      {profileImage ? (
                        <img src={profileImage} alt="Profile preview" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-xs text-slate-400">No image</div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleProfileImageChange}
                        className="block w-full cursor-pointer text-xs text-slate-600 file:mr-2 file:cursor-pointer file:rounded-xl file:border-0 file:bg-indigo-600 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-700 dark:text-slate-300"
                      />
                      <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">JPG, PNG or WEBP, up to 5MB.</p>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Faculty Signature
                  </label>
                  <div className="mt-3 flex h-20 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-white p-2 dark:border-slate-600 dark:bg-slate-950">
                    {signatureImage ? (
                      <img src={signatureImage} alt="Faculty signature preview" className="max-h-full max-w-full object-contain" />
                    ) : (
                      <span className="text-xs text-slate-400">No signature uploaded</span>
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleSignatureImageChange}
                    className="mt-3 block w-full cursor-pointer text-xs text-slate-600 file:mr-2 file:cursor-pointer file:rounded-xl file:border-0 file:bg-slate-900 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-slate-800 dark:text-slate-300 dark:file:bg-slate-100 dark:file:text-slate-900"
                  />
                  <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">Use a clear signature image with a plain or transparent background, up to 3MB.</p>
                </div>
              </div>

              <div className="grid content-start gap-4 sm:grid-cols-2">
                <Field label="Teacher Username" hint="Your teacher login ID.">
                  <input
                    type="text"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </Field>

                <Field label="Short Code" hint="Faculty initials/code used in reports.">
                  <input
                    type="text"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                    value={shortCode}
                    onChange={(e) => setShortCode(e.target.value)}
                    maxLength={20}
                  />
                </Field>

                <Field label="Display Name">
                  <input
                    type="text"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </Field>

                <Field label="Department" hint="Select the faculty department shown in reports and your profile.">
                  <select
                    className="routine-select w-full cursor-pointer rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    required
                  >
                    <option value="">Select department</option>
                    {department && !DEPARTMENT_OPTIONS.some((item) => item.value === department) && (
                      <option value={department}>{department}</option>
                    )}
                    {DEPARTMENT_OPTIONS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="Email Address">
                  <input
                    type="email"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </Field>

                <Field label="Phone Number">
                  <input
                    type="tel"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={30}
                  />
                </Field>

                <div className="sm:col-span-2">
                  <Field label="Designation">
                    <select
                      className="routine-select w-full cursor-pointer rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      required
                    >
                      <option value="">Select designation</option>
                      {DESIGNATION_OPTIONS.map((option) => (
                        <option key={option} value={option}>{option}</option>
                      ))}
                    </select>
                  </Field>
                </div>

                <div className="flex justify-end sm:col-span-2">
                  <button
                    type="submit"
                    disabled={profileLoading}
                    className="inline-flex items-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    {profileLoading ? (
                      <><SpinnerIcon />Saving...</>
                    ) : (
                      <><CheckIcon />Save Profile</>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </section>
      )}

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-indigo-100 bg-indigo-50 dark:border-indigo-500/20 dark:bg-indigo-500/10">
              <LockIcon />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">Change Password</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Update your password without leaving the profile page.</p>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6">
          {error && <AlertBox tone="danger" title="Action required" message={error} />}
          {success && <AlertBox tone="success" title="Success" message={success} />}

          <form onSubmit={handleSubmit} className="mt-4 grid gap-4 lg:grid-cols-3">
            <Field label="Current Password">
              <PasswordInput value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" required />
            </Field>
            <Field label="New Password" hint={getAuthItem("marksPortalRole") === "student" ? "Minimum 8 characters." : "Minimum 6 characters."}>
              <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" required />
            </Field>
            <Field label="Confirm New Password">
              <PasswordInput value={confirmNewPassword} onChange={(e) => setConfirmNewPassword(e.target.value)} autoComplete="new-password" required />
            </Field>

            <div className="flex justify-end lg:col-span-3">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <><SpinnerIcon />Saving...</>
                ) : (
                  <><CheckIcon />Update Password</>
                )}
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}

export default ChangePasswordPage;

/* ---------------- Small UI Helpers ---------------- */

function Field({ label, hint, children }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200">
        {label}
      </label>

      <div className="mt-1.5">{children}</div>

      {hint ? (
        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function PasswordInput({ value, onChange, autoComplete, required = false }) {
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="relative">
      <input
        type={showPassword ? "text" : "password"}
        className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 pr-12 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
        value={value}
        onChange={onChange}
        autoComplete={autoComplete}
        required={required}
      />

      <button
        type="button"
        onClick={() => setShowPassword((prev) => !prev)}
        className="absolute inset-y-0 right-3 flex items-center justify-center rounded-xl px-2 text-slate-500 transition hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 dark:text-slate-400 dark:hover:text-slate-200"
        aria-label={showPassword ? "Hide password" : "Show password"}
        title={showPassword ? "Hide password" : "Show password"}
      >
        {showPassword ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}

function AlertBox({ tone = "danger", title, message }) {
  const styles =
    tone === "success"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
      : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300";

  return (
    <div className={`mb-3 rounded-2xl border px-4 py-3 text-sm ${styles}`}>
      <div className="font-semibold">{title}</div>
      <div className="mt-0.5 opacity-90">{message}</div>
    </div>
  );
}

/* ---------------- Icons ---------------- */

function SettingsIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M12 3l2.2 2.2 3-.4.8 2.9 2.7 1.4-1 2.8 1 2.8-2.7 1.4-.8 2.9-3-.4L12 21l-2.2-2.2-3 .4-.8-2.9-2.7-1.4 1-2.8-1-2.8 2.7-1.4.8-2.9 3 .4L12 3z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      className="h-5 w-5 text-indigo-700 dark:text-indigo-300"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M7 11V8a5 5 0 0 1 10 0v3" />
      <path d="M5 11h14v10H5z" />
    </svg>
  );
}

function UserBadgeIcon() {
  return (
    <svg
      className="h-5 w-5 text-violet-700 dark:text-violet-300"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 21a8 8 0 0 0-16 0" />
      <path d="M12 11a4 4 0 1 0-4-4 4 4 0 0 0 4 4z" />
      <path d="M18 8h4" />
      <path d="M20 6v4" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
      />
      <path
        className="opacity-75"
        fill="currentColor"
        d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z"
      />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function EyeOffIcon() {
  return (
    <svg
      className="h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 10.6A2 2 0 0 0 12 14a2 2 0 0 0 1.4-.6" />
      <path d="M9.9 4.2A10.4 10.4 0 0 1 12 4c6 0 10 8 10 8a18.5 18.5 0 0 1-3.2 4.2" />
      <path d="M6.6 6.6A18.5 18.5 0 0 0 2 12s4 8 10 8a10.4 10.4 0 0 0 4.4-1" />
    </svg>
  );
}