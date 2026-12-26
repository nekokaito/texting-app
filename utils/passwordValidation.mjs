// match the registration policy enforced by the server
export function getPasswordError(password, shouldValidate) {
  return shouldValidate && (password.length < 8 || password.length > 20)
    ? "Password must be between 8 and 20 characters."
    : "";
}
