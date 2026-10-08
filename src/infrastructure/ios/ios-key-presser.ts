import type { BootedDevice } from "../../domain/device/device.js";
import { PHYSICAL_DEVICE_KEY_NAMES, type Key } from "../../domain/input/key.js";
import type { KeyPresser } from "../../domain/input/key-presser.js";

export interface PhoneButtons {
  pressButton(udid: string, name: string): Promise<void>;
}

type PhoneKey = (typeof PHYSICAL_DEVICE_KEY_NAMES)[number];

const BUTTON_NAMES: Record<PhoneKey, string> = {
  home: "home",
  volume_up: "volumeUp",
  volume_down: "volumeDown",
};

const isPhoneKey = (key: Key): key is PhoneKey => key in BUTTON_NAMES;

export class IosKeyPresser implements KeyPresser {
  constructor(private readonly phone: PhoneButtons) {}

  press(device: BootedDevice, key: Key): Promise<void> {
    if (!isPhoneKey(key)) return Promise.reject(new Error(`${key} has no iPhone button`));
    return this.phone.pressButton(device.address, BUTTON_NAMES[key]);
  }
}
