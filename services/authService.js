import { API_URL } from "../constants/API";

// include password only for login so credentials are verified before sending otp
export async function requestOtp(phoneNumber, purpose, password) {
  const payload = { phoneNumber, purpose };
  if (purpose === "LOGIN") {
    payload.password = password;
  }
  const response = await fetch(`${API_URL}/api/auth/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(
      data.error || data.message || "Unable to send verification code",
    );
  }
  if (data.exists === false) {
    throw new Error("No account was found with this phone number");
  }
}

// keep credentials out of route parameters and browser history
let otpPassword;

// temporarily stores otp password
export function rememberOtpPassword(phone, purpose, password) {
  otpPassword = { phone, purpose, password };
}

// reads otp password
export function readOtpPassword(phone, purpose) {
  return otpPassword &&
    otpPassword.phone === phone &&
    otpPassword.purpose === purpose
    ? otpPassword.password
    : null;
}

// clears otp password
export function clearOtpPassword() {
  otpPassword = null;
}
