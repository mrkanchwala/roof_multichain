// qrcode ships no types; the one call the proof box makes.
declare module "qrcode" {
  export function toDataURL(text: string, options?: { margin?: number; width?: number }): Promise<string>;
}
