import { API_URL } from "../constants/API";

// otp requests only depend on the phone number and purpose
export async function requestOtp(phoneNumber, purpose) {
  const response = await fetch(`${API_URL}/api/auth/send-otp`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phoneNumber, purpose }),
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

export function rememberOtpPassword(phone, purpose, password) {
  otpPassword = { phone, purpose, password };
}

export function readOtpPassword(phone, purpose) {
  return otpPassword &&
    otpPassword.phone === phone &&
    otpPassword.purpose === purpose
    ? otpPassword.password
    : null;
}

export function clearOtpPassword() {
  otpPassword = null;
}
