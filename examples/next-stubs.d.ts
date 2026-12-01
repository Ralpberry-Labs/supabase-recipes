// Minimal type stubs so the Next.js examples type-check without installing Next.js.
// In a real app, delete this file: the `next` package provides these types.
declare const process: { env: Record<string, string | undefined> }
declare namespace JSX { interface IntrinsicElements { [name: string]: unknown } type Element = unknown }

declare module 'next/headers' {
  type CookieOptions = Record<string, unknown>
  interface CookieStore {
    getAll(): { name: string; value: string }[]
    set(name: string, value: string, options?: CookieOptions): void
  }
  export function cookies(): Promise<CookieStore>
}

declare module 'next/navigation' {
  export function redirect(url: string): never
}

declare module 'next/server' {
  type CookieOptions = Record<string, unknown>
  interface RequestCookies {
    getAll(): { name: string; value: string }[]
    set(name: string, value: string): void
  }
  interface ResponseCookies {
    getAll(): { name: string; value: string }[]
    set(name: string, value: string, options?: CookieOptions): void
    setAll?(cookies: { name: string; value: string }[]): void
  }
  export interface NextRequest extends Request {
    cookies: RequestCookies
    nextUrl: URL & { clone(): URL }
  }
  export class NextResponse extends Response {
    cookies: ResponseCookies
    static next(init?: { request?: NextRequest }): NextResponse
    static redirect(url: URL | string): NextResponse
  }
}
