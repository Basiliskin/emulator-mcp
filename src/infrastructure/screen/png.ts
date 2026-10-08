import { DomainError } from "../../domain/shared/errors.js";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const isPng = (bytes: Uint8Array): boolean =>
  bytes.length > PNG_SIGNATURE.length &&
  PNG_SIGNATURE.every((byte, index) => bytes[index] === byte);

export function requirePng(bytes: Uint8Array): Uint8Array {
  if (!isPng(bytes)) {
    throw new DomainError(
      "SCREENSHOT_FAILED",
      `The device returned ${bytes.length} bytes that are not a PNG image`,
      "try again",
    );
  }
  return bytes;
}
