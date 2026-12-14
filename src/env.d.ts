declare const __APP_VERSION__: string;

// WebKit 전용: Apple Pencil이면 'stylus', 손가락이면 'direct'
interface Touch {
  readonly touchType?: 'direct' | 'stylus';
}
