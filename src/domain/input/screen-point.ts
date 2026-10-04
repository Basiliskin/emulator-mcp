import { DomainError } from '../shared/errors.js';
import type { PixelSize } from '../screen/max-width.js';

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface ImagePoint {
  readonly x: number;
  readonly y: number;
}

export const IMAGE_POINT_RULE =
  'whole numbers measured in the image screen_screenshot returned: x from 0 to image_width - 1 and y from 0 to image_height - 1, with image_width and image_height set to its shownSize and screen_width and screen_height to its screenSize';

const SIZE_HINT = 'Pass the shownSize (image) and screenSize (screen) that screen_screenshot returned.';

function requireSizeSide(label: string, raw: number): void {
  if (!Number.isInteger(raw) || raw < 1) {
    throw new DomainError(
      'INVALID_ARGUMENT',
      `Invalid ${label}: ${String(raw)}`,
      `${label} must be a whole number of pixels, 1 or more. ${SIZE_HINT}`,
    );
  }
}

export function parseSize(kind: 'image' | 'screen', width: number, height: number): PixelSize {
  requireSizeSide(`${kind}_width`, width);
  requireSizeSide(`${kind}_height`, height);
  return { width, height };
}

function requireCoordinate(label: string, raw: number, size: number, sizeLabel: string): void {
  if (!Number.isInteger(raw) || raw < 0 || raw > size - 1) {
    throw new DomainError(
      'INVALID_ARGUMENT',
      `Invalid ${label}: ${String(raw)}`,
      `${label} must be a whole number from 0 to ${sizeLabel} - 1 (${String(size - 1)}); pass points as ${IMAGE_POINT_RULE}.`,
    );
  }
}

export const ImagePoint = {
  parse(x: number, y: number, imageSize: PixelSize): ImagePoint {
    requireCoordinate('x', x, imageSize.width, 'image_width');
    requireCoordinate('y', y, imageSize.height, 'image_height');
    return { x, y };
  },
};

function scaleAxis(value: number, imageSide: number, screenSide: number): number {
  return Math.min(screenSide - 1, Math.max(0, Math.round((value * screenSide) / imageSide)));
}

export function toScreenPoint(point: ImagePoint, imageSize: PixelSize, screenSize: PixelSize): ScreenPoint {
  return {
    x: scaleAxis(point.x, imageSize.width, screenSize.width),
    y: scaleAxis(point.y, imageSize.height, screenSize.height),
  };
}
