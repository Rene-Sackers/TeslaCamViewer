import 'react';

declare module 'react' {
  interface CSSProperties {
    /** Allows custom properties in style attributes. */
    [property: `--${string}`]: string | number | undefined;
  }
}
