import { Capacitor, registerPlugin } from '@capacitor/core';
import type { WidgetSnapshot } from '../engine/widget/widgetSnapshot';

/** Plugin native (android/.../SevnWidgetPlugin.java): menyimpan snapshot & menyegarkan widget layar utama. */
interface SevnWidgetPlugin {
  update(options: { json: string }): Promise<void>;
}

const SevnWidget = registerPlugin<SevnWidgetPlugin>('SevnWidget');

/** Widget layar utama hanya ada saat aplikasi berjalan sebagai aplikasi Android (Capacitor). */
export function isAndroidWidgetHost(): boolean {
  try {
    return Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/** Kirim snapshot ke widget native. Gagal diam-diam: widget hanya pelengkap, tidak boleh mengganggu belajar. */
export async function pushWidgetSnapshot(snapshot: WidgetSnapshot): Promise<boolean> {
  if (!isAndroidWidgetHost()) return false;
  try {
    await SevnWidget.update({ json: JSON.stringify(snapshot) });
    return true;
  } catch {
    return false;
  }
}
